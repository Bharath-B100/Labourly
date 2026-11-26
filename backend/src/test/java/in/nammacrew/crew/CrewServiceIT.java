package in.nammacrew.crew;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.booking.BookingLifecycleService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.crew.CrewDTOs.RehireRequest;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import in.nammacrew.user.WorkerAvailabilityService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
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
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///crew_it",
      "labourly.features.my-crew-enabled=true",
      "labourly.features.work-passport-enabled=true"
    })
class CrewServiceIT {

  @Autowired JdbcTemplate sql;
  @Autowired CrewService crew;
  @Autowired QuotationService quotations;
  @Autowired BookingLifecycleService lifecycle;
  @Autowired WorkerAvailabilityService availability;
  @Autowired FeatureFlagsProperties flags;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;
  @org.springframework.boot.test.mock.mockito.MockBean in.nammacrew.auth.OtpProvider otp;

  UUID customerId, optedOutCustId, workerId, suspendedWorkerId, tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    flags.getFeatures().setMyCrewEnabled(true);
    flags.getFeatures().setWorkPassportEnabled(true);
    flags.getFeatures().setWageGuaranteeEnabled(false);
    tradeId =
        sql.queryForObject("SELECT id FROM labour_categories WHERE code = 'CARPENTER'", UUID.class);
    customerId = createUser("+919666666601", "Lakshmi Homeowner", "CUSTOMER");
    optedOutCustId = createUser("+919666666602", "Natarajan Builder", "CUSTOMER");
    workerId = createUser("+919666666611", "Murugan Carpenter", "WORKER");
    suspendedWorkerId = createUser("+919666666612", "Closed Worker", "WORKER");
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
          "INSERT INTO worker_profiles(user_id, primary_trade_id, experience_years, visibility_enabled, availability_status) VALUES (?, ?, 7, true, 'AVAILABLE')",
          id,
          tradeId);
      sql.update(
          "INSERT INTO worker_service_locations(worker_id, city, district, state_code, center) "
              + "VALUES (?, 'Coimbatore', 'Coimbatore', 'TN', ST_SetSRID(ST_MakePoint(76.9558, 11.0168), 4326)::geography)",
          id);
      sql.update("INSERT INTO worker_service_coverage(worker_id, nationwide) VALUES (?, true)", id);
    }
    return id;
  }

  private UUID insertCityRequirement(UUID custId, Instant start, Instant end, String status) {
    UUID reqId = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities WHERE state_id='lgd:33' AND lower(name)='coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, district, status, title, description, starts_at, ends_at, worker_count) "
            + "VALUES (?, ?, ?, 'TN', 'Coimbatore', 'Coimbatore', ?, 'Teak Door Fitting', 'Hang 3 teak doors', ?, ?, 1)",
        reqId,
        custId,
        tradeId,
        status,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end));
    sql.update(
        "UPDATE labour_requirements SET location_source='CITY_CENTRE', location_city_id=?, location_state_id=?, site_location=ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id=?",
        cityRow.get("id"),
        cityRow.get("state_id"),
        cityRow.get("longitude"),
        cityRow.get("latitude"),
        reqId);
    return reqId;
  }

  private UUID createCompletedBooking(UUID custId, UUID wkId, Instant start, int days) {
    UUID reqId = insertCityRequirement(custId, start, start.plus(days, ChronoUnit.DAYS), "OPEN");
    UUID qId =
        quotations.submitQuote(
            wkId,
            reqId,
            new SubmitQuoteRequest(
                new BigDecimal("1200.00"), "PER_DAY", start, days, "Standard rate"));
    UUID bId = quotations.acceptQuote(custId, qId);
    sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", bId);
    lifecycle.confirm(bId, custId, "COMPLETE");
    lifecycle.confirm(bId, wkId, "COMPLETE");
    return bId;
  }

  private UUID createHistoricalCompletedBooking(UUID custId, UUID wkId, Instant start, int days) {
    Instant end = start.plus(days, ChronoUnit.DAYS);
    UUID reqId = insertCityRequirement(custId, start, end, "CLOSED");
    UUID qId =
        sql.queryForObject(
            "INSERT INTO quotations(requirement_id, worker_id, amount, pricing_basis, starts_at, duration_days, worker_note, status) "
                + "VALUES (?, ?, 1200.00, 'PER_DAY', ?, ?, 'Historical work', 'ACCEPTED') RETURNING id",
            UUID.class,
            reqId,
            wkId,
            java.sql.Timestamp.from(start),
            days);
    UUID bId =
        sql.queryForObject(
            "INSERT INTO bookings(quotation_id, amount, currency, pricing_basis, starts_at, ends_at) "
                + "VALUES (?, 1200.00, 'INR', 'PER_DAY', ?, ?) RETURNING id",
            UUID.class,
            qId,
            java.sql.Timestamp.from(start),
            java.sql.Timestamp.from(end));
    sql.update(
        "INSERT INTO booking_workers(booking_id, worker_id, starts_at, ends_at, reserved) "
            + "SELECT id, ?, starts_at, ends_at, false FROM bookings WHERE id = ?",
        wkId,
        bId);
    sql.update("UPDATE bookings SET status = 'CONFIRMED' WHERE id = ?", bId);
    sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", bId);
    sql.update("UPDATE bookings SET status = 'COMPLETED' WHERE id = ?", bId);
    return bId;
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
  void myCrewOneTapRehireValidationClosedAccountOverlapAndNudgeDeduplication() throws Exception {
    Instant s1 = Instant.now().plus(2, ChronoUnit.DAYS);
    createCompletedBooking(customerId, workerId, s1, 2);
    createCompletedBooking(optedOutCustId, workerId, s1.plus(5, ChronoUnit.DAYS), 1);

    // 1. My Crew & worker masked Regular Customers check
    var crewList = crew.getMyCrew(customerId);
    assertEquals(1, crewList.size());
    assertEquals(workerId, crewList.getFirst().workerId());
    assertEquals(new BigDecimal("1200.00"), crewList.getFirst().lastAgreedAmountInr());
    assertTrue(crewList.getFirst().repeatDiscountEligible());

    String regularJson =
        mvc.perform(
                get("/api/v1/workers/me/regular-customers")
                    .header("Authorization", bearer(workerId)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertTrue(regularJson.contains("Lakshmi H."));
    assertFalse(regularJson.contains("+919666666601"));

    // 2. Direct 1-tap rehire succeeds cleanly & sends WORK_AVAILABLE invite notification
    Instant rehireStart = Instant.now().plus(12, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    var rehire =
        crew.rehireWorker(
            customerId,
            new RehireRequest(
                workerId,
                rehireStart,
                rehireStart.plus(2, ChronoUnit.DAYS),
                1,
                null,
                null,
                null,
                null));
    assertTrue(rehire.directInviteSent());
    assertTrue(rehire.repeatDiscountEligible());
    assertEquals(300, rehire.repeatFeeBps());
    assertTrue(
        sql.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = 'WORK_AVAILABLE' AND reference_id = ?",
                Integer.class,
                workerId,
                rehire.requirementId())
            == 1);

    // 3. Calendar busy block prevents rehire with 409
    LocalDate blockedDay =
        Instant.now().plus(20, ChronoUnit.DAYS).atOffset(ZoneOffset.UTC).toLocalDate();
    availability.setDateAvailability(workerId, blockedDay.toString(), false);
    Instant blockedStart =
        blockedDay.atStartOfDay().toInstant(ZoneOffset.UTC).plus(2, ChronoUnit.HOURS);
    AuthFailure calErr =
        assertThrows(
            AuthFailure.class,
            () ->
                crew.rehireWorker(
                    customerId,
                    new RehireRequest(
                        workerId,
                        blockedStart,
                        blockedStart.plus(1, ChronoUnit.DAYS),
                        1,
                        null,
                        null,
                        null,
                        null)));
    assertEquals(409, calErr.status());

    // 4. Overlapping reserved booking rejects rehire cleanly with 409
    Instant overlapStart = Instant.now().plus(25, ChronoUnit.DAYS);
    UUID cityReq = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities WHERE state_id='lgd:33' AND lower(name)='coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, district, status, title, description, starts_at, ends_at, worker_count) "
            + "VALUES (?, ?, ?, 'TN', 'Coimbatore', 'Coimbatore', 'OPEN', 'Other Job', 'Work', ?, ?, 1)",
        cityReq,
        optedOutCustId,
        tradeId,
        java.sql.Timestamp.from(overlapStart),
        java.sql.Timestamp.from(overlapStart.plus(2, ChronoUnit.DAYS)));
    sql.update(
        "UPDATE labour_requirements SET location_source='CITY_CENTRE', location_city_id=?, location_state_id=?, site_location=ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id=?",
        cityRow.get("id"),
        cityRow.get("state_id"),
        cityRow.get("longitude"),
        cityRow.get("latitude"),
        cityReq);
    UUID qOverlap =
        quotations.submitQuote(
            workerId,
            cityReq,
            new SubmitQuoteRequest(
                new BigDecimal("1000.00"), "FIXED_TOTAL", overlapStart, 2, "Busy"));
    quotations.acceptQuote(optedOutCustId, qOverlap);

    AuthFailure overlapErr =
        assertThrows(
            AuthFailure.class,
            () ->
                crew.rehireWorker(
                    customerId,
                    new RehireRequest(
                        workerId,
                        overlapStart.plus(2, ChronoUnit.HOURS),
                        overlapStart.plus(1, ChronoUnit.DAYS),
                        1,
                        null,
                        null,
                        null,
                        null)));
    assertEquals(409, overlapErr.status());

    // 5. Suspended/closed worker account blocked from rehire (409)
    createCompletedBooking(
        customerId, suspendedWorkerId, Instant.now().plus(30, ChronoUnit.DAYS), 1);
    sql.update("UPDATE users SET status = 'SUSPENDED' WHERE id = ?", suspendedWorkerId);
    AuthFailure closedErr =
        assertThrows(
            AuthFailure.class,
            () ->
                crew.rehireWorker(
                    customerId,
                    new RehireRequest(
                        suspendedWorkerId,
                        Instant.now().plus(40, ChronoUnit.DAYS),
                        Instant.now().plus(41, ChronoUnit.DAYS),
                        1,
                        null,
                        null,
                        null,
                        null)));
    assertEquals(409, closedErr.status());

    // 6. 90-day idle nudge sweep respects opt-out and strictly deduplicates per pair+booking
    crew.setNudgeOptOut(optedOutCustId, true);
    UUID idleWorkerId = createUser("+919666666613", "Selvam Carpenter", "WORKER");
    Instant historicalStart = Instant.now().minus(97, ChronoUnit.DAYS);
    createHistoricalCompletedBooking(customerId, idleWorkerId, historicalStart, 2);
    createHistoricalCompletedBooking(
        optedOutCustId, idleWorkerId, historicalStart.minus(5, ChronoUnit.DAYS), 2);
    assertEquals(1, crew.runIdle90DayNudgeSweep());
    // Second sweep sends ZERO duplicates; optedOutCustId never receives one!
    assertEquals(0, crew.runIdle90DayNudgeSweep());
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT COUNT(*) FROM rehire_nudges WHERE customer_id = ?",
            Integer.class,
            optedOutCustId));
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT COUNT(*) FROM rehire_nudges WHERE customer_id = ? AND worker_id = ?",
            Integer.class,
            customerId,
            idleWorkerId));

    // 7. Feature flag OFF immediately returns 404 on My Crew endpoints
    flags.getFeatures().setMyCrewEnabled(false);
    mvc.perform(get("/api/v1/customers/me/crew").header("Authorization", bearer(customerId)))
        .andExpect(status().isNotFound());
  }
}
