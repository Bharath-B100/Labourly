package in.nammacrew.dispute;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.booking.BookingAttendanceService;
import in.nammacrew.booking.BookingAttendanceService.MarkAttendancePayload;
import in.nammacrew.booking.BookingLifecycleService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.dispute.DisputeDTOs.AdminResolveDisputeRequest;
import in.nammacrew.dispute.DisputeDTOs.OpenDisputeRequest;
import in.nammacrew.dispute.DisputeDTOs.WorkerRespondDisputeRequest;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.payment.PaymentDTOs.VerifyPaymentRequest;
import in.nammacrew.payment.WageGuaranteeService;
import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///disputes_it",
      "payments.razorpay.key-id=rzp_test_key",
      "payments.razorpay.key-secret=rzp_test_secret",
      "payments.razorpay.webhook-secret=rzp_webhook_secret",
      "labourly.features.wage-guarantee-enabled=true",
      "labourly.features.disputes-enabled=true"
    })
class DisputeIT {

  @Autowired JdbcTemplate sql;
  @Autowired QuotationService quotations;
  @Autowired WageGuaranteeService wageGuarantee;
  @Autowired DisputeService disputes;
  @Autowired BookingAttendanceService attendance;
  @Autowired BookingLifecycleService lifecycle;
  @Autowired FeatureFlagsProperties flags;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;

  @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
  in.nammacrew.payment.RazorpayGatewayService gateway;

  @org.springframework.boot.test.mock.mockito.MockBean in.nammacrew.auth.OtpProvider otp;

  UUID customerId, otherCustomerId, workerId, otherWorkerId, adminId, tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    flags.getFeatures().setWageGuaranteeEnabled(true);
    flags.getFeatures().setDisputesEnabled(true);
    org.mockito.Mockito.doReturn("rfnd_disp_ok")
        .when(gateway)
        .refundPayment(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyLong(),
            org.mockito.ArgumentMatchers.anyString());
    tradeId =
        sql.queryForObject(
            "SELECT id FROM labour_categories WHERE code = 'ELECTRICIAN'", UUID.class);
    customerId = createUser("+919444444441", "Priya Customer", "CUSTOMER");
    otherCustomerId = createUser("+919444444442", "Arjun Outsider", "CUSTOMER");
    workerId = createUser("+919444444443", "Senthil Electrician", "WORKER");
    otherWorkerId = createUser("+919444444444", "Karthik Carpenter", "WORKER");
    adminId = createUser("+919444444445", "Meera Admin", "ADMIN");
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

  private UUID createConfirmedFundedBooking(
      UUID custId, UUID wkId, Instant start, int days, BigDecimal dailyInr, String orderSuffix)
      throws Exception {
    Instant end = start.plus(days, ChronoUnit.DAYS);
    UUID reqId = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities "
                + "WHERE state_id = 'lgd:33' AND lower(name) = 'coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, district, status, title, description, starts_at, ends_at, worker_count) "
            + "VALUES (?, ?, ?, 'TN', 'Coimbatore', 'Coimbatore', 'OPEN', 'Main DB Rewiring', 'Fix MCB trip', ?, ?, 1)",
        reqId,
        custId,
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

    UUID qId =
        quotations.submitQuote(
            wkId, reqId, new SubmitQuoteRequest(dailyInr, "PER_DAY", start, days, "Test rate"));
    UUID bId = quotations.acceptQuote(custId, qId);
    UUID cId =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bId);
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
        bId,
        cId,
        ord,
        "ck_" + orderSuffix,
        payable);
    wageGuarantee.verifyPayment(
        custId,
        bId,
        new VerifyPaymentRequest(
            ord, pay, hmac(ord + "|" + pay, "rzp_test_secret"), "v_" + orderSuffix));
    return bId;
  }

  private UUID insertEvidenceMedia(UUID ownerId) {
    UUID mediaId = UUID.randomUUID();
    sql.update(
        "INSERT INTO media_assets(id, owner_id, entity_type, content_type, file_size, storage_path) "
            + "VALUES (?, ?, 'DISPUTE_EVIDENCE', 'image/jpeg', 1200, ?)",
        mediaId,
        ownerId,
        mediaId + ".jpg");
    return mediaId;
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
  void freezeLockConcurrentlyPreventsDoubleReleaseAndSettlesPartialSplitDossier() throws Exception {
    Instant start1 = Instant.now().plus(10, ChronoUnit.DAYS);
    UUID bookingId =
        createConfirmedFundedBooking(
            customerId, workerId, start1, 2, new BigDecimal("1000.00"), "disp_1");

    // Seed booking chat thread & message + attendance log so dossier shows everything
    UUID threadId =
        sql.queryForObject(
            "INSERT INTO chat_threads(booking_id, customer_id, worker_id) VALUES (?, ?, ?) RETURNING id",
            UUID.class,
            bookingId,
            customerId,
            workerId);
    sql.update(
        "INSERT INTO chat_messages(thread_id, sender_id, body) VALUES (?, ?, 'Loose wire near meter')",
        threadId,
        customerId);

    // Day 1 confirmed cleanly -> PARTIALLY_RELEASED (Rs 1000 released, Rs 1000 held)
    var day1 =
        attendance.markDay(
            workerId, bookingId, new MarkAttendancePayload("2030-02-01", "PRESENT", "Day 1 done"));
    attendance.confirmDay(customerId, bookingId, day1.getFirst().id());

    // Day 2 logged & aged >25h so auto-release sweep competes with simultaneous openDispute!
    var day2 =
        attendance.markDay(
            workerId, bookingId, new MarkAttendancePayload("2030-02-02", "PRESENT", "Day 2 claim"));
    UUID day2Id =
        day2.stream().filter(l -> "2030-02-02".equals(l.workDate())).findFirst().orElseThrow().id();
    sql.update(
        "UPDATE booking_attendance_logs SET created_at = now() - interval '25 hours' WHERE id = ?",
        day2Id);

    UUID customerPhoto = insertEvidenceMedia(customerId);
    CountDownLatch ready = new CountDownLatch(2);
    CountDownLatch go = new CountDownLatch(1);
    var pool = Executors.newFixedThreadPool(2);
    try {
      Future<DisputeDTOs.DisputeView> openFut =
          pool.submit(
              () -> {
                ready.countDown();
                go.await();
                return disputes.openDispute(
                    customerId,
                    bookingId,
                    new OpenDisputeRequest(
                        "QUALITY_ISSUE",
                        "MCB box wiring left exposed and incomplete on day 2",
                        List.of(customerPhoto)));
              });
      Future<Integer> sweepFut =
          pool.submit(
              () -> {
                ready.countDown();
                go.await();
                return wageGuarantee.runAutoReleaseSweep();
              });
      ready.await();
      go.countDown();
      var dispute = openFut.get();
      int swept = sweepFut.get();
      assertNotNull(dispute.id());

      var paymentAfterRace = wageGuarantee.getAdminBookingPaymentOrNull(bookingId);
      assertNotNull(paymentAfterRace);
      assertTrue(
          paymentAfterRace.releasedGrossPaise() + paymentAfterRace.remainingHeldPaise()
              <= paymentAfterRace.fundedPaise());

      // If openDispute won first, state is DISPUTED and subsequent sweeps MUST return 0!
      if ("DISPUTED".equals(paymentAfterRace.state())) {
        assertEquals(0, swept);
        assertEquals(0, wageGuarantee.runAutoReleaseSweep());
      } else {
        // Auto-release finished first cleanly without double-spending; test explicit deterministic
        // freeze below too
        assertEquals(1, swept);
      }

      // Deterministic check: Worker responds offering free rework + site photo
      UUID workerPhoto = insertEvidenceMedia(workerId);
      var responded =
          disputes.respondToDispute(
              workerId,
              dispute.id(),
              new WorkerRespondDisputeRequest(
                  "Can visit tomorrow at 9 AM for free rework", true, null, List.of(workerPhoto)));
      assertEquals("WORKER_RESPONDED", responded.status());
      assertTrue(responded.reworkOffered());
      assertEquals(2, responded.evidence().size());

      var dossier = disputes.getAdminDossier(dispute.id());
      assertFalse(dossier.chatTranscript().isEmpty());
      assertFalse(dossier.attendanceLogs().isEmpty());

      // On deterministic held dispute, test PARTIAL_SPLIT settlement
      Instant startDet = Instant.now().plus(14, ChronoUnit.DAYS);
      UUID bookingDet =
          createConfirmedFundedBooking(
              customerId, workerId, startDet, 2, new BigDecimal("1000.00"), "disp_det");
      var dDet =
          disputes.openDispute(
              customerId,
              bookingDet,
              new OpenDisputeRequest(
                  "INCOMPLETE_WORK", "Half the switchboards remain unconnected.", List.of()));
      assertEquals(0, wageGuarantee.runAutoReleaseSweep());
      assertEquals("DISPUTED", wageGuarantee.getAdminBookingPaymentOrNull(bookingDet).state());

      var underRev = disputes.markUnderReview(adminId, dDet.id());
      assertEquals("UNDER_REVIEW", underRev.dispute().status());

      // Split Rs 2000 held: Rs 1200 to worker, Rs 800 refund to customer
      var resolved =
          disputes.resolveDispute(
              adminId,
              dDet.id(),
              new AdminResolveDisputeRequest(
                  "PARTIAL_SPLIT",
                  120_000L,
                  80_000L,
                  "Worker completed 60% of rooms; refund remainder.",
                  false,
                  true,
                  "Minor inspection needed"));
      assertEquals("RESOLVED", resolved.dispute().status());
      assertEquals("PARTIAL_SPLIT", resolved.dispute().resolutionType());
      assertEquals("PARTIALLY_RELEASED", resolved.payment().state());
      assertEquals(80_000L, resolved.payment().refundedPaise());
      assertEquals(
          120_000L,
          resolved.payment().releasedFeePaise() + resolved.payment().releasedWorkerPaise());
      assertEquals(0L, resolved.payment().remainingHeldPaise());
    } finally {
      pool.shutdownNow();
    }
  }

  @Test
  void reworkResumeWindowExpirySlaAbuseLimitAndIsolation() throws Exception {
    // 1. Booking 1: REWORK_AGREED resumes contract DISPUTED -> HELD
    Instant start1 = Instant.now().plus(20, ChronoUnit.DAYS);
    UUID b1 =
        createConfirmedFundedBooking(
            customerId, otherWorkerId, start1, 1, new BigDecimal("800.00"), "disp_rw");
    var d1 =
        disputes.openDispute(
            customerId,
            b1,
            new OpenDisputeRequest("DAMAGE", "Minor plaster crack near hinge", List.of()));
    assertEquals("DISPUTED", wageGuarantee.getAdminBookingPaymentOrNull(b1).state());

    var rw =
        disputes.resolveDispute(
            adminId,
            d1.id(),
            new AdminResolveDisputeRequest(
                "REWORK_AGREED",
                0L,
                0L,
                "Carpenter agreed to patch frame cleanly.",
                false,
                false,
                null));
    assertEquals("RESOLVED", rw.dispute().status());
    assertEquals("HELD", rw.payment().state());

    // Outsider / wrong participant checks
    mvc.perform(get("/api/v1/disputes/" + d1.id()).header("Authorization", bearer(otherCustomerId)))
        .andExpect(status().isForbidden());
    mvc.perform(
            post("/api/v1/bookings/" + b1 + "/disputes")
                .header("Authorization", bearer(otherWorkerId))
                .contentType("application/json")
                .content("{\"reasonCode\":\"OTHER\",\"description\":\"Worker trying to open\"}"))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/admin/disputes").header("Authorization", bearer(customerId)))
        .andExpect(status().isForbidden());

    // 2. Post-completion 7-day window expiry test
    Instant startExpired = Instant.now().plus(25, ChronoUnit.DAYS);
    UUID bExp =
        createConfirmedFundedBooking(
            otherCustomerId, otherWorkerId, startExpired, 1, new BigDecimal("500.00"), "disp_exp");
    sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", bExp);
    lifecycle.confirm(bExp, otherCustomerId, "COMPLETE");
    lifecycle.confirm(bExp, otherWorkerId, "COMPLETE");
    sql.update(
        "UPDATE booking_lifecycle_confirmations SET confirmed_at = now() - interval '8 days' WHERE booking_id = ?",
        bExp);
    AuthFailure expiredErr =
        assertThrows(
            AuthFailure.class,
            () ->
                disputes.openDispute(
                    otherCustomerId,
                    bExp,
                    new OpenDisputeRequest(
                        "QUALITY_ISSUE", "Too late dispute after 8 days completed.", List.of())));
    assertEquals(409, expiredErr.status());

    // 3. SLA monitor sweep marks overdue & NON_RESPONSE abuse flag idempotently
    Instant startSla = Instant.now().plus(30, ChronoUnit.DAYS);
    UUID bSla =
        createConfirmedFundedBooking(
            otherCustomerId, workerId, startSla, 1, new BigDecimal("700.00"), "disp_sla");
    var dSla =
        disputes.openDispute(
            otherCustomerId,
            bSla,
            new OpenDisputeRequest("NO_SHOW", "Worker failed to arrive this morning.", List.of()));
    sql.update(
        "UPDATE booking_disputes SET sla_respond_by = now() - interval '1 hour' WHERE id = ?",
        dSla.id());
    assertEquals(1, disputes.runSlaMonitorSweep());
    assertEquals(0, disputes.runSlaMonitorSweep());
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT COUNT(*) FROM user_abuse_flags WHERE user_id = ? AND flag_type = 'NON_RESPONSE'",
            Integer.class,
            workerId));

    // 4. Rolling 90-day abuse cap (default 5) blocks 6th dispute and persists FREQUENT_DISPUTES
    // flag
    for (int i = 0; i < 4; i++) {
      Instant s = Instant.now().plus(35 + i * 2L, ChronoUnit.DAYS);
      UUID bx =
          createConfirmedFundedBooking(
              otherCustomerId, otherWorkerId, s, 1, new BigDecimal("500.00"), "disp_cap_" + i);
      disputes.openDispute(
          otherCustomerId,
          bx,
          new OpenDisputeRequest("OTHER", "Dispute number check " + i, List.of()));
    }
    Instant s6 = Instant.now().plus(45, ChronoUnit.DAYS);
    UUID b6 =
        createConfirmedFundedBooking(
            otherCustomerId, otherWorkerId, s6, 1, new BigDecimal("500.00"), "disp_cap_6");
    AuthFailure rateErr =
        assertThrows(
            AuthFailure.class,
            () ->
                disputes.openDispute(
                    otherCustomerId,
                    b6,
                    new OpenDisputeRequest("OTHER", "Sixth dispute must be blocked.", List.of())));
    assertEquals(429, rateErr.status());
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT COUNT(*) FROM user_abuse_flags WHERE user_id = ? AND flag_type = 'FREQUENT_DISPUTES'",
            Integer.class,
            otherCustomerId));

    // 5. Feature flag OFF immediately returns 404 on dispute routes
    flags.getFeatures().setDisputesEnabled(false);
    mvc.perform(
            get("/api/v1/bookings/" + b1 + "/dispute").header("Authorization", bearer(customerId)))
        .andExpect(status().isNotFound());
  }

  private static String hmac(String payload, String secret) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
  }
}
