package in.nammacrew.security;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthController;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.AuthRateLimiter;
import in.nammacrew.auth.AuthService;
import in.nammacrew.booking.BookingService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.media.MediaController;
import in.nammacrew.media.MediaService;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.payment.LedgerService;
import in.nammacrew.payment.RazorpayGatewayService;
import in.nammacrew.payment.WageGuaranteeService;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.PlatformTransactionManager;

class SecurityFixesUnitTest {

  @Test
  void authControllerRateLimitsRefreshLogoutAndLegacyEndpoints() {
    AuthService authService = mock(AuthService.class);
    AuthRateLimiter limiter = new AuthRateLimiter();
    AuthController controller = new AuthController(authService, limiter);
    MockHttpServletRequest req = new MockHttpServletRequest();
    req.setRemoteAddr("203.0.113.10");

    for (int i = 0; i < 60; i++) {
      assertEquals(410, controller.legacySignInUnavailable(req).getStatusCode().value());
    }
    assertEquals(
        429,
        assertThrows(AuthFailure.class, () -> controller.legacySignInUnavailable(req)).status());

    var refreshReq = new AuthController.RefreshRequest("a".repeat(43));
    for (int i = 0; i < 120; i++) {
      controller.refresh(refreshReq, req);
    }
    assertEquals(
        429, assertThrows(AuthFailure.class, () -> controller.refresh(refreshReq, req)).status());

    for (int i = 0; i < 120; i++) {
      assertEquals(204, controller.logout(refreshReq, req).getStatusCode().value());
    }
    assertEquals(
        429, assertThrows(AuthFailure.class, () -> controller.logout(refreshReq, req)).status());
  }

  @Test
  void mediaDownloadSetsNosniffAndSandboxCspHeaders() {
    MediaService mediaService = mock(MediaService.class);
    UUID assetId = UUID.randomUUID();
    when(mediaService.loadImage(assetId, null, false))
        .thenReturn(new MediaService.MediaBytes(new byte[] {1, 2, 3}, "image/png", true));

    var response = new MediaController(mediaService).download(assetId, null);

    assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
    assertEquals(
        "default-src 'none'; sandbox", response.getHeaders().getFirst("Content-Security-Policy"));
    assertEquals("no-store", response.getHeaders().getCacheControl());
  }

  @Test
  @SuppressWarnings("unchecked")
  void razorpayWebhookRejectsMissingOrMismatchedCurrencyAndAmount() throws Exception {
    JdbcTemplate sql = mock(JdbcTemplate.class);
    FeatureFlagsProperties flags = new FeatureFlagsProperties();
    flags.getFeatures().setWageGuaranteeEnabled(true);
    RazorpayGatewayService gateway = mock(RazorpayGatewayService.class);
    when(gateway.verifyWebhookSignature(anyString(), anyString())).thenReturn(true);
    PlatformTransactionManager tx = mock(PlatformTransactionManager.class);
    ObjectProvider<ObjectMapper> mapperProvider = mock(ObjectProvider.class);
    when(mapperProvider.getIfAvailable(any())).thenReturn(new ObjectMapper());

    WageGuaranteeService service =
        new WageGuaranteeService(
            sql,
            flags,
            gateway,
            mock(LedgerService.class),
            mock(BookingService.class),
            mock(NotificationService.class),
            tx,
            mapperProvider);

    UUID bookingId = UUID.randomUUID();
    when(sql.queryForList(
            startsWith("INSERT INTO gateway_webhook_events"), eq(UUID.class), any(), any(), any()))
        .thenReturn(List.of(UUID.randomUUID()));
    when(sql.queryForList(startsWith("SELECT booking_id FROM payments"), eq("order_1")))
        .thenReturn(List.of(Map.of("booking_id", bookingId)));

    ResultSet rs = mock(ResultSet.class);
    when(rs.getString("id")).thenReturn(UUID.randomUUID().toString());
    when(rs.getString("booking_id")).thenReturn(bookingId.toString());
    when(rs.getString("customer_id")).thenReturn(UUID.randomUUID().toString());
    when(rs.getString("worker_id")).thenReturn(UUID.randomUUID().toString());
    when(rs.getString("pricing_basis")).thenReturn("FIXED_TOTAL");
    when(rs.getInt("duration_days")).thenReturn(1);
    when(rs.getInt("worker_count")).thenReturn(1);
    when(rs.getLong("customer_payable_paise")).thenReturn(200000L);
    when(rs.getString("fee_mode")).thenReturn("PLATFORM_ADDED");
    when(rs.getString("state")).thenReturn("PENDING_PAYMENT");
    when(rs.getTimestamp("payment_due_at"))
        .thenReturn(Timestamp.from(Instant.now().plusSeconds(3600)));
    when(rs.getString("team_id")).thenReturn(null);
    when(sql.query(
            startsWith("SELECT * FROM booking_payment_contracts"),
            any(RowMapper.class),
            eq(bookingId)))
        .thenAnswer(
            inv -> {
              RowMapper<Object> mapper = inv.getArgument(1);
              return List.of(mapper.mapRow(rs, 0));
            });

    String missingCurrency =
        "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_1\",\"order_id\":\"order_1\",\"amount\":200000}}}}";
    String wrongCurrency =
        "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_1\",\"order_id\":\"order_1\",\"amount\":200000,\"currency\":\"USD\"}}}}";
    String missingAmount =
        "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_1\",\"order_id\":\"order_1\",\"currency\":\"INR\"}}}}";
    String wrongAmount =
        "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_1\",\"order_id\":\"order_1\",\"amount\":100,\"currency\":\"INR\"}}}}";

    for (String payload : List.of(missingCurrency, wrongCurrency, missingAmount, wrongAmount)) {
      AuthFailure failure =
          assertThrows(AuthFailure.class, () -> service.processWebhook(payload, "sig", "evt"));
      assertEquals(400, failure.status());
    }
  }
}
