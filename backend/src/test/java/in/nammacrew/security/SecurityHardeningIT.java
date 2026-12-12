package in.nammacrew.security;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.OtpProvider;
import in.nammacrew.chat.ChatCallService;
import in.nammacrew.chat.ChatService;
import in.nammacrew.marketplace.MarketplaceDTOs;
import in.nammacrew.marketplace.RequirementService;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(
    properties = "spring.datasource.url=jdbc:tc:postgis:17-3.5:///labourly_security_hardening_it")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityHardeningIT {

  private static final byte[] VALID_JPEG_BYTES =
      new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0x00, 0x10, 0x4A, 0x46};
  private static final byte[] VALID_M4A_BYTES =
      new byte[] {0x00, 0x00, 0x00, 0x20, 'f', 't', 'y', 'p', 'M', '4', 'A', ' '};

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate sql;
  @Autowired ObjectMapper mapper;
  @Autowired ChatService chats;
  @Autowired ChatCallService calls;
  @Autowired RequirementService requirements;
  @MockBean OtpProvider otpProvider;

  UUID customer;
  UUID worker;
  UUID outsider;
  UUID admin;
  UUID tradeId;
  UUID bookingId;
  UUID threadId;
  UUID otherThreadId;

  @BeforeEach
  void seedFixture() {
    sql.execute("TRUNCATE users, labour_categories CASCADE");
    customer = UUID.randomUUID();
    worker = UUID.randomUUID();
    outsider = UUID.randomUUID();
    admin = UUID.randomUUID();
    tradeId = UUID.randomUUID();
    bookingId = UUID.randomUUID();
    UUID otherBookingId = UUID.randomUUID();
    UUID reqId = UUID.randomUUID();
    UUID otherReqId = UUID.randomUUID();
    UUID quoteId = UUID.randomUUID();
    UUID otherQuoteId = UUID.randomUUID();

    sql.update(
        "INSERT INTO labour_categories(id, code, name) VALUES (?, ?, 'Plumber')",
        tradeId,
        "SEC_PLUMB_" + tradeId.toString().substring(0, 6));
    createUser(customer, "+919700000001", "Customer Sec", "CUSTOMER");
    createUser(worker, "+919700000002", "Worker Sec", "WORKER");
    createUser(outsider, "+919700000003", "Outsider Sec", "CUSTOMER");
    createUser(admin, "+919700000004", "Admin Sec", "ADMIN");

    sql.update(
        "INSERT INTO customer_profiles(user_id, customer_type) VALUES (?, 'HOMEOWNER'), (?, 'HOMEOWNER')",
        customer,
        outsider);
    sql.update(
        "INSERT INTO worker_profiles(user_id, primary_trade_id) VALUES (?, ?)", worker, tradeId);

    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, status, title, description, worker_count, site_location, starts_at, ends_at) "
            + "VALUES (?, ?, ?, 'KA', 'Bengaluru', 'OPEN', 'Pipe repair', 'Desc', 1, ST_SetSRID(ST_MakePoint(77.59, 12.97), 4326), now() + interval '1 day', now() + interval '2 days')",
        reqId,
        customer,
        tradeId);
    sql.update(
        "INSERT INTO quotations(id, requirement_id, worker_id, amount, pricing_basis, starts_at, duration_days, status) "
            + "VALUES (?, ?, ?, 1200, 'FIXED_TOTAL', now() + interval '1 day', 1, 'ACCEPTED')",
        quoteId,
        reqId,
        worker);
    sql.update(
        "INSERT INTO bookings(id, quotation_id, starts_at, ends_at, status) VALUES (?, ?, now() + interval '1 day', now() + interval '2 days', 'PENDING')",
        bookingId,
        quoteId);
    sql.update(
        "INSERT INTO booking_workers(booking_id, worker_id) VALUES (?, ?)", bookingId, worker);
    sql.update("UPDATE bookings SET status = 'CONFIRMED' WHERE id = ?", bookingId);
    threadId = chats.getOrCreateThread(bookingId, customer).getId();

    sql.update(
        "INSERT INTO labour_requirements(id, customer_id, category_id, state_code, city, status, title, description, worker_count, site_location, starts_at, ends_at) "
            + "VALUES (?, ?, ?, 'KA', 'Bengaluru', 'OPEN', 'Second job', 'Desc', 1, ST_SetSRID(ST_MakePoint(77.59, 12.97), 4326), now() + interval '3 day', now() + interval '4 days')",
        otherReqId,
        outsider,
        tradeId);
    sql.update(
        "INSERT INTO quotations(id, requirement_id, worker_id, amount, pricing_basis, starts_at, duration_days, status) "
            + "VALUES (?, ?, ?, 1200, 'FIXED_TOTAL', now() + interval '3 day', 1, 'ACCEPTED')",
        otherQuoteId,
        otherReqId,
        worker);
    sql.update(
        "INSERT INTO bookings(id, quotation_id, starts_at, ends_at, status) VALUES (?, ?, now() + interval '3 day', now() + interval '4 days', 'PENDING')",
        otherBookingId,
        otherQuoteId);
    sql.update(
        "INSERT INTO booking_workers(booking_id, worker_id) VALUES (?, ?)", otherBookingId, worker);
    sql.update("UPDATE bookings SET status = 'CONFIRMED' WHERE id = ?", otherBookingId);
    otherThreadId = chats.getOrCreateThread(otherBookingId, outsider).getId();
  }

  private void createUser(UUID id, String phone, String name, String role) {
    sql.update(
        "INSERT INTO users(id, phone, display_name, status, onboarding_state) VALUES (?, ?, ?, 'ACTIVE', 'COMPLETED')",
        id,
        phone,
        name);
    sql.update("INSERT INTO user_roles(user_id, role_code) VALUES (?, ?)", id, role);
  }

  private UUID uploadAsset(
      UUID actor, String role, byte[] content, String mimeType, String entityType, UUID entityId)
      throws Exception {
    MockMultipartFile file = new MockMultipartFile("file", "asset.bin", mimeType, content);
    var req =
        multipart("/api/v1/media/upload")
            .file(file)
            .param("entityType", entityType)
            .with(user(actor.toString()).roles(role));
    if (entityId != null) {
      req.param("entityId", entityId.toString());
    }
    String json =
        mvc.perform(req)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode node = mapper.readTree(json);
    return UUID.fromString(node.get("id").asText());
  }

  @Test
  void responseIncludesHardenedSecurityHeaders() throws Exception {
    mvc.perform(get("/api/v1/app/config"))
        .andExpect(status().isOk())
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().string("X-Frame-Options", "DENY"));
  }

  @Test
  void uploadRejectsSpoofedMagicBytesAndEnforcesPrivateMediaAuthorization() throws Exception {
    // HTML script payload disguised as image/jpeg is rejected
    MockMultipartFile htmlPolyglot =
        new MockMultipartFile(
            "file",
            "fake.jpg",
            "image/jpeg",
            "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8));
    mvc.perform(
            multipart("/api/v1/media/upload")
                .file(htmlPolyglot)
                .param("entityType", "CHAT_IMAGE")
                .with(user(customer.toString()).roles("CUSTOMER")))
        .andExpect(status().isBadRequest());

    // Public avatar stays readable without auth
    UUID avatarId =
        uploadAsset(worker, "WORKER", VALID_JPEG_BYTES, "image/jpeg", "PROFILE_AVATAR", worker);
    mvc.perform(get("/api/v1/media/" + avatarId))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", containsString("max-age")));

    // KYC document: 401 anon, 403 outsider, 200 owner + admin with no-store
    UUID kycId =
        uploadAsset(worker, "WORKER", VALID_JPEG_BYTES, "image/jpeg", "KYC_DOCUMENT", worker);
    mvc.perform(get("/api/v1/media/" + kycId)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/media/" + kycId).with(user(outsider.toString()).roles("CUSTOMER")))
        .andExpect(status().isForbidden());
    mvc.perform(
            get("/api/v1/media/entity/KYC_DOCUMENT/" + worker)
                .with(user(outsider.toString()).roles("CUSTOMER")))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/media/" + kycId).with(user(worker.toString()).roles("WORKER")))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", containsString("no-store")));
    mvc.perform(get("/api/v1/media/" + kycId).with(user(admin.toString()).roles("ADMIN")))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", containsString("no-store")));

    // Chat voice note: participants only, 403 for outsider, scoped against cross-thread reuse
    UUID voiceId =
        uploadAsset(customer, "CUSTOMER", VALID_M4A_BYTES, "audio/mp4", "VOICE_NOTE", threadId);
    mvc.perform(get("/api/v1/media/" + voiceId)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/media/" + voiceId).with(user(outsider.toString()).roles("CUSTOMER")))
        .andExpect(status().isForbidden());
    mvc.perform(
            get("/api/v1/media/entity/VOICE_NOTE/" + threadId)
                .with(user(outsider.toString()).roles("CUSTOMER")))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/media/" + voiceId).with(user(worker.toString()).roles("WORKER")))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", containsString("no-store")));

    // Dispute evidence bound to booking: booking participants only
    UUID evidenceId =
        uploadAsset(
            customer, "CUSTOMER", VALID_JPEG_BYTES, "image/jpeg", "DISPUTE_EVIDENCE", bookingId);
    mvc.perform(get("/api/v1/media/" + evidenceId)).andExpect(status().isUnauthorized());
    mvc.perform(
            get("/api/v1/media/" + evidenceId).with(user(outsider.toString()).roles("CUSTOMER")))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/media/" + evidenceId).with(user(worker.toString()).roles("WORKER")))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", containsString("no-store")));

    // Chat attachments must match entity_type and thread scope
    assertThrows(
        ResponseStatusException.class,
        () ->
            chats.sendMessage(
                threadId, customer, null, null, "VOICE_NOTE", "/api/v1/media/" + avatarId, 5));
    UUID otherVoiceId =
        uploadAsset(worker, "WORKER", VALID_M4A_BYTES, "audio/mp4", "VOICE_NOTE", otherThreadId);
    assertThrows(
        ResponseStatusException.class,
        () ->
            chats.sendMessage(
                threadId, worker, null, null, "VOICE_NOTE", "/api/v1/media/" + otherVoiceId, 5));
  }

  @Test
  void blockedCallCannotBeAnsweredAndSignalCountIsCapped() {
    var ringing =
        calls.startCall(threadId, customer, "VOICE", "v=0\r\no=- 10 2 IN IP4 127.0.0.1\r\n");
    sql.update(
        "INSERT INTO chat_thread_blocks(thread_id, blocker_id) VALUES (?, ?)", threadId, customer);
    assertThrows(
        ResponseStatusException.class,
        () -> calls.answerCall(ringing.id(), worker, "v=0\r\no=- 20 2 IN IP4 127.0.0.1\r\n"));

    sql.update("DELETE FROM chat_thread_blocks WHERE thread_id = ?", threadId);
    sql.update("UPDATE chat_call_sessions SET status = 'CANCELLED' WHERE id = ?", ringing.id());

    var active =
        calls.startCall(threadId, customer, "VOICE", "v=0\r\no=- 30 2 IN IP4 127.0.0.1\r\n");
    calls.answerCall(active.id(), worker, "v=0\r\no=- 40 2 IN IP4 127.0.0.1\r\n");
    sql.update(
        "INSERT INTO chat_call_signals(call_id, sender_id, signal_type, payload) "
            + "SELECT ?, ?, 'ICE_CANDIDATE', '{\"candidate\":\"c\"}' FROM generate_series(1, 200)",
        active.id(),
        customer);
    ResponseStatusException capEx =
        assertThrows(
            ResponseStatusException.class,
            () -> calls.addSignal(active.id(), customer, "ICE_CANDIDATE", "{\"candidate\":\"x\"}"));
    assertEquals(429, capEx.getStatusCode().value());
  }

  @Test
  void phoneCheckIgnoresContactPhoneAndAuthEndpointsAreRateLimited() throws Exception {
    sql.update("UPDATE users SET contact_phone = '+919700009999' WHERE id = ?", worker);

    // Optional contact_phone must not block or leak primary phone check
    mvc.perform(
            post("/api/v1/auth/check-phone")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"+919700009999\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.exists").value(false));

    // Rate limit per normalized phone (8 allowed per 5m, 9th blocked with 429)
    String enumPhone = "{\"phone\":\"+919700008888\"}";
    for (int i = 0; i < 8; i++) {
      mvc.perform(
              post("/api/v1/auth/check-phone")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(enumPhone))
          .andExpect(status().isOk());
    }
    mvc.perform(
            post("/api/v1/auth/check-phone")
                .contentType(MediaType.APPLICATION_JSON)
                .content(enumPhone))
        .andExpect(status().isTooManyRequests());

    // Email login brute-force lock after 6 failed password attempts
    mvc.perform(
            post("/api/v1/auth/register/email")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"phone\":\"+919700007777\",\"email\":\"LockTest@Gmail.com\",\"password\":\"StrongPass123\",\"fullName\":\"Lock Test\"}"))
        .andExpect(status().isOk());

    String badLogin = "{\"email\":\"locktest@gmail.com\",\"password\":\"WrongPass999\"}";
    for (int i = 0; i < 6; i++) {
      mvc.perform(
              post("/api/v1/auth/login/email")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(badLogin))
          .andExpect(status().isUnauthorized());
    }
    mvc.perform(
            post("/api/v1/auth/login/email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"locktest@gmail.com\",\"password\":\"StrongPass123\"}"))
        .andExpect(status().isTooManyRequests());

    // Worker without customer_profiles receives clean 403 rather than DB FK 409
    var form =
        new MarketplaceDTOs.RequirementForm(
            "Kitchen tap leak",
            "Need plumbing work",
            tradeId,
            List.of(),
            1,
            Instant.now().plus(1, ChronoUnit.DAYS),
            Instant.now().plus(2, ChronoUnit.DAYS),
            "Bengaluru",
            "Bengaluru Urban",
            "KA",
            12.9716,
            77.5946,
            "GPS",
            null,
            null);
    AuthFailure err =
        assertThrows(AuthFailure.class, () -> requirements.postRequirement(worker, form));
    assertEquals(403, err.status());
  }
}
