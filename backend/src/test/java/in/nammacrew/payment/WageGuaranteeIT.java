package in.nammacrew.payment;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.booking.BookingAttendanceService;
import in.nammacrew.booking.BookingAttendanceService.MarkAttendancePayload;
import in.nammacrew.booking.BookingLifecycleService;
import in.nammacrew.booking.BookingService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.payment.PaymentDTOs.AdminPaymentActionRequest;
import in.nammacrew.payment.PaymentDTOs.VerifyPaymentRequest;
import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///wage_guarantee_it",
      "payments.razorpay.key-id=rzp_test_key",
      "payments.razorpay.key-secret=rzp_test_secret",
      "payments.razorpay.webhook-secret=rzp_webhook_secret",
      "labourly.features.wage-guarantee-enabled=true"
    })
class WageGuaranteeIT {

  @Autowired JdbcTemplate sql;
  @Autowired QuotationService quotations;
  @Autowired WageGuaranteeService wageGuarantee;
  @Autowired BookingAttendanceService attendance;
  @Autowired BookingLifecycleService lifecycle;
  @Autowired BookingService bookingService;
  @Autowired LedgerService ledger;
  @Autowired FeatureFlagsProperties flags;
  @Autowired PlatformTransactionManager txManager;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;

  @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
  RazorpayGatewayService gateway;

  @org.springframework.boot.test.mock.mockito.MockBean in.nammacrew.auth.OtpProvider otp;

  UUID customerId, workerId, otherCustomerId, adminId, tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    flags.getFeatures().setWageGuaranteeEnabled(true);
    org.mockito.Mockito.doReturn("rfnd_it_ok")
        .when(gateway)
        .refundPayment(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyLong(),
            org.mockito.ArgumentMatchers.anyString());
    tradeId =
        sql.queryForObject(
            "SELECT id FROM labour_categories WHERE code = 'ELECTRICIAN'", UUID.class);
    customerId = createUser("+919111111111", "Karthik Customer", "CUSTOMER");
    otherCustomerId = createUser("+919111111112", "Other Customer", "CUSTOMER");
    workerId = createUser("+919222222222", "Ravi Electrician", "WORKER");
    adminId = createUser("+919333333333", "Admin Ops", "ADMIN");
  }

  private UUID createUser(String phone, String name, String role) {
    UUID id = UUID.randomUUID();
    sql.update(
        "INSERT INTO users(id, phone, display_name, status, onboarding_state) VALUES (?, ?, ?, 'ACTIVE', 'COMPLETED')",
        id,
        phone,
        name);
    sql.update("INSERT INTO user_roles(user_id, role_code) VALUES (?, ?)", id, role);
    if ("CUSTOMER".equals(role)) {
      sql.update(
          "INSERT INTO customer_profiles(user_id, customer_type) VALUES (?, 'HOMEOWNER')", id);
    } else if ("WORKER".equals(role)) {
      sql.update(
          "INSERT INTO worker_profiles(user_id, primary_trade_id, visibility_enabled, availability_status) VALUES (?, ?, true, 'AVAILABLE')",
          id,
          tradeId);
      sql.update("INSERT INTO worker_service_coverage(worker_id, nationwide) VALUES (?, true)", id);
    }
    return id;
  }

  private UUID createOpenReq(UUID ownerId, Instant start, Instant end) {
    UUID reqId = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities "
                + "WHERE state_id = 'lgd:33' AND lower(name) = 'coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, district, status, title, description, starts_at, ends_at, worker_count) "
            + "VALUES (?, ?, ?, 'TN', 'Coimbatore', 'Coimbatore', 'OPEN', 'Panel Wiring', 'House wiring test', ?, ?, 1)",
        reqId,
        ownerId,
        tradeId,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end));
    sql.update(
        "UPDATE labour_requirements SET location_source = 'CITY_CENTRE', "
            + "location_city_id = ?, location_state_id = ?, "
            + "site_location = ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id = ?",
        cityRow.get("id"),
        cityRow.get("state_id"),
        cityRow.get("longitude"),
        cityRow.get("latitude"),
        reqId);
    return reqId;
  }

  private String bearer(UUID userId) {
    User u = users.findById(userId).orElseThrow();
    UUID sid = UUID.randomUUID();
    sql.update(
        "INSERT INTO auth_sessions(id, user_id, expires_at, revoked) VALUES (?, ?, now() + interval '1 hour', false)",
        sid,
        userId);
    return "Bearer " + jwt.generateAccessToken(u, sid);
  }

  @Test
  void firstPairFee8PctThenRepeatPair3PctWithDailyAttendanceReleasesAndWebhookReplay()
      throws Exception {
    Instant start1 = Instant.now().plus(2, ChronoUnit.DAYS);
    Instant end1 = start1.plus(2, ChronoUnit.DAYS);
    UUID req1 = createOpenReq(customerId, start1, end1);
    UUID quote1 =
        quotations.submitQuote(
            workerId,
            req1,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "PER_DAY", start1, 2, "Day rate"));

    // First booking fee must be 8% (800 bps) of Rs 2000 = Rs 160 fee, Rs 1840 worker net
    var preview1 = wageGuarantee.previewForQuote(customerId, quote1);
    assertFalse(preview1.isRepeatPair());
    assertEquals(800, preview1.platformFeeBps());
    assertEquals(200_000L, preview1.grossAmountPaise());
    assertEquals(16_000L, preview1.platformFeePaise());
    assertEquals(184_000L, preview1.netWorkerPaise());

    // Accept quote leaves booking PENDING until verified payment
    UUID booking1 = quotations.acceptQuote(customerId, quote1);
    assertEquals(
        "PENDING",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, booking1));

    // Seed an order row as checkout would & send signed webhook + replay 5x
    String orderId = "order_it_1";
    String payId = "pay_it_1";
    UUID contractId =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, booking1);
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', ?, 'it_checkout_1', 200000, 'CREATED')",
        booking1,
        contractId,
        orderId);

    String webhookBody =
        "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\""
            + payId
            + "\",\"order_id\":\""
            + orderId
            + "\",\"amount\":200000,\"currency\":\"INR\"}}}}";
    String sig = hmac(webhookBody, "rzp_webhook_secret");

    // Unauthorized/invalid webhook rejects cleanly
    mvc.perform(
            post("/api/v1/webhooks/razorpay")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Razorpay-Signature", "invalid_sig")
                .content(webhookBody))
        .andExpect(status().isUnauthorized());

    // Valid webhook processed + 5 duplicate replays produce exactly 1 hold transaction
    for (int i = 0; i < 5; i++) {
      mvc.perform(
              post("/api/v1/webhooks/razorpay")
                  .contentType(MediaType.APPLICATION_JSON)
                  .header("X-Razorpay-Signature", sig)
                  .header("X-Razorpay-Event-Id", "evt_replay_1")
                  .content(webhookBody))
          .andExpect(status().isOk());
    }

    assertEquals(
        "CONFIRMED",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, booking1));
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT count(*) FROM ledger_transactions WHERE booking_id = ? AND tx_type = 'PAYMENT_HOLD'",
            Integer.class,
            booking1));

    // Mutual day 1 confirmation releases Rs 1000 gross (Rs 920 worker, Rs 80 fee)
    var day1Logs =
        attendance.markDay(
            workerId, booking1, new MarkAttendancePayload("2030-01-01", "PRESENT", "Full day"));
    attendance.confirmDay(customerId, booking1, day1Logs.getFirst().id());

    var midView = wageGuarantee.getBookingPayment(workerId, booking1);
    assertEquals("PARTIALLY_RELEASED", midView.state());
    assertEquals(92_000L, midView.releasedWorkerPaise());
    assertEquals(8_000L, midView.releasedFeePaise());
    assertEquals(100_000L, midView.remainingHeldPaise());

    // Day 2 marked by worker silently -> simulate 25h elapsed -> auto-release triggers
    var day2Logs =
        attendance.markDay(
            workerId, booking1, new MarkAttendancePayload("2030-01-02", "PRESENT", "Day 2"));
    UUID day2Id =
        day2Logs.stream()
            .filter(l -> "2030-01-02".equals(l.workDate()))
            .findFirst()
            .orElseThrow()
            .id();
    sql.update(
        "UPDATE booking_attendance_logs SET created_at = now() - interval '25 hours' WHERE id = ?",
        day2Id);
    assertEquals(1, wageGuarantee.runAutoReleaseSweep());
    // Second sweep is strictly idempotent
    assertEquals(0, wageGuarantee.runAutoReleaseSweep());

    var endView = wageGuarantee.getBookingPayment(customerId, booking1);
    assertEquals("RELEASED", endView.state());
    assertEquals(184_000L, endView.releasedWorkerPaise());
    assertEquals(16_000L, endView.releasedFeePaise());
    assertEquals(0L, endView.remainingHeldPaise());

    // Mark booking completed via legal CONFIRMED -> IN_PROGRESS -> lifecycle COMPLETE flow
    sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", booking1);
    lifecycle.confirm(booking1, customerId, "COMPLETE");
    lifecycle.confirm(booking1, workerId, "COMPLETE");

    Instant start2 = Instant.now().plus(5, ChronoUnit.DAYS);
    UUID req2 = createOpenReq(customerId, start2, start2.plus(1, ChronoUnit.DAYS));
    UUID quote2 =
        quotations.submitQuote(
            workerId,
            req2,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "FIXED_TOTAL", start2, 1, "Repeat"));
    var preview2 = wageGuarantee.previewForQuote(customerId, quote2);
    assertTrue(preview2.isRepeatPair());
    assertEquals(300, preview2.platformFeeBps());
    assertEquals(3_000L, preview2.platformFeePaise());
    assertEquals(97_000L, preview2.netWorkerPaise());
  }

  @Test
  void ledgerAppendOnlyAndDoubleEntryBalanceEnforcedInPostgres() {
    Instant start = Instant.now().plus(2, ChronoUnit.DAYS);
    UUID req = createOpenReq(customerId, start, start.plus(1, ChronoUnit.DAYS));
    UUID q =
        quotations.submitQuote(
            workerId,
            req,
            new SubmitQuoteRequest(new BigDecimal("500.00"), "FIXED_TOTAL", start, 1, "Fixed"));
    UUID b = quotations.acceptQuote(customerId, q);
    UUID c =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, b);
    UUID acc = ledger.getOrCreateAccount("GATEWAY_CLEARING", null, null);
    UUID esc = ledger.getOrCreateAccount("BOOKING_ESCROW", b, null);

    // Unbalanced commit must fail at PostgreSQL deferred trigger level
    assertThrows(
        Exception.class,
        () ->
            new TransactionTemplate(txManager)
                .executeWithoutResult(
                    status -> {
                      UUID txId =
                          sql.queryForObject(
                              "INSERT INTO ledger_transactions(booking_id, contract_id, idempotency_key, tx_type) VALUES (?, ?, 'bad_tx', 'PAYMENT_HOLD') RETURNING id",
                              UUID.class,
                              b,
                              c);
                      sql.update(
                          "INSERT INTO ledger_entries(transaction_id, booking_id, account_id, entry_type, amount_paise) VALUES (?, ?, ?, 'DEBIT', 50000)",
                          txId,
                          b,
                          acc);
                      sql.update(
                          "INSERT INTO ledger_entries(transaction_id, booking_id, account_id, entry_type, amount_paise) VALUES (?, ?, ?, 'CREDIT', 40000)",
                          txId,
                          b,
                          esc);
                    }));

    // Balanced commit works cleanly, then UPDATE/DELETE is blocked by append-only trigger
    UUID validTx =
        ledger.recordBalancedTransaction(
            b,
            c,
            "good_tx",
            "PAYMENT_HOLD",
            null,
            "Balanced test",
            customerId,
            List.of(
                new LedgerService.EntryLine(acc, "DEBIT", 50_000L),
                new LedgerService.EntryLine(esc, "CREDIT", 50_000L)));
    assertThrows(
        DataIntegrityViolationException.class,
        () ->
            sql.update(
                "UPDATE ledger_entries SET amount_paise = 1 WHERE transaction_id = ?", validTx));
    assertThrows(
        DataIntegrityViolationException.class,
        () -> sql.update("DELETE FROM ledger_transactions WHERE id = ?", validTx));
  }

  @Test
  void overlapConflictDuringLateVerifyTriggersConflictAutoRefund() throws Exception {
    Instant start = Instant.now().plus(3, ChronoUnit.DAYS);
    Instant end = start.plus(2, ChronoUnit.DAYS);

    // Booking 1 accepted first (PENDING)
    UUID req1 = createOpenReq(customerId, start, end);
    UUID q1 =
        quotations.submitQuote(
            workerId,
            req1,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "FIXED_TOTAL", start, 2, "Job 1"));
    UUID b1 = quotations.acceptQuote(customerId, q1);
    UUID c1 =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, b1);
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', 'order_c1', 'ck_c1', 100000, 'CREATED')",
        b1,
        c1);

    // Other customer captures & confirms same worker on same dates first!
    UUID req2 = createOpenReq(otherCustomerId, start, end);
    UUID q2 =
        quotations.submitQuote(
            workerId,
            req2,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "FIXED_TOTAL", start, 2, "Job 2"));
    UUID b2 = quotations.acceptQuote(otherCustomerId, q2);
    UUID c2 =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, b2);
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', 'order_c2', 'ck_c2', 100000, 'CREATED')",
        b2,
        c2);
    String sig2 = hmac("order_c2|pay_c2", "rzp_test_secret");
    var paid2 =
        wageGuarantee.verifyPayment(
            otherCustomerId, b2, new VerifyPaymentRequest("order_c2", "pay_c2", sig2, "v2"));
    assertEquals("HELD", paid2.state());
    assertEquals(
        "CONFIRMED",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, b2));

    // Customer 1 finishes payment late -> GiST exclusion fires -> auto-refund + booking1 CANCELLED!
    String sig1 = hmac("order_c1|pay_c1", "rzp_test_secret");
    assertThrows(
        AuthFailure.class,
        () ->
            wageGuarantee.verifyPayment(
                customerId, b1, new VerifyPaymentRequest("order_c1", "pay_c1", sig1, "v1")));

    assertEquals(
        "CANCELLED",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, b1));
    assertEquals(
        "REFUNDED",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE booking_id = ?", String.class, b1));
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT count(*) FROM ledger_transactions WHERE booking_id = ? AND tx_type = 'CONFLICT_AUTO_REFUND'",
            Integer.class,
            b1));
  }

  @Test
  void authorizationIsolationAndAdminAuditAndFeatureFlagOffSafety() throws Exception {
    Instant start = Instant.now().plus(4, ChronoUnit.DAYS);
    UUID req = createOpenReq(customerId, start, start.plus(1, ChronoUnit.DAYS));
    UUID q =
        quotations.submitQuote(
            workerId,
            req,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "FIXED_TOTAL", start, 1, "Fixed"));
    UUID b = quotations.acceptQuote(customerId, q);
    UUID cId =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, b);

    // Outsider cannot inspect payment
    mvc.perform(
            get("/api/v1/payments/bookings/" + b).header("Authorization", bearer(otherCustomerId)))
        .andExpect(status().isForbidden());
    // Worker cannot initiate checkout
    mvc.perform(
            post("/api/v1/payments/bookings/" + b + "/checkout")
                .header("Authorization", bearer(workerId)))
        .andExpect(status().isForbidden());
    // Non-admin cannot reach admin payments
    mvc.perform(get("/api/v1/admin/payments").header("Authorization", bearer(customerId)))
        .andExpect(status().isForbidden());

    // Capture payment for b, test late customer cancel policy (<24h test -> adjust start directly
    // via req?)
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', 'order_auth', 'ck_auth', 100000, 'CREATED')",
        b,
        cId);
    wageGuarantee.verifyPayment(
        customerId,
        b,
        new VerifyPaymentRequest(
            "order_auth", "pay_auth", hmac("order_auth|pay_auth", "rzp_test_secret"), "v_auth"));

    // Admin HOLD with mandatory audit log; short reason fails 400
    assertThrows(
        IllegalArgumentException.class,
        () ->
            wageGuarantee.adminAction(
                adminId, cId, new AdminPaymentActionRequest("HOLD", "ok", null)));
    var held =
        wageGuarantee.adminAction(
            adminId, cId, new AdminPaymentActionRequest("HOLD", "Customer called support", null));
    assertEquals("DISPUTED", held.paymentState());
    assertEquals(1, wageGuarantee.listAdminAuditLogs().size());

    // Admin reconciliation runs cleanly
    var recon = wageGuarantee.runReconciliation(adminId);
    assertEquals("COMPLETED", recon.status());

    // Customer cancellation < 24h before start on a separate held booking applies 75% refund / 25%
    // compensation
    Instant soonStart = Instant.now().plus(6, ChronoUnit.HOURS);
    UUID cancelReq = createOpenReq(otherCustomerId, soonStart, soonStart.plus(1, ChronoUnit.DAYS));
    UUID cancelQ =
        quotations.submitQuote(
            workerId,
            cancelReq,
            new SubmitQuoteRequest(
                new BigDecimal("1000.00"), "FIXED_TOTAL", soonStart, 1, "Short notice"));
    UUID cancelBooking = quotations.acceptQuote(otherCustomerId, cancelQ);
    UUID cancelContract =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?",
            UUID.class,
            cancelBooking);
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', 'order_cancel_1', 'ck_cancel_1', 100000, 'CREATED')",
        cancelBooking,
        cancelContract);
    wageGuarantee.verifyPayment(
        otherCustomerId,
        cancelBooking,
        new VerifyPaymentRequest(
            "order_cancel_1",
            "pay_cancel_1",
            hmac("order_cancel_1|pay_cancel_1", "rzp_test_secret"),
            "v_cancel_1"));
    bookingService.cancelBooking(otherCustomerId, cancelBooking, "Owner postponed site work");
    var cancelledView = wageGuarantee.getBookingPayment(otherCustomerId, cancelBooking);
    assertEquals("REFUNDED", cancelledView.state());
    assertEquals(75_000L, cancelledView.refundedPaise());
    assertEquals(25_000L, cancelledView.releasedGrossPaise());

    // Turning feature flag OFF immediately blocks public payment routes & keeps quotes
    // instant-confirm
    flags.getFeatures().setWageGuaranteeEnabled(false);
    mvc.perform(get("/api/v1/payments/bookings/" + b).header("Authorization", bearer(customerId)))
        .andExpect(status().isNotFound());
  }

  private static String hmac(String payload, String secret) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
  }
}
