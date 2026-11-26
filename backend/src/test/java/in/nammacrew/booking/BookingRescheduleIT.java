package in.nammacrew.booking;

import static org.junit.jupiter.api.Assertions.*;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.booking.BookingRescheduleService.ProposeReschedulePayload;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.payment.WageGuaranteeService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///booking_reschedule_it",
      "payments.razorpay.key-id=rzp_test_key",
      "payments.razorpay.key-secret=rzp_test_secret",
      "payments.razorpay.webhook-secret=rzp_webhook_secret",
      "labourly.features.wage-guarantee-enabled=false"
    })
class BookingRescheduleIT {

  @Autowired JdbcTemplate sql;
  @Autowired BookingRescheduleService rescheduleService;
  @Autowired QuotationService quotations;
  @Autowired BookingLifecycleService lifecycle;
  @Autowired WageGuaranteeService wageGuarantee;
  @Autowired FeatureFlagsProperties flags;

  @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
  in.nammacrew.payment.RazorpayGatewayService gateway;

  @org.springframework.boot.test.mock.mockito.MockBean in.nammacrew.auth.OtpProvider otp;

  UUID customerId, workerId, tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    flags.getFeatures().setWageGuaranteeEnabled(false);
    org.mockito.Mockito.doReturn("rfnd_resched_ok")
        .when(gateway)
        .refundPayment(
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyLong(),
            org.mockito.ArgumentMatchers.anyString());
    tradeId =
        sql.queryForObject(
            "SELECT id FROM labour_categories WHERE code = 'ELECTRICIAN'", UUID.class);
    customerId = createUser("+919444444401", "Arjun Homeowner", "CUSTOMER");
    workerId = createUser("+919444444402", "Ravi Electrician", "WORKER");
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
    } else {
      sql.update(
          "INSERT INTO worker_profiles(user_id, primary_trade_id, visibility_enabled, availability_status) VALUES (?, ?, true, 'AVAILABLE')",
          id,
          tradeId);
      sql.update("INSERT INTO worker_service_coverage(worker_id, nationwide) VALUES (?, true)", id);
    }
    return id;
  }

  private UUID createOpenRequirement(Instant starts, Instant ends) {
    UUID reqId = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities "
                + "WHERE state_id = 'lgd:33' AND lower(name) = 'coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements("
            + "id, customer_id, category_id, title, description, worker_count, starts_at, ends_at, "
            + "city, district, state_code, status"
            + ") VALUES (?, ?, ?, 'Main Switchboard Upgrade', 'Rewire panel', 1, ?, ?, 'Coimbatore', 'Coimbatore', 'TN', 'OPEN')",
        reqId,
        customerId,
        tradeId,
        java.sql.Timestamp.from(starts),
        java.sql.Timestamp.from(ends));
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

  @Test
  void acceptingRescheduleCreatesLinkedBookingWithoutBreakingV7Immutability() {
    Instant s1 = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    Instant e1 = s1.plus(2, ChronoUnit.DAYS);
    UUID reqId = createOpenRequirement(s1, e1);
    UUID quoteId =
        quotations.submitQuote(
            workerId,
            reqId,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "PER_DAY", s1, 2, "Ok"));
    UUID oldBookingId = quotations.acceptQuote(customerId, quoteId);

    Instant s2 = s1.plus(5, ChronoUnit.DAYS);
    Instant e2 = s2.plus(2, ChronoUnit.DAYS);
    var proposed =
        rescheduleService.propose(
            customerId, oldBookingId, new ProposeReschedulePayload(s2, e2, "Materials delayed"));

    var accepted = rescheduleService.respond(workerId, oldBookingId, proposed.id(), "ACCEPTED");
    assertEquals("ACCEPTED", accepted.status());
    assertNotNull(accepted.resultingBookingId());
    assertNotEquals(oldBookingId, accepted.resultingBookingId());

    assertEquals(
        "CANCELLED",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, oldBookingId));
    assertEquals(
        Boolean.FALSE,
        sql.queryForObject(
            "SELECT reserved FROM booking_workers WHERE booking_id = ?",
            Boolean.class,
            oldBookingId));

    UUID newBookingId = accepted.resultingBookingId();
    assertEquals(
        "CONFIRMED",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, newBookingId));
    assertEquals(
        Boolean.TRUE,
        sql.queryForObject(
            "SELECT reserved FROM booking_workers WHERE booking_id = ?",
            Boolean.class,
            newBookingId));
    assertEquals(
        oldBookingId,
        sql.queryForObject(
            "SELECT booking_id FROM booking_reschedule_requests WHERE resulting_booking_id = ?",
            UUID.class,
            newBookingId));
    assertEquals(
        s2,
        sql.queryForObject(
                "SELECT starts_at FROM bookings WHERE id = ?",
                java.sql.Timestamp.class,
                newBookingId)
            .toInstant());
  }

  @Test
  void rescheduleRollsBackCleanlyWhenWorkerHasOverlapOnTargetDates() {
    Instant s1 = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    Instant e1 = s1.plus(1, ChronoUnit.DAYS);
    UUID req1 = createOpenRequirement(s1, e1);
    UUID q1 =
        quotations.submitQuote(
            workerId,
            req1,
            new SubmitQuoteRequest(new BigDecimal("900.00"), "FIXED_TOTAL", s1, 1, "J1"));
    UUID b1 = quotations.acceptQuote(customerId, q1);

    Instant busyStart = s1.plus(6, ChronoUnit.DAYS);
    Instant busyEnd = busyStart.plus(1, ChronoUnit.DAYS);
    UUID req2 = createOpenRequirement(busyStart, busyEnd);
    UUID q2 =
        quotations.submitQuote(
            workerId,
            req2,
            new SubmitQuoteRequest(new BigDecimal("900.00"), "FIXED_TOTAL", busyStart, 1, "J2"));
    quotations.acceptQuote(customerId, q2);

    assertThrows(
        AuthFailure.class,
        () ->
            rescheduleService.propose(
                customerId, b1, new ProposeReschedulePayload(busyStart, busyEnd, "Conflict")));
    assertEquals(
        "CONFIRMED",
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, b1));
  }

  @Test
  void inProgressBookingCannotBeRescheduledPastStart() {
    Instant s1 = Instant.now().minus(1, ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS);
    Instant e1 = s1.plus(2, ChronoUnit.DAYS);
    UUID reqId = createOpenRequirement(s1, e1);
    UUID qId = UUID.randomUUID();
    UUID bId = UUID.randomUUID();
    sql.update(
        "INSERT INTO quotations(id, requirement_id, worker_id, amount, pricing_basis, starts_at, duration_days, status) VALUES (?, ?, ?, 1000.00, 'FIXED_TOTAL', ?, 2, 'ACCEPTED')",
        qId,
        reqId,
        workerId,
        java.sql.Timestamp.from(s1));
    sql.update(
        "INSERT INTO bookings(id, quotation_id, amount, currency, pricing_basis, starts_at, ends_at, status) VALUES (?, ?, 1000.00, 'INR', 'FIXED_TOTAL', ?, ?, 'PENDING')",
        bId,
        qId,
        java.sql.Timestamp.from(s1),
        java.sql.Timestamp.from(e1));
    sql.update("INSERT INTO booking_workers(booking_id, worker_id) VALUES (?, ?)", bId, workerId);
    sql.update("UPDATE bookings SET status = 'CONFIRMED' WHERE id = ?", bId);

    lifecycle.confirm(bId, customerId, "START");
    lifecycle.confirm(bId, workerId, "START");

    assertThrows(
        AuthFailure.class,
        () ->
            rescheduleService.propose(
                customerId,
                bId,
                new ProposeReschedulePayload(
                    s1.plus(3, ChronoUnit.DAYS), e1.plus(3, ChronoUnit.DAYS), "Already started")));
  }

  @Test
  void mutualRescheduleRefundsHeldEscrow100PercentAndCreatesPendingLinkedContract()
      throws Exception {
    flags.getFeatures().setWageGuaranteeEnabled(true);
    Instant s1 = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    Instant e1 = s1.plus(1, ChronoUnit.DAYS);
    UUID reqId = createOpenRequirement(s1, e1);
    UUID qId =
        quotations.submitQuote(
            workerId,
            reqId,
            new SubmitQuoteRequest(new BigDecimal("1000.00"), "FIXED_TOTAL", s1, 1, "Pay"));
    UUID oldBookingId = quotations.acceptQuote(customerId, qId);

    UUID cId =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?",
            UUID.class,
            oldBookingId);
    long payable =
        sql.queryForObject(
            "SELECT customer_payable_paise FROM booking_payment_contracts WHERE id = ?",
            Long.class,
            cId);
    assertEquals(100_000L, payable);
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', 'ord_resched_1', 'ck_resched_1', ?, 'CREATED')",
        oldBookingId,
        cId,
        payable);
    String sig = hmac("ord_resched_1|pay_resched_1", "rzp_test_secret");
    wageGuarantee.verifyPayment(
        customerId,
        oldBookingId,
        new in.nammacrew.payment.PaymentDTOs.VerifyPaymentRequest(
            "ord_resched_1", "pay_resched_1", sig, "resched_pay_1"));

    Instant s2 = s1.plus(4, ChronoUnit.DAYS);
    Instant e2 = s2.plus(1, ChronoUnit.DAYS);
    var prop =
        rescheduleService.propose(
            customerId, oldBookingId, new ProposeReschedulePayload(s2, e2, "Shift schedule"));
    var acc = rescheduleService.respond(workerId, oldBookingId, prop.id(), "ACCEPTED");

    assertEquals(
        "REFUNDED",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE booking_id = ?",
            String.class,
            oldBookingId));
    assertEquals(
        100_000L,
        sql.queryForObject(
            "SELECT refunded_paise FROM booking_payment_contracts WHERE booking_id = ?",
            Long.class,
            oldBookingId));

    assertNotNull(acc.resultingBookingId());
    assertEquals(
        "PENDING",
        sql.queryForObject(
            "SELECT state FROM booking_payment_contracts WHERE booking_id = ?",
            String.class,
            acc.resultingBookingId()));
  }

  private static String hmac(String payload, String secret) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
  }
}
