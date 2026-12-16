package in.nammacrew.security;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.ProductionOtpProvider;
import in.nammacrew.kyc.KycProviderService;
import in.nammacrew.notification.MetaWhatsAppNotificationProvider;
import in.nammacrew.notification.WhatsAppNotificationProvider;
import in.nammacrew.payment.RazorpayGatewayService;
import in.nammacrew.shared.ExternalHttp;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.net.ssl.SSLSession;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

class ExternalHttpSecurityTest {

  @Test
  void sharedHttpClientNeverFollowsRedirects() {
    HttpClient client = ExternalHttp.client(Duration.ofSeconds(3));
    assertEquals(HttpClient.Redirect.NEVER, client.followRedirects());
  }

  @Test
  void boundedResponseReaderRejectsOversizedBodies() throws Exception {
    String okBody = "a".repeat(32);
    assertEquals(okBody, ExternalHttp.readBoundedString(responseOf(okBody), 32));
    assertThrows(
        IllegalStateException.class,
        () -> ExternalHttp.readBoundedString(responseOf("a".repeat(33)), 32));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "http://hooks.example.com/otp",
        "https://user:pass@hooks.example.com/otp",
        "https://hooks.example.com/otp?secret=1",
        "https://hooks.example.com/otp#frag",
        "https://localhost/otp",
        "https://sub.localhost/otp",
        "https://internal.local/otp",
        "https://metadata.internal/otp",
        "https://127.0.0.1/otp",
        "https://10.0.0.1/otp",
        "https://172.16.0.1/otp",
        "https://192.168.1.10/otp",
        "https://169.254.169.254/latest/meta-data",
        "https://100.64.0.1/otp",
        "https://[::1]/otp",
        "https://[fe80::1]/otp",
        "https://[fc00::1]/otp",
        "https://[::ffff:127.0.0.1]/otp"
      })
  void webhookValidatorRejectsInsecureAndInternalTargets(String rawUrl) {
    assertThrows(
        AuthFailure.class, () -> ExternalHttp.validateHttpsWebhookUri(rawUrl, "Test webhook"));
  }

  @Test
  void webhookValidatorAcceptsPublicHttpsEndpoint() {
    URI uri = ExternalHttp.validateHttpsWebhookUri("https://hooks.example.com/otp", "Test webhook");
    assertEquals("https", uri.getScheme());
    assertEquals("hooks.example.com", uri.getHost());
  }

  @Test
  void providerAdaptersRejectPathInjectionAndInternalWebhooks() {
    var beans = new StaticListableBeanFactory();
    beans.addBean("mapper", new ObjectMapper());
    var otp =
        new ProductionOtpProvider(
            "webhook",
            "",
            "",
            "",
            "https://169.254.169.254/latest/meta-data",
            "0123456789abcdefABCDEF!@#$%^&*()-_=+",
            beans.getBeanProvider(ObjectMapper.class));
    assertThrows(AuthFailure.class, () -> otp.sendOtp("+919000000001", "123456"));

    var kyc =
        new KycProviderService("webhook", "dummy-key", "https://127.0.0.1/kyc", new ObjectMapper());
    assertThrows(
        AuthFailure.class,
        () -> kyc.initiateVerification(UUID.randomUUID(), "https://labourly.in/cb"));

    var kycBadCb = new KycProviderService("surepass", "dummy-key", "", new ObjectMapper());
    assertThrows(
        IllegalArgumentException.class,
        () -> kycBadCb.initiateVerification(UUID.randomUUID(), "javascript:alert(1)"));

    var razorpay =
        new RazorpayGatewayService("rzp_test_key", "rzp_test_secret", new ObjectMapper());
    assertThrows(IllegalArgumentException.class, () -> razorpay.releaseHeldTransfer("../orders"));
    assertThrows(
        IllegalArgumentException.class, () -> razorpay.refundPayment("pay_1/../../x", 100, "k"));

    var whatsapp =
        new MetaWhatsAppNotificationProvider(
            "dummy-token", "12345/../../me", "v21.0", new ObjectMapper());
    assertThrows(
        IllegalArgumentException.class,
        () ->
            whatsapp.sendTemplate(
                "+919000000001",
                WhatsAppNotificationProvider.TemplateCode.BOOKING_CONFIRMED,
                "en",
                "Test"));
  }

  private static HttpResponse<InputStream> responseOf(String body) {
    InputStream stream = new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8));
    return new HttpResponse<>() {
      @Override
      public int statusCode() {
        return 200;
      }

      @Override
      public HttpRequest request() {
        return null;
      }

      @Override
      public Optional<HttpResponse<InputStream>> previousResponse() {
        return Optional.empty();
      }

      @Override
      public HttpHeaders headers() {
        return HttpHeaders.of(Map.of(), (k, v) -> true);
      }

      @Override
      public InputStream body() {
        return stream;
      }

      @Override
      public Optional<SSLSession> sslSession() {
        return Optional.empty();
      }

      @Override
      public URI uri() {
        return URI.create("https://example.com");
      }

      @Override
      public HttpClient.Version version() {
        return HttpClient.Version.HTTP_1_1;
      }
    };
  }
}
