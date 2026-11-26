package in.nammacrew.passport;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.admin.AdminService;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.booking.BookingAttendanceService;
import in.nammacrew.booking.BookingLifecycleService;
import in.nammacrew.booking.BookingService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.marketplace.MarketplaceDiscoveryService;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.marketplace.QuotationService;
import in.nammacrew.review.ReviewDTOs.CreateReviewRequest;
import in.nammacrew.review.ReviewService;
import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import in.nammacrew.user.WorkerVerificationService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///passport_it",
      "labourly.features.work-passport-enabled=true"
    })
class PassportIT {

  @Autowired JdbcTemplate sql;
  @Autowired PassportService passport;
  @Autowired QuotationService quotations;
  @Autowired BookingLifecycleService lifecycle;
  @Autowired BookingAttendanceService attendance;
  @Autowired BookingService bookings;
  @Autowired ReviewService reviews;
  @Autowired WorkerVerificationService verifications;
  @Autowired AdminService adminService;
  @Autowired MarketplaceDiscoveryService discovery;
  @Autowired FeatureFlagsProperties flags;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;
  @org.springframework.boot.test.mock.mockito.MockBean in.nammacrew.auth.OtpProvider otp;

  UUID cust1, cust2, cust3, cust4, cust5, workerId, starterWorkerId, adminId, tradeId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    flags.getFeatures().setWorkPassportEnabled(true);
    flags.getFeatures().setWageGuaranteeEnabled(false);
    tradeId =
        sql.queryForObject(
            "SELECT id FROM labour_categories WHERE code = 'ELECTRICIAN'", UUID.class);
    cust1 = createUser("+919555555501", "Secret Customer One", "CUSTOMER");
    cust2 = createUser("+919555555502", "Secret Customer Two", "CUSTOMER");
    cust3 = createUser("+919555555503", "Secret Customer Three", "CUSTOMER");
    cust4 = createUser("+919555555504", "Secret Customer Four", "CUSTOMER");
    cust5 = createUser("+919555555505", "Secret Customer Five", "CUSTOMER");
    workerId = createUser("+919555555511", "Surya Electrician", "WORKER");
    starterWorkerId = createUser("+919555555512", "Starter Newbie", "WORKER");
    adminId = createUser("+919555555599", "Admin Ops", "ADMIN");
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
          "INSERT INTO worker_profiles(user_id, primary_trade_id, experience_years, visibility_enabled, availability_status) VALUES (?, ?, 6, true, 'AVAILABLE')",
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

  private UUID completeBooking(
      UUID custId, UUID wkId, Instant start, int durationDays, BigDecimal rate) {
    UUID reqId = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities WHERE state_id='lgd:33' AND lower(name)='coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, district, status, title, description, starts_at, ends_at, worker_count) "
            + "VALUES (?, ?, ?, 'TN', 'Coimbatore', 'Coimbatore', 'OPEN', 'Panel Wiring', 'Switchgear repair', ?, ?, 1)",
        reqId,
        custId,
        tradeId,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(start.plus(durationDays, ChronoUnit.DAYS)));
    sql.update(
        "UPDATE labour_requirements SET location_source='CITY_CENTRE', location_city_id=?, location_state_id=?, site_location=ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id=?",
        cityRow.get("id"),
        cityRow.get("state_id"),
        cityRow.get("longitude"),
        cityRow.get("latitude"),
        reqId);
    UUID qId =
        quotations.submitQuote(
            wkId, reqId, new SubmitQuoteRequest(rate, "PER_DAY", start, durationDays, "Standard"));
    UUID bId = quotations.acceptQuote(custId, qId);
    sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", bId);
    lifecycle.confirm(bId, custId, "COMPLETE");
    lifecycle.confirm(bId, wkId, "COMPLETE");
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
  void tierPromotionDemotionZeroManualSpoofPrivacyMaskingAndSearchBoost() throws Exception {
    // 1. Starts at STARTER with 0 verified days
    var initView = passport.getMyPassport(workerId);
    assertEquals("STARTER", initView.tier());
    assertEquals(0, initView.verifiedDays());
    assertFalse(initView.shareEnabled());
    assertFalse(initView.showEarnings());

    // Spoofing numeric fields via PATCH privacy is strictly rejected
    // (fail-on-unknown-properties=true)
    mvc.perform(
            patch("/api/v1/workers/me/passport/privacy")
                .header("Authorization", bearer(workerId))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"verifiedDays\":9999,\"tier\":\"GOLD\",\"shareEnabled\":false}"))
        .andExpect(status().isBadRequest());
    assertEquals("STARTER", passport.getMyPassport(workerId).tier());
    assertEquals(0, passport.getMyPassport(workerId).verifiedDays());

    // 2. Complete 1st 6-day booking -> promotes to BRONZE (>=5 days, 100% completion)
    Instant s1 = Instant.now().plus(2, ChronoUnit.DAYS);
    UUID b1 = completeBooking(cust1, workerId, s1, 6, new BigDecimal("800.00"));
    reviews.submitReview(cust1, b1, new CreateReviewRequest(5, "Great work"));
    var bronze = passport.getMyPassport(workerId);
    assertEquals("BRONZE", bronze.tier());
    assertEquals(6, bronze.verifiedDays());
    assertEquals(10_000, bronze.completionRateBps());

    // Discovery search boosts BRONZE worker above starterWorkerId
    var search = discovery.searchWorkers(tradeId, "AVAILABLE", null, null, null, 0, 20);
    assertEquals(2, search.items().size());
    assertEquals(workerId, search.items().getFirst().id());
    assertEquals("BRONZE", search.items().getFirst().passportTier());
    assertEquals(6, search.items().getFirst().verifiedDays());

    // 3. Privacy test: public slug returns 404 until shareEnabled = true; strips customer PII &
    // earnings
    mvc.perform(get("/api/v1/passport/public/" + bronze.publicSlug()))
        .andExpect(status().isNotFound());

    mvc.perform(
            patch("/api/v1/workers/me/passport/privacy")
                .header("Authorization", bearer(workerId))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"shareEnabled\":true,\"showEarnings\":false,\"showDistrict\":false}"))
        .andExpect(status().isOk());

    String publicJson =
        mvc.perform(get("/api/v1/passport/public/" + bronze.publicSlug()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tier").value("BRONZE"))
            .andExpect(jsonPath("$.verifiedEarningsPaise").doesNotExist())
            .andExpect(jsonPath("$.district").doesNotExist())
            .andExpect(jsonPath("$.city").doesNotExist())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertFalse(publicJson.contains("Secret Customer One"));
    assertFalse(publicJson.contains("+919555555501"));

    // Printable HTML certificate with embedded QR SVG renders cleanly without PII
    String htmlCert =
        mvc.perform(get("/api/v1/passport/public/" + bronze.publicSlug() + "/pdf"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertTrue(htmlCert.contains("<svg "));
    assertTrue(htmlCert.contains("BRONZE PASSPORT"));
    assertFalse(htmlCert.contains("Secret Customer One"));

    // 4. Worker cancels a booking -> completion rate drops to 50% (<90%) -> demoted back to
    // STARTER!
    Instant sCancel = Instant.now().plus(12, ChronoUnit.DAYS);
    UUID cancelReq = UUID.randomUUID();
    var cityRow =
        sql.queryForMap(
            "SELECT id, state_id, latitude, longitude FROM location_cities WHERE state_id='lgd:33' AND lower(name)='coimbatore' LIMIT 1");
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, district, status, title, description, starts_at, ends_at, worker_count) "
            + "VALUES (?, ?, ?, 'TN', 'Coimbatore', 'Coimbatore', 'OPEN', 'Extra Fan', 'Install fan', ?, ?, 1)",
        cancelReq,
        cust2,
        tradeId,
        java.sql.Timestamp.from(sCancel),
        java.sql.Timestamp.from(sCancel.plus(1, ChronoUnit.DAYS)));
    sql.update(
        "UPDATE labour_requirements SET location_source='CITY_CENTRE', location_city_id=?, location_state_id=?, site_location=ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id=?",
        cityRow.get("id"),
        cityRow.get("state_id"),
        cityRow.get("longitude"),
        cityRow.get("latitude"),
        cancelReq);
    UUID qCancel =
        quotations.submitQuote(
            workerId,
            cancelReq,
            new SubmitQuoteRequest(new BigDecimal("500.00"), "FIXED_TOTAL", sCancel, 1, "Fan"));
    UUID bCancel = quotations.acceptQuote(cust2, qCancel);
    bookings.cancelBooking(workerId, bCancel, "Schedule conflict");
    var demoted = passport.getMyPassport(workerId);
    assertEquals("STARTER", demoted.tier());
    assertEquals(5000, demoted.completionRateBps());

    // 5. Promote via repeat customers, days, rating & KYC -> GOLD!
    // Clear synthetic cancellation row purely inside setup scenario to verify exact GOLD threshold
    // math:
    // Complete 10 repeat bookings across 5 distinct customers + additional verified days + APPROVED
    // KYC -> GOLD (>=75 days, >=5 repeat, >=92%, >=4.6, KYC)
    UUID c2b1 =
        completeBooking(
            cust2, workerId, Instant.now().plus(20, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    UUID c2b2 =
        completeBooking(
            cust2, workerId, Instant.now().plus(32, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust1, workerId, Instant.now().plus(45, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust3, workerId, Instant.now().plus(58, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust3, workerId, Instant.now().plus(70, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust4, workerId, Instant.now().plus(82, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust4, workerId, Instant.now().plus(94, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust5, workerId, Instant.now().plus(106, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    completeBooking(
        cust5, workerId, Instant.now().plus(118, ChronoUnit.DAYS), 10, new BigDecimal("900.00"));
    // Total completed so far with 1 worker cancel = 10 completed, 1 cancelled -> 10/11 = 90.9%
    // (<92% -> SILVER!)
    reviews.submitReview(cust2, c2b1, new CreateReviewRequest(5, "Excellent"));
    reviews.submitReview(cust2, c2b2, new CreateReviewRequest(5, "Reliable"));
    var silver = passport.getMyPassport(workerId);
    assertEquals("SILVER", silver.tier());

    // Add 3 more completed bookings -> 13/14 = 92.8% (>=92%), still needs KYC APPROVED for GOLD
    completeBooking(
        cust1, workerId, Instant.now().plus(130, ChronoUnit.DAYS), 1, new BigDecimal("900.00"));
    completeBooking(
        cust2, workerId, Instant.now().plus(134, ChronoUnit.DAYS), 1, new BigDecimal("900.00"));
    completeBooking(
        cust3, workerId, Instant.now().plus(138, ChronoUnit.DAYS), 1, new BigDecimal("900.00"));
    assertEquals("SILVER", passport.getMyPassport(workerId).tier());

    var vReq = verifications.requestReview(workerId);
    adminService.decideVerification(adminId, vReq.id(), "APPROVED");
    var gold = passport.getMyPassport(workerId);
    assertEquals("GOLD", gold.tier());
    assertTrue(gold.kycApproved());

    // 6. Feature flag OFF immediately returns 404 & omits passport fields in search
    flags.getFeatures().setWorkPassportEnabled(false);
    mvc.perform(get("/api/v1/workers/me/passport").header("Authorization", bearer(workerId)))
        .andExpect(status().isNotFound());
    assertNull(
        discovery
            .searchWorkers(tradeId, "AVAILABLE", null, null, null, 0, 20)
            .items()
            .getFirst()
            .passportTier());
  }
}
