package in.nammacrew.team;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.booking.BookingAttendanceService;
import in.nammacrew.booking.BookingAttendanceService.MarkAttendancePayload;
import in.nammacrew.booking.BookingLifecycleService;
import in.nammacrew.booking.BookingQueryService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.marketplace.QuotationDTOs.MemberSplitInput;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.passport.PassportService;
import in.nammacrew.payment.PaymentDTOs.VerifyPaymentRequest;
import in.nammacrew.payment.WageGuaranteeService;
import in.nammacrew.team.TeamDTOs.CreateTeamRequest;
import in.nammacrew.team.TeamDTOs.InviteMemberRequest;
import in.nammacrew.team.TeamDTOs.MemberSplitEntry;
import in.nammacrew.team.TeamDTOs.UpdateTeamSplitsRequest;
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
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///crew_lead_it",
      "payments.razorpay.key-id=rzp_test_key",
      "payments.razorpay.key-secret=rzp_test_secret",
      "payments.razorpay.webhook-secret=rzp_webhook_secret",
      "labourly.features.crew-lead-enabled=true",
      "labourly.features.wage-guarantee-enabled=true",
      "labourly.features.work-passport-enabled=true"
    })
class TeamCrewLeadIT {

  @Autowired JdbcTemplate sql;
  @Autowired TeamService teams;
  @Autowired QuotationService quotations;
  @Autowired WageGuaranteeService wageGuarantee;
  @Autowired BookingAttendanceService attendance;
  @Autowired BookingLifecycleService lifecycle;
  @Autowired BookingQueryService bookingQueries;
  @Autowired PassportService passport;
  @Autowired FeatureFlagsProperties flags;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;
  @org.springframework.boot.test.mock.mockito.MockBean in.nammacrew.auth.OtpProvider otp;

  UUID customerId, leadId, helper1Id, helper2Id, outsiderId, tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    flags.getFeatures().setCrewLeadEnabled(true);
    flags.getFeatures().setWageGuaranteeEnabled(true);
    flags.getFeatures().setWorkPassportEnabled(true);

    tradeId =
        sql.queryForObject(
            "SELECT id FROM labour_categories WHERE code = 'ELECTRICIAN'", UUID.class);
    customerId = createUser("+919555555501", "Meena Customer", "CUSTOMER");
    leadId = createUser("+919555555502", "Senthil Mestri", "WORKER");
    helper1Id = createUser("+919555555503", "Karthik Helper", "WORKER");
    helper2Id = createUser("+919555555504", "Bala Helper", "WORKER");
    outsiderId = createUser("+919555555505", "Outsider Worker", "WORKER");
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

  private UUID openReq(Instant start, Instant end, int count) {
    UUID reqId = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities "
                + "WHERE state_id = 'lgd:33' AND lower(name) = 'coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements("
            + "id, customer_id, category_id, title, description, worker_count, starts_at, ends_at, "
            + "city, district, state_code, status"
            + ") VALUES (?, ?, ?, 'House Rewiring Crew', 'Full house wiring crew', ?, ?, ?, 'Coimbatore', 'Coimbatore', 'TN', 'OPEN')",
        reqId,
        customerId,
        tradeId,
        count,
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
  void featureFlagOffReturns404OnTeamsAndBlocksCrewBids() throws Exception {
    flags.getFeatures().setCrewLeadEnabled(false);
    mvc.perform(get("/api/v1/teams/me").header("Authorization", bearer(leadId)))
        .andExpect(status().isNotFound());
    assertThrows(
        AuthFailure.class,
        () ->
            teams.createTeam(
                leadId, new CreateTeamRequest("Disabled Crew", null, null, null, null)));
  }

  @Test
  void memberConsentAndSplitSum10000BpsAreStrictlyEnforced() {
    var team =
        teams.createTeam(
            leadId,
            new CreateTeamRequest("Kovai Mestri Crew", tradeId, "Coimbatore", "Coimbatore", "TN"));
    assertEquals(1, team.activeMemberCount());
    assertTrue(
        Boolean.TRUE.equals(
            sql.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id = ? AND role_code = 'CREW_LEAD')",
                Boolean.class,
                leadId)));

    // Invite helper via phone -> starts as INVITED, cannot bid before helper accepts
    teams.inviteMember(
        leadId, team.id(), new InviteMemberRequest("+919555555503", null, "HELPER", 4000));

    Instant s = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    Instant e = s.plus(2, ChronoUnit.DAYS);
    UUID reqId = openReq(s, e, 2);

    assertThrows(
        AuthFailure.class,
        () ->
            quotations.submitQuote(
                leadId,
                reqId,
                new SubmitQuoteRequest(
                    new BigDecimal("1000.00"),
                    "PER_DAY",
                    s,
                    2,
                    "Invited helper not consented yet",
                    team.id(),
                    List.of(
                        new MemberSplitInput(leadId, 6000, "LEAD"),
                        new MemberSplitInput(helper1Id, 4000, "HELPER")))));

    // Helper explicitly accepts
    teams.respondToInvite(helper1Id, team.id(), "ACCEPT");

    // Skewed split (sum != 10000) must fail
    assertThrows(
        AuthFailure.class,
        () ->
            quotations.submitQuote(
                leadId,
                reqId,
                new SubmitQuoteRequest(
                    new BigDecimal("1000.00"),
                    "PER_DAY",
                    s,
                    2,
                    "Bad split",
                    team.id(),
                    List.of(
                        new MemberSplitInput(leadId, 6000, "LEAD"),
                        new MemberSplitInput(helper1Id, 3000, "HELPER")))));

    assertThrows(
        IllegalArgumentException.class,
        () ->
            teams.updateDefaultSplits(
                leadId,
                team.id(),
                new UpdateTeamSplitsRequest(
                    List.of(
                        new MemberSplitEntry(leadId, 5000),
                        new MemberSplitEntry(helper1Id, 4500)))));
  }

  @Test
  void gistExclusionRejectsCrewQuoteWhenAnyHelperHasOverlappingReservation() throws Exception {
    Instant s = Instant.now().plus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    Instant e = s.plus(1, ChronoUnit.DAYS);

    // Reserve helper1 independently on the same slot (legacy instant confirm mode)
    flags.getFeatures().setWageGuaranteeEnabled(false);
    UUID hReq = openReq(s, e, 1);
    UUID hQuote =
        quotations.submitQuote(
            helper1Id,
            hReq,
            new SubmitQuoteRequest(new BigDecimal("800.00"), "FIXED_TOTAL", s, 1, "Solo job"));
    quotations.acceptQuote(customerId, hQuote);

    var team =
        teams.createTeam(
            leadId, new CreateTeamRequest("Star Crew", tradeId, "Coimbatore", null, "TN"));
    teams.inviteMember(leadId, team.id(), new InviteMemberRequest(null, helper1Id, "HELPER", 4000));
    teams.respondToInvite(helper1Id, team.id(), "ACCEPT");

    UUID crewReq = openReq(s, e, 2);
    assertThrows(
        AuthFailure.class,
        () ->
            quotations.submitQuote(
                leadId,
                crewReq,
                new SubmitQuoteRequest(
                    new BigDecimal("1800.00"),
                    "FIXED_TOTAL",
                    s,
                    1,
                    "Overlap test",
                    team.id(),
                    List.of(
                        new MemberSplitInput(leadId, 6000, "LEAD"),
                        new MemberSplitInput(helper1Id, 4000, "HELPER")))));
  }

  @Test
  void crewPerWorkerAttendancePostsTransparentLedgerSplitsAndPassportCredits() throws Exception {
    var team =
        teams.createTeam(
            leadId,
            new CreateTeamRequest(
                "Coimbatore Wiring Crew", tradeId, "Coimbatore", "Coimbatore", "TN"));
    teams.inviteMember(leadId, team.id(), new InviteMemberRequest(null, helper1Id, "HELPER", 3000));
    teams.inviteMember(leadId, team.id(), new InviteMemberRequest(null, helper2Id, "HELPER", 2000));
    teams.respondToInvite(helper1Id, team.id(), "ACCEPT");
    teams.respondToInvite(helper2Id, team.id(), "ACCEPT");

    Instant s = Instant.now().plus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    Instant e = s.plus(2, ChronoUnit.DAYS);
    UUID reqId = openReq(s, e, 3);

    // PER_DAY ₹2,000 for 2 days = ₹4,000 gross (400,000 paise), split 50% Lead / 30% H1 / 20% H2
    UUID quoteId =
        quotations.submitQuote(
            leadId,
            reqId,
            new SubmitQuoteRequest(
                new BigDecimal("2000.00"),
                "PER_DAY",
                s,
                2,
                "3-member electrical team",
                team.id(),
                List.of(
                    new MemberSplitInput(leadId, 5000, "LEAD"),
                    new MemberSplitInput(helper1Id, 3000, "HELPER"),
                    new MemberSplitInput(helper2Id, 2000, "HELPER"))));

    UUID bookingId = quotations.acceptQuote(customerId, quoteId);

    // Helper sees booking in their Bookings list & passes participant check
    assertFalse(bookingQueries.getWorkerBookings(helper1Id).isEmpty());
    assertEquals(3, bookingQueries.getBookingDetails(helper1Id, bookingId).crewMemberCount());

    // Outsider cannot inspect crew breakdown or booking
    assertThrows(AuthFailure.class, () -> teams.getBookingCrewBreakdown(outsiderId, bookingId));

    // Customer pays 1 escrow order via Wage Guarantee
    UUID cId =
        sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    long payable =
        sql.queryForObject(
            "SELECT customer_payable_paise FROM booking_payment_contracts WHERE id = ?",
            Long.class,
            cId);
    assertEquals(400_000L, payable);
    sql.update(
        "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, idempotency_key, amount_paise, status) "
            + "VALUES (?, ?, 'RAZORPAY', 'ord_crew_1', 'ck_crew_1', ?, 'CREATED')",
        bookingId,
        cId,
        payable);
    String sig = hmac("ord_crew_1|pay_crew_1", "rzp_test_secret");
    wageGuarantee.verifyPayment(
        customerId,
        bookingId,
        new VerifyPaymentRequest("ord_crew_1", "pay_crew_1", sig, "verify_crew_1"));

    // Day 1 per-worker attendance: Lead marks Helper 1 PRESENT; Helper 1 CANNOT self-confirm!
    String day1 = java.time.LocalDate.now().toString();
    var afterLeadMark =
        attendance.markDay(
            leadId,
            bookingId,
            new MarkAttendancePayload(day1, "PRESENT", "On site 8am", helper1Id));
    UUID h1LogId =
        afterLeadMark.stream()
            .filter(l -> helper1Id.equals(l.workerId()))
            .findFirst()
            .orElseThrow()
            .id();
    assertThrows(AuthFailure.class, () -> attendance.confirmDay(helper1Id, bookingId, h1LogId));

    // Also mark Lead & Helper 2 PRESENT for Day 1
    attendance.markDay(
        leadId, bookingId, new MarkAttendancePayload(day1, "PRESENT", "Lead on site", leadId));
    attendance.markDay(
        helper2Id, bookingId, new MarkAttendancePayload(day1, "PRESENT", "Ready", helper2Id));

    // Customer confirms all 3 Day-1 attendance logs -> releases each worker's split share!
    var logsAfterConfirm = attendance.confirmDay(customerId, bookingId, h1LogId);
    for (var log : logsAfterConfirm) {
      if (!helper1Id.equals(log.workerId())) {
        attendance.confirmDay(customerId, bookingId, log.id());
      }
    }

    // Check transparent ledger breakdown on Helper 1's own view:
    // H1 share = 30% of ₹4000 = ₹1200 -> Day 1 = ₹600 (60,000 paise) gross - 8% fee (4,800) =
    // 55,200 paise net
    var h1Earnings = teams.getMyCrewEarnings(helper1Id);
    assertEquals(120_000L, h1Earnings.totalPlannedPaise());
    assertEquals(60_000L, h1Earnings.totalReleasedGrossPaise());
    assertEquals(4_800L, h1Earnings.totalFeeSharePaise());
    assertEquals(55_200L, h1Earnings.totalReleasedNetPaise());
    assertEquals(1, h1Earnings.splits().size());

    // Double-entry ledger strictly balanced: SUM(DEBIT) == SUM(CREDIT)
    Long diff =
        sql.queryForObject(
            "SELECT ABS(SUM(CASE WHEN entry_type='DEBIT' THEN amount_paise ELSE -amount_paise END)) FROM ledger_entries WHERE booking_id = ?",
            Long.class,
            bookingId);
    assertEquals(0L, diff);

    // Helper 1 Work Passport automatically credits Day 1 and net earnings!
    var h1Passport = passport.getMyPassport(helper1Id);
    assertEquals(1, h1Passport.verifiedDays());
    assertEquals(55_200L, h1Passport.verifiedEarningsPaise());

    // Customer breakdown matches
    var breakdown = teams.getBookingCrewBreakdown(customerId, bookingId);
    assertEquals(3, breakdown.members().size());
    assertEquals(184_000L, breakdown.totalReleasedNetPaise());
  }

  private static String hmac(String payload, String secret) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
  }
}
