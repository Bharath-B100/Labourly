package in.nammacrew.payment;

import static org.hamcrest.Matchers.in;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.booking.BookingAttendanceService;
import in.nammacrew.booking.BookingAttendanceService.MarkAttendancePayload;
import in.nammacrew.booking.BookingService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.marketplace.QuotationDTOs.MemberSplitInput;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.payment.PaymentDTOs.VerifyPaymentRequest;
import in.nammacrew.team.TeamDTOs.CreateTeamRequest;
import in.nammacrew.team.TeamDTOs.InviteMemberRequest;
import in.nammacrew.team.TeamService;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Phase 5 approval conditions required prior to Phase 6:
 *
 * <ol>
 *   <li>Failed gateway refunds transition contracts to PENDING_REFUND, enqueue a retry row, flag a
 *       reconciliation mismatch until retry/reconciliation succeeds, and mark FAILED_TERMINAL at 10
 *       failures.
 *   <li>Uneven 3334/3333/3333 bps crew splits assign rounding remainder deterministically and
 *       balance the double-entry ledger across planned & released shares.
 *   <li>Mid-booking cancellation after Day-1 partial attendance release computes <24h policy
 *       settlement strictly on the unworked remaining funds without double-paying.
 *   <li>Strict authorization checks on {@code GET /api/v1/bookings/{id}/crew} and {@code GET
 *       /api/v1/teams/my-earnings}.
 * </ol>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///phase5_conditions_it",
      "payments.razorpay.key-id=rzp_test_key",
      "payments.razorpay.key-secret=rzp_test_secret",
      "payments.razorpay.webhook-secret=rzp_webhook_secret",
      "labourly.features.wage-guarantee-enabled=true",
      "labourly.features.crew-lead-enabled=true",
      "labourly.features.work-passport-enabled=true",
      "labourly.features.disputes-enabled=true"
    })
class Phase5ConditionsIT {

  @Autowired JdbcTemplate sql;
  @Autowired WageGuaranteeService wageGuarantee;
  @Autowired TeamService teams;
  @Autowired QuotationService quotations;
  @Autowired BookingAttendanceService attendance;
  @Autowired BookingService bookingService;
  @Autowired FeatureFlagsProperties flags;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;
  @MockitoSpyBean RazorpayGatewayService gateway;
  @MockitoBean in.nammacrew.auth.OtpProvider otp;

  UUID customerId,
      leadId,
      helper1Id,
      helper2Id,
      outsiderCustomerId,
      outsiderWorkerId,
      adminId,
      tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    reset(gateway);
    flags.getFeatures().setWageGuaranteeEnabled(true);
    flags.getFeatures().setCrewLeadEnabled(true);
    flags.getFeatures().setWorkPassportEnabled(true);
    flags.getFeatures().setDisputesEnabled(true);
    tradeId =
        sql.queryForObject(
            "SELECT id FROM labour_categories WHERE code = 'ELECTRICIAN'", UUID.class);
    customerId = createUser("+919600000001", "Priya Customer", "CUSTOMER");
    leadId = createUser("+919600000002", "Senthil Lead", "WORKER");
    helper1Id = createUser("+919600000003", "Karthik Helper1", "WORKER");
    helper2Id = createUser("+919600000004", "Bala Helper2", "WORKER");
    outsiderCustomerId = createUser("+919600000005", "Outsider Customer", "CUSTOMER");
    outsiderWorkerId = createUser("+919600000006", "Outsider Worker", "WORKER");
    adminId = createUser("+919600000007", "Ops Admin", "ADMIN");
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

  private UUID openReq(Instant start, Instant end, int workers) {
    UUID reqId = UUID.randomUUID();
    var city =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities "
                + "WHERE state_id = 'lgd:33' AND lower(name) = 'coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, title, description, worker_count, starts_at, ends_at, city, district, state_code, status) "
            + "VALUES (?, ?, ?, 'House Rewire', 'Rewire test', ?, ?, ?, 'Coimbatore', 'Coimbatore', 'TN', 'OPEN')",
        reqId,
        customerId,
        tradeId,
        workers,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end));
    sql.update(
        "UPDATE labour_requirements SET location_source = 'CITY_CENTRE', location_city_id = ?, location_state_id = ?, "
            + "site_location = ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id = ?",
        city.get("id"),
        city.get("state_id"),
        city.get("longitude"),
        city.get("latitude"),
        reqId);
    return reqId;
  }

  private UUID createCrewTeamWithMembers() {
    var team =
        teams.createTeam(
            leadId,
            new CreateTeamRequest("Senthil Crew", tradeId, "Coimbatore", "Coimbatore", "TN"));
    teams.inviteMember(
        leadId, team.id(), new InviteMemberRequest("+919600000003", null, "HELPER", null));
    teams.inviteMember(
        leadId, team.id(), new InviteMemberRequest("+919600000004", null, "HELPER", null));
    teams.respondToInvite(helper1Id, team.id(), "ACCEPTED");
    teams.respondToInvite(helper2Id, team.id(), "ACCEPTED");
    return team.id();
  }

  private UUID fundBooking(UUID bookingId, String orderSuffix) throws Exception {
    UUID cId =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    long payable =
        sql.queryForObject(
            "SELECT customer_payable_paise FROM booking_payment_contracts WHERE id = ?",
            Long.class,
            cId);
    String ord = "ord_" + orderSuffix;
    String pay = "pay_" + orderSuffix;
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', ?, ?, ?, 'CREATED')",
        bookingId,
        cId,
        ord,
        "ck_" + orderSuffix,
        payable);
    String sig = hmac(ord + "|" + pay, "rzp_test_secret");
    wageGuarantee.verifyPayment(
        customerId, bookingId, new VerifyPaymentRequest(ord, pay, sig, "v_" + orderSuffix));
    return cId;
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

  private static String hmac(String payload, String secret) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
  }

  @Test
  void failedGatewayRefundTransitionsToPendingRefundReconcilesThenRetriesToRefunded()
      throws Exception {
    Instant s = Instant.now().plus(2, ChronoUnit.DAYS);
    UUID reqId = openReq(s, s.plus(1, ChronoUnit.DAYS), 1);
    UUID qId =
        quotations.submitQuote(
            leadId,
            reqId,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "FIXED_TOTAL", s, 1, "Pay"));
    UUID bookingId = quotations.acceptQuote(customerId, qId);
    UUID contractId = fundBooking(bookingId, "pr1");

    // Simulate transient gateway timeout during cancellation refund
    doThrow(new AuthFailure(502, "Razorpay gateway timeout"))
        .when(gateway)
        .refundPayment(eq("pay_pr1"), eq(100_000L), eq("cancel_refund:" + bookingId));

    bookingService.cancelBooking(customerId, bookingId, "Customer needed date shift");

    // Contract enters PENDING_REFUND and queues a durable retry row; ledger already balanced
    assertEquals(
        "PENDING_REFUND",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE id = ?", String.class, contractId));
    assertEquals(
        "PENDING",
        sql.queryForObject(
            "SELECT status FROM gateway_refund_attempts WHERE booking_id = ?",
            String.class,
            bookingId));
    assertEquals(
        "CAPTURED",
        sql.queryForObject(
            "SELECT status FROM payments WHERE provider_payment_id = 'pay_pr1'", String.class));

    // Reconciliation flags REFUND mismatch while attempt stays pending
    doReturn(
            List.of(
                new RazorpayGatewayService.GatewayPaymentStatus(
                    "pay_pr1", "ord_pr1", "captured", 100_000L)))
        .when(gateway)
        .fetchOrderPayments("ord_pr1");
    var recon1 = wageGuarantee.runReconciliation(adminId);
    assertTrue(
        recon1.mismatches().stream()
            .anyMatch(m -> "REFUND".equals(m.entityType()) && !m.resolved()));

    // Gateway recovers; retry due window passes -> transitions PENDING_REFUND -> REFUNDED &
    // resolves mismatch
    doReturn("rfnd_pr1_ok")
        .when(gateway)
        .refundPayment(eq("pay_pr1"), eq(100_000L), eq("cancel_refund:" + bookingId));
    sql.update(
        "UPDATE gateway_refund_attempts SET next_retry_at = now() - interval '1 second' WHERE booking_id = ?",
        bookingId);

    wageGuarantee.retryPendingGatewayRefunds();

    assertEquals(
        "SUCCEEDED",
        sql.queryForObject(
            "SELECT status FROM gateway_refund_attempts WHERE booking_id = ?",
            String.class,
            bookingId));
    assertEquals(
        "REFUNDED",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE id = ?", String.class, contractId));
    assertEquals(
        "REFUNDED",
        sql.queryForObject(
            "SELECT status FROM payments WHERE provider_payment_id = 'pay_pr1'", String.class));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT COUNT(*) FROM reconciliation_mismatches WHERE entity_type = 'REFUND' AND resolved = false",
            Integer.class));

    // Illegal state jump out of REFUNDED remains forbidden by DB trigger
    assertThrows(
        Exception.class,
        () ->
            sql.update(
                "UPDATE booking_payment_contracts SET state = 'HELD', version = version + 1 WHERE id = ?",
                contractId));
  }

  @Test
  void pendingRefundMarksFailedTerminalAfter10Attempts() throws Exception {
    Instant s = Instant.now().plus(3, ChronoUnit.DAYS);
    UUID reqId = openReq(s, s.plus(1, ChronoUnit.DAYS), 1);
    UUID qId =
        quotations.submitQuote(
            leadId,
            reqId,
            new SubmitQuoteRequest(new BigDecimal("500.00"), "FIXED_TOTAL", s, 1, "Pay"));
    UUID bookingId = quotations.acceptQuote(customerId, qId);
    UUID contractId = fundBooking(bookingId, "pr2");

    doThrow(new AuthFailure(502, "Persistent gateway failure"))
        .when(gateway)
        .refundPayment(eq("pay_pr2"), anyLong(), anyString());

    bookingService.cancelBooking(customerId, bookingId, "Plan changed");
    sql.update(
        "UPDATE gateway_refund_attempts SET attempt_count = 9, next_retry_at = now() - interval '1 second' WHERE booking_id = ?",
        bookingId);

    wageGuarantee.retryPendingGatewayRefunds();

    assertEquals(
        "FAILED_TERMINAL",
        sql.queryForObject(
            "SELECT status FROM gateway_refund_attempts WHERE booking_id = ?",
            String.class,
            bookingId));
    assertEquals(
        "PENDING_REFUND",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE id = ?", String.class, contractId));

    // Reconciliation continues surfacing FAILED_TERMINAL refund mismatches for admin ops
    var recon = wageGuarantee.runReconciliation(adminId);
    assertTrue(
        recon.mismatches().stream()
            .anyMatch(m -> "REFUND".equals(m.entityType()) && !m.resolved()));
  }

  @Test
  void unevenCrewSplits3333_3333_3334AllocateExactPaiseAndBalanceLedger() throws Exception {
    Instant s = Instant.now().plus(2, ChronoUnit.DAYS);
    UUID reqId = openReq(s, s.plus(1, ChronoUnit.DAYS), 3);
    UUID teamId = createCrewTeamWithMembers();

    // Rs 999.00 = 99,900 paise -> 3334/3333/3333 yields non-integer division; remainder goes to
    // Lead
    UUID qId =
        quotations.submitQuote(
            leadId,
            reqId,
            new SubmitQuoteRequest(
                new BigDecimal("999.00"),
                "FIXED_TOTAL",
                s,
                1,
                "Odd-sum 3-member electrical team",
                teamId,
                List.of(
                    new MemberSplitInput(leadId, 3334, "LEAD"),
                    new MemberSplitInput(helper1Id, 3333, "HELPER"),
                    new MemberSplitInput(helper2Id, 3333, "HELPER"))));
    UUID bookingId = quotations.acceptQuote(customerId, qId);
    fundBooking(bookingId, "uneven1");

    Integer sumBps =
        sql.queryForObject(
            "SELECT SUM(split_bps) FROM booking_workers WHERE booking_id = ?",
            Integer.class,
            bookingId);
    assertEquals(10_000, sumBps);

    // Lead planned = 33,306 + 2 remainder = 33,308 paise; Helper1 & Helper2 = 33,296 each; Sum =
    // 99,900
    assertEquals(
        33_308L,
        sql.queryForObject(
            "SELECT planned_amount_paise FROM booking_workers WHERE booking_id = ? AND worker_id = ?",
            Long.class,
            bookingId,
            leadId));
    assertEquals(
        33_296L,
        sql.queryForObject(
            "SELECT planned_amount_paise FROM booking_workers WHERE booking_id = ? AND worker_id = ?",
            Long.class,
            bookingId,
            helper1Id));
    assertEquals(
        99_900L,
        sql.queryForObject(
            "SELECT SUM(planned_amount_paise) FROM booking_workers WHERE booking_id = ?",
            Long.class,
            bookingId));

    // Mark and confirm Day 1 attendance for all 3 members
    String day1 = java.time.LocalDate.now().toString();
    attendance.markDay(
        leadId, bookingId, new MarkAttendancePayload(day1, "PRESENT", "Lead", leadId));
    attendance.markDay(
        helper1Id, bookingId, new MarkAttendancePayload(day1, "PRESENT", "H1", helper1Id));
    var allLogs =
        attendance.markDay(
            helper2Id, bookingId, new MarkAttendancePayload(day1, "PRESENT", "H2", helper2Id));
    for (var l : allLogs) {
      attendance.confirmDay(customerId, bookingId, l.id());
    }

    var payView = wageGuarantee.getBookingPayment(customerId, bookingId);
    assertEquals("RELEASED", payView.state());
    assertEquals(0L, payView.remainingHeldPaise());

    Long splitGrossSum =
        sql.queryForObject(
            "SELECT COALESCE(SUM(gross_share_paise), 0) FROM crew_ledger_splits WHERE booking_id = ?",
            Long.class,
            bookingId);
    Long splitNetSum =
        sql.queryForObject(
            "SELECT COALESCE(SUM(net_share_paise), 0) FROM crew_ledger_splits WHERE booking_id = ?",
            Long.class,
            bookingId);
    assertEquals(99_900L, splitGrossSum);
    assertEquals(payView.releasedWorkerPaise(), splitNetSum);

    Long ledgerDiff =
        sql.queryForObject(
            "SELECT ABS(SUM(CASE WHEN entry_type='DEBIT' THEN amount_paise ELSE -amount_paise END)) FROM ledger_entries WHERE booking_id = ?",
            Long.class,
            bookingId);
    assertEquals(0L, ledgerDiff);
  }

  @Test
  void midBookingCancellationAfterDay1AttendanceSettlesPartialAndRefundsUnworked()
      throws Exception {
    doReturn("rfnd_mid_ok").when(gateway).refundPayment(anyString(), anyLong(), anyString());

    Instant s = Instant.now().plus(2, ChronoUnit.HOURS);
    Instant e = s.plus(2, ChronoUnit.DAYS);
    UUID reqId = openReq(s, e, 1);
    UUID qId =
        quotations.submitQuote(
            leadId,
            reqId,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "PER_DAY", s, 2, "2-day work"));
    UUID bookingId = quotations.acceptQuote(customerId, qId);
    UUID contractId = fundBooking(bookingId, "mid1");

    // Confirm Day 1 attendance -> releases Day 1 gross = 100,000 paise -> PARTIALLY_RELEASED
    String day1 = java.time.LocalDate.now().toString();
    var logs =
        attendance.markDay(
            leadId, bookingId, new MarkAttendancePayload(day1, "PRESENT", "Day 1 done", null));
    attendance.confirmDay(customerId, bookingId, logs.getFirst().id());

    assertEquals(
        "PARTIALLY_RELEASED",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE id = ?", String.class, contractId));

    // Customer cancels <24h before Day 2 remainder -> 75% refund of remaining 100k = 75k; 25k
    // worker comp
    bookingService.cancelBooking(customerId, bookingId, "Scope stopped after Day 1");

    var finalPay = wageGuarantee.getBookingPayment(customerId, bookingId);
    assertEquals("REFUNDED", finalPay.state());
    assertEquals(125_000L, finalPay.releasedGrossPaise());
    assertEquals(75_000L, finalPay.refundedPaise());
    assertEquals(0L, finalPay.remainingHeldPaise());
    assertEquals(finalPay.fundedPaise(), finalPay.releasedGrossPaise() + finalPay.refundedPaise());

    Long ledgerDiff =
        sql.queryForObject(
            "SELECT ABS(SUM(CASE WHEN entry_type='DEBIT' THEN amount_paise ELSE -amount_paise END)) FROM ledger_entries WHERE booking_id = ?",
            Long.class,
            bookingId);
    assertEquals(0L, ledgerDiff);
  }

  @Test
  void strictAuthorizationOnCrewBreakdownAndMyEarnings() throws Exception {
    Instant s = Instant.now().plus(2, ChronoUnit.DAYS);
    UUID reqId = openReq(s, s.plus(1, ChronoUnit.DAYS), 3);
    UUID teamId = createCrewTeamWithMembers();
    UUID qId =
        quotations.submitQuote(
            leadId,
            reqId,
            new SubmitQuoteRequest(
                new BigDecimal("1000.00"),
                "FIXED_TOTAL",
                s,
                1,
                "Auth check",
                teamId,
                List.of(
                    new MemberSplitInput(leadId, 5000, "LEAD"),
                    new MemberSplitInput(helper1Id, 3000, "HELPER"),
                    new MemberSplitInput(helper2Id, 2000, "HELPER"))));
    UUID bookingId = quotations.acceptQuote(customerId, qId);

    // /bookings/{id}/crew: unauthenticated 401; outsider customer & non-crew worker 403/404; crew &
    // customer 200
    mvc.perform(get("/api/v1/bookings/" + bookingId + "/crew"))
        .andExpect(status().isUnauthorized());
    mvc.perform(
            get("/api/v1/bookings/" + bookingId + "/crew")
                .header("Authorization", bearer(outsiderCustomerId)))
        .andExpect(status().is(in(List.of(403, 404))));
    mvc.perform(
            get("/api/v1/bookings/" + bookingId + "/crew")
                .header("Authorization", bearer(outsiderWorkerId)))
        .andExpect(status().is(in(List.of(403, 404))));
    mvc.perform(
            get("/api/v1/bookings/" + bookingId + "/crew")
                .header("Authorization", bearer(helper1Id)))
        .andExpect(status().isOk());
    mvc.perform(
            get("/api/v1/bookings/" + bookingId + "/crew")
                .header("Authorization", bearer(customerId)))
        .andExpect(status().isOk());

    // /teams/my-earnings: unauthenticated 401; customer role 403; workers 200
    mvc.perform(get("/api/v1/teams/my-earnings")).andExpect(status().isUnauthorized());
    mvc.perform(
            get("/api/v1/teams/my-earnings").header("Authorization", bearer(outsiderCustomerId)))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/teams/my-earnings").header("Authorization", bearer(helper1Id)))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/teams/my-earnings").header("Authorization", bearer(leadId)))
        .andExpect(status().isOk());
  }
}
