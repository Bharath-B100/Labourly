package in.nammacrew.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.shared.ExternalHttp;
import java.io.InputStream;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Env-driven Razorpay Orders + Route On-Hold Transfers gateway adapter. Fails closed with 503 when
 * RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not configured; never logs or persists payment secrets.
 */
@Service
public class RazorpayGatewayService {

  public record PaymentOrder(
      String orderId, long amountPaise, String currency, String keyId, String transferId) {}

  public record GatewayPaymentStatus(
      String paymentId, String orderId, String status, long amountPaise) {}

  private final String keyId;
  private final String keySecret;
  private final String webhookSecret;
  private final boolean routeEnabled;
  private final ObjectMapper mapper;
  private final HttpClient http;

  public RazorpayGatewayService(
      @Value("${payments.razorpay.key-id:}") String keyId,
      @Value("${payments.razorpay.key-secret:}") String keySecret,
      ObjectMapper mapper) {
    this(keyId, keySecret, "", false, mapper);
  }

  @Autowired
  public RazorpayGatewayService(
      @Value("${payments.razorpay.key-id:}") String keyId,
      @Value("${payments.razorpay.key-secret:}") String keySecret,
      @Value("${payments.razorpay.webhook-secret:}") String webhookSecret,
      @Value("${payments.razorpay.route-enabled:false}") boolean routeEnabled,
      ObjectProvider<ObjectMapper> mapperProvider) {
    this(
        keyId,
        keySecret,
        webhookSecret,
        routeEnabled,
        mapperProvider.getIfAvailable(ObjectMapper::new));
  }

  private RazorpayGatewayService(
      String keyId,
      String keySecret,
      String webhookSecret,
      boolean routeEnabled,
      ObjectMapper mapper) {
    this.keyId = keyId == null ? "" : keyId.trim();
    this.keySecret = keySecret == null ? "" : keySecret.trim();
    this.webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
    this.routeEnabled = routeEnabled;
    this.mapper = mapper == null ? new ObjectMapper() : mapper;
    this.http = ExternalHttp.client(Duration.ofSeconds(6));
  }

  public boolean isConfigured() {
    return !keyId.isEmpty() && !keySecret.isEmpty();
  }

  public boolean isWebhookConfigured() {
    return !webhookSecret.isEmpty();
  }

  public PaymentOrder createBookingOrder(UUID bookingId, BigDecimal amountInr) {
    return createBookingOrderPaise(bookingId, PaymentMath.rupeesToPaise(amountInr), null, 0L);
  }

  /**
   * Creates a Razorpay order for exact integer paise, optionally attaching a Route Linked Account
   * transfer with {@code on_hold=1} so funds stay escrowed at the licensed PA until attendance
   * confirms release.
   */
  public PaymentOrder createBookingOrderPaise(
      UUID bookingId, long amountPaise, String linkedAccountId, long workerTargetPaise) {
    if (!isConfigured()) {
      throw new AuthFailure(
          503,
          "Online payment gateway is not configured yet. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.");
    }
    if (amountPaise <= 0) {
      throw new IllegalArgumentException("Order amount paise must be > 0.");
    }
    try {
      Map<String, Object> bodyMap = new java.util.LinkedHashMap<>();
      bodyMap.put("amount", amountPaise);
      bodyMap.put("currency", "INR");
      bodyMap.put("receipt", "bk_" + bookingId.toString().replace("-", "").substring(0, 16));
      if (routeEnabled
          && linkedAccountId != null
          && !linkedAccountId.isBlank()
          && workerTargetPaise > 0) {
        bodyMap.put(
            "transfers",
            List.of(
                Map.of(
                    "account",
                    linkedAccountId.trim(),
                    "amount",
                    workerTargetPaise,
                    "currency",
                    "INR",
                    "on_hold",
                    1,
                    "notes",
                    Map.of("booking_id", bookingId.toString()))));
      }
      String payload = mapper.writeValueAsString(bodyMap);
      HttpRequest req =
          HttpRequest.newBuilder(URI.create("https://api.razorpay.com/v1/orders"))
              .timeout(Duration.ofSeconds(10))
              .header("Authorization", basicAuth())
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      String responseBody = ExternalHttp.readBoundedString(res, 262_144);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        throw new AuthFailure(502, "Razorpay order creation failed (" + res.statusCode() + ").");
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> body = mapper.readValue(responseBody, Map.class);
      String transferId = null;
      Object transfers = body.get("transfers");
      if (transfers instanceof Map<?, ?> tm
          && tm.get("items") instanceof List<?> items
          && !items.isEmpty()) {
        Object first = items.get(0);
        if (first instanceof Map<?, ?> fm && fm.get("id") != null) {
          transferId = String.valueOf(fm.get("id"));
        }
      }
      return new PaymentOrder(
          String.valueOf(body.get("id")), amountPaise, "INR", keyId, transferId);
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "Payment gateway unavailable.");
    }
  }

  public void releaseHeldTransfer(String transferId) {
    if (transferId == null || transferId.isBlank()) {
      return;
    }
    if (!isConfigured()) {
      throw new AuthFailure(503, "Razorpay credentials missing to release held Route transfer.");
    }
    String safeTransferId =
        ExternalHttp.requireSafePathSegment(transferId, "[A-Za-z0-9_]{4,80}", "transfer ID");
    try {
      String payload = mapper.writeValueAsString(Map.of("on_hold", false));
      HttpRequest req =
          HttpRequest.newBuilder(
                  URI.create("https://api.razorpay.com/v1/transfers/" + safeTransferId))
              .timeout(Duration.ofSeconds(10))
              .header("Authorization", basicAuth())
              .header("Content-Type", "application/json")
              .method("PATCH", HttpRequest.BodyPublishers.ofString(payload))
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      ExternalHttp.readBoundedString(res, 65_536);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        throw new AuthFailure(502, "Razorpay Route release failed (" + res.statusCode() + ").");
      }
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "Payment gateway transfer release unavailable.");
    }
  }

  public String refundPayment(String paymentId, long amountPaise, String idempotencyKey) {
    if (!isConfigured()) {
      throw new AuthFailure(503, "Razorpay credentials missing to initiate refund.");
    }
    if (paymentId == null || paymentId.isBlank() || amountPaise <= 0) {
      throw new IllegalArgumentException(
          "Valid payment ID and positive amount required for refund.");
    }
    String safePaymentId =
        ExternalHttp.requireSafePathSegment(paymentId, "[A-Za-z0-9_]{4,80}", "payment ID");
    try {
      String payload =
          mapper.writeValueAsString(
              Map.of(
                  "amount",
                  amountPaise,
                  "speed",
                  "optimum",
                  "notes",
                  Map.of("idempotency_key", idempotencyKey == null ? "" : idempotencyKey)));
      HttpRequest req =
          HttpRequest.newBuilder(
                  URI.create("https://api.razorpay.com/v1/payments/" + safePaymentId + "/refund"))
              .timeout(Duration.ofSeconds(10))
              .header("Authorization", basicAuth())
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      String responseBody = ExternalHttp.readBoundedString(res, 65_536);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        throw new AuthFailure(502, "Razorpay refund failed (" + res.statusCode() + ").");
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> parsed = mapper.readValue(responseBody, Map.class);
      return String.valueOf(parsed.get("id"));
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "Payment gateway refund unavailable.");
    }
  }

  public List<GatewayPaymentStatus> fetchOrderPayments(String orderId) {
    if (!isConfigured() || orderId == null || orderId.isBlank()) {
      return List.of();
    }
    try {
      String safeOrderId =
          ExternalHttp.requireSafePathSegment(orderId, "[A-Za-z0-9_]{4,80}", "order ID");
      HttpRequest req =
          HttpRequest.newBuilder(
                  URI.create("https://api.razorpay.com/v1/orders/" + safeOrderId + "/payments"))
              .timeout(Duration.ofSeconds(8))
              .header("Authorization", basicAuth())
              .GET()
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      String responseBody = ExternalHttp.readBoundedString(res, 262_144);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        return List.of();
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> parsed = mapper.readValue(responseBody, Map.class);
      Object itemsObj = parsed.get("items");
      if (!(itemsObj instanceof List<?> items)) {
        return List.of();
      }
      java.util.List<GatewayPaymentStatus> out = new java.util.ArrayList<>();
      for (Object item : items) {
        if (item instanceof Map<?, ?> m) {
          long amt = m.get("amount") instanceof Number n ? n.longValue() : 0L;
          out.add(
              new GatewayPaymentStatus(
                  String.valueOf(m.get("id")),
                  String.valueOf(m.get("order_id")),
                  String.valueOf(m.get("status")),
                  amt));
        }
      }
      return out;
    } catch (Exception e) {
      return List.of();
    }
  }

  public boolean verifySignature(String orderId, String paymentId, String signatureHex) {
    if (!isConfigured() || orderId == null || paymentId == null || signatureHex == null) {
      return false;
    }
    return verifyHmacSha256(orderId + "|" + paymentId, keySecret, signatureHex);
  }

  public boolean verifyWebhookSignature(String rawBody, String signatureHex) {
    if (!isWebhookConfigured() || rawBody == null || signatureHex == null) {
      return false;
    }
    return verifyHmacSha256(rawBody, webhookSecret, signatureHex);
  }

  public static boolean verifyHmacSha256(String payload, String secret, String signatureHex) {
    if (payload == null || secret == null || secret.isEmpty() || signatureHex == null) {
      return false;
    }
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      byte[] digest = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
      String expected = HexFormat.of().formatHex(digest);
      return MessageDigest.isEqual(
          expected.getBytes(StandardCharsets.UTF_8),
          signatureHex.trim().toLowerCase().getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) {
      return false;
    }
  }

  private String basicAuth() {
    return "Basic "
        + Base64.getEncoder()
            .encodeToString((keyId + ":" + keySecret).getBytes(StandardCharsets.UTF_8));
  }
}
