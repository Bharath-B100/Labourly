package in.nammacrew.kyc;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.shared.ExternalHttp;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Env-driven Government ID / Aadhaar KYC provider adapter (Surepass / DigiLocker / Webhook). Fails
 * closed with 503 until licensed production KYC credentials are provisioned.
 */
@Service
public class KycProviderService {

  public record KycSessionResponse(String provider, String verificationRef, String redirectUrl) {}

  private final String provider;
  private final String apiKey;
  private final String webhookUrl;
  private final ObjectMapper mapper;
  private final HttpClient http;

  public KycProviderService(
      @Value("${kyc.provider:none}") String provider,
      @Value("${kyc.api-key:}") String apiKey,
      @Value("${kyc.webhook-url:}") String webhookUrl,
      ObjectMapper mapper) {
    this.provider = provider == null ? "none" : provider.trim().toLowerCase();
    this.apiKey = apiKey == null ? "" : apiKey.trim();
    this.webhookUrl = webhookUrl == null ? "" : webhookUrl.trim();
    this.mapper = mapper;
    this.http = ExternalHttp.client(Duration.ofSeconds(6));
  }

  public boolean isConfigured() {
    return !"none".equals(provider) && !apiKey.isEmpty();
  }

  public KycSessionResponse initiateVerification(UUID userId, String callbackUrl) {
    if (!isConfigured()) {
      throw new AuthFailure(
          503,
          "Government KYC verification provider is not configured yet. Configure KYC_PROVIDER and KYC_API_KEY.");
    }
    String endpoint =
        switch (provider) {
          case "surepass" -> "https://kyc-api.surepass.io/api/v1/digilocker/initialize";
          case "webhook" -> webhookUrl;
          default -> throw new AuthFailure(503, "Unsupported KYC provider: " + provider);
        };
    if (endpoint == null || endpoint.isBlank()) {
      throw new AuthFailure(503, "KYC endpoint URL is missing.");
    }
    final URI endpointUri;
    if ("webhook".equals(provider)) {
      endpointUri = ExternalHttp.validateHttpsWebhookUri(endpoint, "KYC webhook");
    } else {
      try {
        endpointUri = URI.create(endpoint);
      } catch (IllegalArgumentException ex) {
        throw new AuthFailure(503, "KYC endpoint URL is invalid.");
      }
    }
    if (callbackUrl != null && !callbackUrl.isBlank()) {
      final URI cb;
      try {
        cb = URI.create(callbackUrl.trim());
      } catch (IllegalArgumentException ex) {
        throw new IllegalArgumentException("Invalid KYC callback URL.");
      }
      String cbScheme = cb.getScheme() == null ? "" : cb.getScheme().toLowerCase();
      if (!"https".equals(cbScheme) && !"nammacrew".equals(cbScheme)) {
        throw new IllegalArgumentException("KYC callback URL must use https or nammacrew scheme.");
      }
    }
    try {
      String body =
          mapper.writeValueAsString(
              Map.of(
                  "userId",
                  userId.toString(),
                  "redirect_url",
                  callbackUrl == null ? "" : callbackUrl.trim()));
      HttpRequest req =
          HttpRequest.newBuilder(endpointUri)
              .timeout(Duration.ofSeconds(10))
              .header("Authorization", "Bearer " + apiKey)
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(body))
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      String responseBody = ExternalHttp.readBoundedString(res, 65_536);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        throw new AuthFailure(502, "KYC provider returned HTTP " + res.statusCode());
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> parsed = mapper.readValue(responseBody, Map.class);
      return new KycSessionResponse(
          provider,
          String.valueOf(parsed.getOrDefault("client_id", parsed.getOrDefault("id", ""))),
          String.valueOf(parsed.getOrDefault("url", "")));
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "Unable to initiate KYC session right now.");
    }
  }
}
