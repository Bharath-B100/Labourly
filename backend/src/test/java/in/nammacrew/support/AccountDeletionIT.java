package in.nammacrew.support;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.AuthService;
import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
    properties = "spring.datasource.url=jdbc:tc:postgis:17-3.5:///labourly_account_deletion_test")
@ActiveProfiles("test")
@AutoConfigureMockMvc
class AccountDeletionIT {
  @Autowired JdbcTemplate sql;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired AuthService auth;
  @Autowired SupportService support;
  @Autowired MockMvc mvc;
  @MockitoBean in.nammacrew.auth.OtpProvider otp;

  UUID userId;
  UUID otherId;
  UUID tradeId;
  UUID skillId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users, otp_challenges CASCADE");
    userId = UUID.randomUUID();
    otherId = UUID.randomUUID();
    sql.update(
        "INSERT INTO users(id, contact_phone, email, display_name, status, onboarding_state) "
            + "VALUES (?, '+919800001001', 'delete.me@example.invalid', 'Test Worker', 'ACTIVE', 'COMPLETED'), "
            + "(?, '+919800001002', 'other@example.invalid', 'Other Customer', 'ACTIVE', 'COMPLETED')",
        userId,
        otherId);
    sql.update(
        "INSERT INTO user_roles(user_id, role_code) VALUES (?, 'WORKER'), (?, 'CUSTOMER'), (?, 'CUSTOMER')",
        userId,
        userId,
        otherId);
    sql.update(
        "INSERT INTO customer_profiles(user_id, customer_type, company_name, location) VALUES "
            + "(?, 'HOMEOWNER', 'Private Co', '{\"city\":\"Coimbatore\"}'::jsonb), "
            + "(?, 'HOMEOWNER', 'Other Co', '{\"city\":\"Coimbatore\"}'::jsonb)",
        userId,
        otherId);
    tradeId =
        sql.queryForObject("SELECT id FROM labour_categories WHERE code='CARPENTER'", UUID.class);
    skillId =
        sql.queryForObject(
            "SELECT id FROM trade_skills WHERE code='CARPENTRY_FURNITURE'", UUID.class);
    sql.update(
        "INSERT INTO worker_profiles(user_id, bio, experience_years, worker_type, profile_photo_url, primary_trade_id, availability_status, team_name, team_size, visibility_enabled) "
            + "VALUES (?, 'Private bio', 5, 'TEAM', 'https://example.invalid/avatar.jpg', ?, 'AVAILABLE', 'Secret Team', 3, true)",
        userId,
        tradeId);
    sql.update("INSERT INTO worker_skills(worker_id, category_id) VALUES (?, ?)", userId, tradeId);
    sql.update(
        "INSERT INTO worker_subskills(worker_id, skill_id, trade_id) VALUES (?, ?, ?)",
        userId,
        skillId,
        tradeId);
    sql.update(
        "INSERT INTO worker_service_locations(worker_id, state_code, district, city, postal_code) "
            + "VALUES (?, 'TN', 'Coimbatore', 'Coimbatore', '641001')",
        userId);
  }

  private String issueBearer(UUID uid, boolean recent) {
    User u = users.findById(uid).orElseThrow();
    UUID sid = UUID.randomUUID();
    String offset = recent ? "0 minutes" : "10 minutes";
    sql.update(
        "INSERT INTO auth_sessions(id, user_id, created_at, expires_at, revoked) "
            + "VALUES (?, ?, now() - CAST(? AS interval), now() + interval '1 hour', false)",
        sid,
        uid,
        offset);
    return jwt.generateAccessToken(u, sid);
  }

  private UUID createBooking(UUID customer, UUID worker, String targetStatus) {
    UUID reqId = UUID.randomUUID();
    UUID brId = UUID.randomUUID();
    UUID bookingId = UUID.randomUUID();
    Instant start = Instant.now().plus(2, ChronoUnit.DAYS);
    Instant end = start.plus(1, ChronoUnit.DAYS);
    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, title, description, worker_count, starts_at, ends_at, city, state_code, status) "
            + "VALUES (?, ?, ?, 'Deletion Check Job', 'Synthetic deletion check job', 1, ?, ?, 'Coimbatore', 'TN', 'OPEN')",
        reqId,
        customer,
        tradeId,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end));
    sql.update(
        "INSERT INTO booking_requests(id, requirement_id, worker_id, status) VALUES (?, ?, ?, 'ACCEPTED')",
        brId,
        reqId,
        worker);
    sql.update(
        "INSERT INTO bookings(id, request_id, starts_at, ends_at, status) VALUES (?, ?, ?, ?, 'PENDING')",
        bookingId,
        brId,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end));
    sql.update(
        "INSERT INTO booking_workers(booking_id, worker_id, starts_at, ends_at, reserved) VALUES (?, ?, ?, ?, false)",
        bookingId,
        worker,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end));
    if ("CONFIRMED".equals(targetStatus)
        || "IN_PROGRESS".equals(targetStatus)
        || "COMPLETED".equals(targetStatus)) {
      sql.update("UPDATE bookings SET status = 'CONFIRMED' WHERE id = ?", bookingId);
    }
    if ("IN_PROGRESS".equals(targetStatus) || "COMPLETED".equals(targetStatus)) {
      sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", bookingId);
    }
    if ("COMPLETED".equals(targetStatus)) {
      sql.update("UPDATE bookings SET status = 'COMPLETED' WHERE id = ?", bookingId);
    }
    return bookingId;
  }

  @Test
  void rejectsMissingOrWrongConfirmationAndStaleSession() throws Exception {
    String recent = issueBearer(userId, true);
    mvc.perform(
            post("/api/v1/account/delete")
                .header("Authorization", "Bearer " + recent)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"delete\"}"))
        .andExpect(status().isBadRequest());

    String stale = issueBearer(userId, false);
    mvc.perform(
            post("/api/v1/account/delete")
                .header("Authorization", "Bearer " + stale)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"DELETE MY ACCOUNT\"}"))
        .andExpect(status().isUnauthorized());

    assertEquals("ACTIVE", users.findById(userId).orElseThrow().getStatus());
  }

  @Test
  void blocksDeletionWhileActiveBookingOrOpenDisputeExists() throws Exception {
    String token = issueBearer(userId, true);
    UUID bookingId = createBooking(otherId, userId, "CONFIRMED");
    mvc.perform(
            post("/api/v1/account/delete")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"DELETE MY ACCOUNT\"}"))
        .andExpect(status().isConflict());
    assertEquals("ACTIVE", users.findById(userId).orElseThrow().getStatus());

    sql.update("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", bookingId);
    sql.update("UPDATE bookings SET status = 'COMPLETED' WHERE id = ?", bookingId);
    sql.update(
        "INSERT INTO booking_disputes(booking_id, opened_by, respondent_id, reason_code, description, status, sla_respond_by, sla_resolve_by) "
            + "VALUES (?, ?, ?, 'QUALITY_ISSUE', 'Synthetic dispute blocking erasure', 'OPEN', now() + interval '1 day', now() + interval '2 days')",
        bookingId,
        otherId,
        userId);
    mvc.perform(
            post("/api/v1/account/delete")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"DELETE MY ACCOUNT\"}"))
        .andExpect(status().isConflict());
    assertEquals("ACTIVE", users.findById(userId).orElseThrow().getStatus());
  }

  @Test
  void eligibleDeletionAnonymizesUserRevokesSessionsAndKeepsHistoryIntact() throws Exception {
    String token = issueBearer(userId, true);
    UUID completedBooking = createBooking(otherId, userId, "COMPLETED");

    sql.update(
        "INSERT INTO external_identities(provider, subject, user_id) VALUES ('GOOGLE', 'sub-erase-1', ?)",
        userId);
    sql.update(
        "INSERT INTO user_push_tokens(user_id, token, platform) VALUES (?, 'ExponentPushToken[test-erase-123]', 'ANDROID')",
        userId);
    sql.update(
        "INSERT INTO user_communication_preferences(user_id, whatsapp_opt_in, preferred_language) VALUES (?, true, 'ta')",
        userId);
    sql.update(
        "INSERT INTO onboarding_drafts(user_id, role, step, data) VALUES (?, 'WORKER', 1, '{\"fullName\":\"Private\"}'::jsonb)",
        userId);
    sql.update(
        "INSERT INTO notifications(user_id, title, message, type) VALUES (?, 'Hi', 'Private', 'GENERAL')",
        userId);
    sql.update("INSERT INTO saved_workers(customer_id, worker_id) VALUES (?, ?)", otherId, userId);

    UUID avatarId = UUID.randomUUID();
    UUID evidenceMediaId = UUID.randomUUID();
    sql.update(
        "INSERT INTO media_assets(id, owner_id, entity_type, content_type, file_size, storage_path) "
            + "VALUES (?, ?, 'PROFILE_AVATAR', 'image/jpeg', 128, ?), (?, ?, 'DISPUTE_EVIDENCE', 'image/jpeg', 128, ?)",
        avatarId,
        userId,
        "s3:" + avatarId + ".jpg",
        evidenceMediaId,
        userId,
        "s3:" + evidenceMediaId + ".jpg");

    var openReq = support.create(userId, "ACCOUNT_DELETION", "My private deletion note");

    mvc.perform(
            post("/api/v1/account/delete")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"delete my account\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("DELETED"))
        .andExpect(jsonPath("$.removedMediaCount").value(1));

    var erased = users.findById(userId).orElseThrow();
    assertEquals("DEACTIVATED", erased.getStatus());
    assertEquals("Deleted User", erased.getDisplayName());
    assertNull(erased.getEmail());
    assertNull(erased.getPhone());
    assertNull(erased.getContactPhone());
    assertNull(erased.getPasswordHash());
    assertNull(auth.authenticate(token));

    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM auth_sessions WHERE user_id=? AND NOT revoked",
            Integer.class,
            userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM external_identities WHERE user_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM user_push_tokens WHERE user_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM user_communication_preferences WHERE user_id=?",
            Integer.class,
            userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM onboarding_drafts WHERE user_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM notifications WHERE user_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM saved_workers WHERE worker_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM worker_subskills WHERE worker_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM worker_skills WHERE worker_id=?", Integer.class, userId));
    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM worker_service_locations WHERE worker_id=?",
            Integer.class,
            userId));

    var workerRow =
        sql.queryForMap(
            "SELECT bio, profile_photo_url, visibility_enabled, availability_status, worker_type, team_name, team_size FROM worker_profiles WHERE user_id=?",
            userId);
    assertNull(workerRow.get("bio"));
    assertNull(workerRow.get("profile_photo_url"));
    assertEquals(false, workerRow.get("visibility_enabled"));
    assertEquals("UNAVAILABLE", workerRow.get("availability_status"));
    assertEquals("INDIVIDUAL", workerRow.get("worker_type"));
    assertNull(workerRow.get("team_name"));
    assertNull(workerRow.get("team_size"));

    assertEquals(
        0,
        sql.queryForObject(
            "SELECT count(*) FROM media_assets WHERE id=?", Integer.class, avatarId));
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT count(*) FROM media_assets WHERE id=?", Integer.class, evidenceMediaId));

    var reqRow =
        sql.queryForMap(
            "SELECT status, details, reviewed_by FROM support_requests WHERE id=?", openReq.id());
    assertEquals("RESOLVED", reqRow.get("status"));
    assertEquals("[Removed after self-service account deletion]", reqRow.get("details"));
    assertEquals(userId, reqRow.get("reviewed_by"));

    assertEquals(
        1,
        sql.queryForObject(
            "SELECT count(*) FROM bookings WHERE id=?", Integer.class, completedBooking));
  }
}
