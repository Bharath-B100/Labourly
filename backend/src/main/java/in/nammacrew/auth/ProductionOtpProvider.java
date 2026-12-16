package in.nammacrew.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.shared.ExternalHttp;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

/**
 * Env-driven production SMS OTP dispatcher supporting Indian DLT providers (MSG91, Fast2SMS) or a
 * custom signed HTTP webhook. Never logs OTP codes; fails closed with 503 when unconfigured.
 */
@Service
@Profile("(!dev & !test) | prod | production")
public class ProductionOtpProvider implements OtpProvider {

  private static final Logger log = LoggerFactory.getLogger(ProductionOtpProvider.class);

  private final String provider;
  private final String msg91AuthKey;
  private final String msg91TemplateId;
  private final String fast2SmsApiKey;
  private final String webhookUrl;
  private final String webhookSecret;
  private final ObjectMapper mapper;
  private final HttpClient http;

  public ProductionOtpProvider(
      @Value("${otp.provider:none}") String provider,
      @Value("${otp.msg91.auth-key:}") String msg91AuthKey,
      @Value("${otp.msg91.template-id:}") String msg91TemplateId,
      @Value("${otp.fast2sms.api-key:}") String fast2SmsApiKey,
      @Value("${otp.webhook.url:}") String webhookUrl,
      @Value("${otp.webhook.secret:}") String webhookSecret,
      ObjectProvider<ObjectMapper> mapperProvider) {
    this.provider = provider == null ? "none" : provider.trim().toLowerCase();
    this.msg91AuthKey = msg91AuthKey == null ? "" : msg91AuthKey.trim();
    this.msg91TemplateId = msg91TemplateId == null ? "" : msg91TemplateId.trim();
    this.fast2SmsApiKey = fast2SmsApiKey == null ? "" : fast2SmsApiKey.trim();
    this.webhookUrl = webhookUrl == null ? "" : webhookUrl.trim();
    this.webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
    this.mapper = mapperProvider.getIfAvailable(ObjectMapper::new);
    this.http = ExternalHttp.client(Duration.ofSeconds(5));
  }

  @Override
  public void sendOtp(String phone, String otpCode) {
    switch (provider) {
      case "msg91" -> sendViaMsg91(phone, otpCode);
      case "fast2sms" -> sendViaFast2Sms(phone, otpCode);
      case "webhook" -> sendViaWebhook(phone, otpCode);
      default ->
          throw new AuthFailure(
              503,
              "SMS OTP provider is not configured. Set OTP_PROVIDER (msg91|fast2sms|webhook) and credentials.");
    }
  }

  private void sendViaMsg91(String phone, String otpCode) {
    if (msg91AuthKey.isEmpty() || msg91TemplateId.isEmpty()) {
      throw new AuthFailure(503, "MSG91 credentials are missing.");
    }
    String digits = phone.replace("+", "");
    String url =
        "https://control.msg91.com/api/v5/otp?template_id="
            + encode(msg91TemplateId)
            + "&mobile="
            + encode(digits)
            + "&otp="
            + encode(otpCode);
    HttpRequest req =
        HttpRequest.newBuilder(URI.create(url))
            .timeout(Duration.ofSeconds(8))
            .header("authkey", msg91AuthKey)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("{}"))
            .build();
    dispatch(req, "MSG91");
  }

  private void sendViaFast2Sms(String phone, String otpCode) {
    if (fast2SmsApiKey.isEmpty()) {
      throw new AuthFailure(503, "Fast2SMS API key is missing.");
    }
    String localTen = phone.startsWith("+91") ? phone.substring(3) : phone.replace("+", "");
    try {
      String payload =
          mapper.writeValueAsString(
              Map.of("route", "otp", "variables_values", otpCode, "numbers", localTen));
      HttpRequest req =
          HttpRequest.newBuilder(URI.create("https://www.fast2sms.com/dev/bulkV2"))
              .timeout(Duration.ofSeconds(8))
              .header("authorization", fast2SmsApiKey)
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
      dispatch(req, "Fast2SMS");
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      // Provider exceptions can include request bodies or transport details. Keep OTPs and
      // destination numbers out of application logs.
      log.error("Failed preparing Fast2SMS OTP request");
      throw new AuthFailure(502, "Unable to send OTP right now. Please try again.");
    }
  }

  private void sendViaWebhook(String phone, String otpCode) {
    URI uri = ExternalHttp.validateHttpsWebhookUri(webhookUrl, "OTP webhook");
    if (!hasStrongWebhookSecret(webhookSecret)) {
      throw new AuthFailure(503, "OTP webhook authentication is not configured.");
    }
    try {
      String payload = mapper.writeValueAsString(Map.of("phone", phone, "otp", otpCode));
      HttpRequest.Builder builder =
          HttpRequest.newBuilder(uri)
              .timeout(Duration.ofSeconds(8))
              .header("Content-Type", "application/json")
              .header("X-OTP-Secret", webhookSecret)
              .POST(HttpRequest.BodyPublishers.ofString(payload));
      dispatch(builder.build(), "Webhook");
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed preparing OTP webhook request");
      throw new AuthFailure(502, "Unable to send OTP right now. Please try again.");
    }
  }

  private void dispatch(HttpRequest request, String providerName) {
    try {
      HttpResponse<Void> response = http.send(request, HttpResponse.BodyHandlers.discarding());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        log.warn("{} OTP delivery failed with HTTP {}", providerName, response.statusCode());
        throw new AuthFailure(502, "SMS delivery failed. Please try again shortly.");
      }
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      // HttpClient exceptions may embed the request URI, including MSG91's OTP query value.
      log.error("{} OTP transport error", providerName);
      throw new AuthFailure(502, "SMS service temporarily unavailable. Please try again.");
    }
  }

  private static boolean hasStrongWebhookSecret(String value) {
    return value != null
        && value.length() >= 32
        && value.chars().allMatch(ch -> ch >= 0x21 && ch <= 0x7e)
        && value.chars().distinct().count() >= 16;
  }

  private static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }
}
