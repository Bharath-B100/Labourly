package in.nammacrew.notification;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.shared.ExternalHttp;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Meta WhatsApp Cloud API adapter behind {@link WhatsAppNotificationProvider}. Strictly fails
 * closed (HTTP 503) when {@code WHATSAPP_ACCESS_TOKEN} or {@code WHATSAPP_PHONE_NUMBER_ID} are
 * absent, and never logs phone numbers or message bodies.
 */
@Service
public class MetaWhatsAppNotificationProvider implements WhatsAppNotificationProvider {

  private final String accessToken;
  private final String phoneNumberId;
  private final String apiVersion;
  private final ObjectMapper mapper;
  private final HttpClient http;

  public MetaWhatsAppNotificationProvider(
      @Value("${labourly.whatsapp.meta.access-token:}") String accessToken,
      @Value("${labourly.whatsapp.meta.phone-number-id:}") String phoneNumberId,
      @Value("${labourly.whatsapp.meta.api-version:v21.0}") String apiVersion,
      ObjectMapper mapper) {
    this.accessToken = accessToken == null ? "" : accessToken.trim();
    this.phoneNumberId = phoneNumberId == null ? "" : phoneNumberId.trim();
    this.apiVersion = apiVersion == null || apiVersion.isBlank() ? "v21.0" : apiVersion.trim();
    this.mapper = mapper;
    this.http = ExternalHttp.client(Duration.ofSeconds(5));
  }

  @Override
  public boolean isConfigured() {
    return !accessToken.isBlank() && !phoneNumberId.isBlank();
  }

  @Override
  public String sendTemplate(
      String e164Phone, TemplateCode templateCode, String languageCode, String... params) {
    if (!isConfigured()) {
      throw new AuthFailure(503, "WhatsApp Business provider credentials are not configured.");
    }
    if (e164Phone == null || e164Phone.isBlank()) {
      throw new IllegalArgumentException("Recipient phone is required for WhatsApp dispatch.");
    }
    String cleanPhone = e164Phone.replace("+", "").trim();
    String templateLang = mapTemplateLang(languageCode);
    List<Map<String, String>> bodyParams =
        java.util.Arrays.stream(params == null ? new String[0] : params)
            .map(p -> Map.of("type", "text", "text", p == null ? "" : p))
            .toList();

    Map<String, Object> payloadMap =
        Map.of(
            "messaging_product",
            "whatsapp",
            "to",
            cleanPhone,
            "type",
            "template",
            "template",
            Map.of(
                "name",
                templateCode.name().toLowerCase(),
                "language",
                Map.of("code", templateLang),
                "components",
                bodyParams.isEmpty()
                    ? List.of()
                    : List.of(Map.of("type", "body", "parameters", bodyParams))));
    String safeVersion =
        ExternalHttp.requireSafePathSegment(apiVersion, "v[0-9]{1,3}\\.[0-9]{1,3}", "API version");
    String safePhoneId =
        ExternalHttp.requireSafePathSegment(phoneNumberId, "[0-9]{5,30}", "phone number ID");
    try {
      String payload = mapper.writeValueAsString(payloadMap);
      URI endpoint =
          URI.create("https://graph.facebook.com/" + safeVersion + "/" + safePhoneId + "/messages");
      HttpRequest req =
          HttpRequest.newBuilder(endpoint)
              .timeout(Duration.ofSeconds(10))
              .header("Authorization", "Bearer " + accessToken)
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      String responseBody = ExternalHttp.readBoundedString(res, 65_536);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        throw new AuthFailure(502, "WhatsApp API rejected dispatch (" + res.statusCode() + ").");
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> body = mapper.readValue(responseBody, Map.class);
      if (body.get("messages") instanceof List<?> msgs && !msgs.isEmpty()) {
        Object first = msgs.getFirst();
        if (first instanceof Map<?, ?> m && m.get("id") != null) {
          return String.valueOf(m.get("id"));
        }
      }
      return "wa_sent";
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "WhatsApp gateway unreachable.");
    }
  }

  private static String mapTemplateLang(String languageCode) {
    if (languageCode == null) return "ta";
    return switch (languageCode.trim().toLowerCase()) {
      case "ta", "en", "kn", "hi" -> languageCode.trim().toLowerCase();
      default -> "ta";
    };
  }
}
