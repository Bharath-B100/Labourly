package in.nammacrew.voice;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.JwtTokenProvider;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.notification.WhatsAppNotificationProvider;
import in.nammacrew.notification.WhatsAppNotificationProvider.TemplateCode;
import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:tc:postgis:17-3.5:///phase6_voice_wa_it",
      "labourly.features.voice-ux-enabled=false",
      "labourly.features.whatsapp-notifications-enabled=false"
    })
class VoiceAndWhatsAppIT {

  @Autowired JdbcTemplate sql;
  @Autowired FeatureFlagsProperties flags;
  @Autowired NotificationService notifications;
  @Autowired UserRepository users;
  @Autowired JwtTokenProvider jwt;
  @Autowired MockMvc mvc;
  @MockitoSpyBean SpeechToTextProvider stt;
  @MockitoSpyBean WhatsAppNotificationProvider whatsAppProvider;
  @MockitoBean in.nammacrew.auth.OtpProvider otp;

  UUID userId;

  @BeforeEach
  void setup() {
    sql.execute("TRUNCATE users CASCADE");
    reset(stt, whatsAppProvider);
    flags.getFeatures().setVoiceUxEnabled(false);
    flags.getFeatures().setWhatsappNotificationsEnabled(false);

    userId = UUID.randomUUID();
    sql.update(
        "INSERT INTO users(id, contact_phone, display_name, status, onboarding_state) VALUES (?, '+919700000001', 'Murugan', 'ACTIVE', 'COMPLETED')",
        userId);
    sql.update("INSERT INTO user_roles(user_id, role_code) VALUES (?, 'CUSTOMER')", userId);
  }

  private String bearer(UUID uid) {
    User u = users.findById(uid).orElseThrow();
    UUID sid = UUID.randomUUID();
    sql.update(
        "INSERT INTO auth_sessions(id, user_id, expires_at, revoked) VALUES (?, ?, now() + interval '1 hour', false)",
        sid,
        uid);
    return "Bearer " + jwt.generateAccessToken(u, sid);
  }

  @Test
  void voiceAndWhatsappFailClosedWhenFlagsOffOrCredentialsMissingAndPersistOptIn()
      throws Exception {
    MockMultipartFile clip =
        new MockMultipartFile("audio", "query.webm", "audio/webm", "fake-audio-bytes".getBytes());

    // 1. Unauthenticated rejected 401
    mvc.perform(multipart("/api/v1/voice/parse-search").file(clip))
        .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/notifications/whatsapp-preferences"))
        .andExpect(status().isUnauthorized());

    // 2. Flags default OFF -> 404 on Phase 6 routes
    String tok = bearer(userId);
    mvc.perform(multipart("/api/v1/voice/parse-search").file(clip).header("Authorization", tok))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/notifications/whatsapp-preferences").header("Authorization", tok))
        .andExpect(status().isNotFound());

    // 3. Turn flags ON, WITHOUT credentials -> STT parse fails closed 503
    flags.getFeatures().setVoiceUxEnabled(true);
    flags.getFeatures().setWhatsappNotificationsEnabled(true);
    assertFalse(stt.isConfigured());
    assertFalse(whatsAppProvider.isConfigured());

    mvc.perform(multipart("/api/v1/voice/parse-search").file(clip).header("Authorization", tok))
        .andExpect(status().isServiceUnavailable());
    mvc.perform(get("/api/v1/voice/quick-phrases").header("Authorization", tok))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].tradeCode").value("ELECTRICIAN"));

    // 4. WhatsApp opt-in persists & falls back safely to in-app/push when credentials absent
    mvc.perform(
            put("/api/v1/notifications/whatsapp-optin")
                .header("Authorization", tok)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"optIn\":true,\"preferredLanguage\":\"ta\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.whatsappOptIn").value(true))
        .andExpect(jsonPath("$.preferredLanguage").value("ta"))
        .andExpect(jsonPath("$.providerConfigured").value(false));

    UUID refId = UUID.randomUUID();
    notifications.sendNotification(
        userId, "Wage Released", "Wages released safely", "WAGE_RELEASED", refId);

    // Primary notification persisted AND WhatsApp audit log recorded SKIPPED fail-closed fallback
    assertEquals(
        1,
        sql.queryForObject(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND reference_id = ?",
            Integer.class,
            userId,
            refId));
    assertEquals(
        "SKIPPED",
        sql.queryForObject(
            "SELECT status FROM whatsapp_delivery_logs WHERE user_id = ? AND reference_id = ?",
            String.class,
            userId,
            refId));

    // 5. Configured STT mock returns structured tradeCode + Coimbatore city + DB tradeId
    doReturn(true).when(stt).isConfigured();
    doReturn(new SpeechToTextProvider.VoiceSearchIntent("ELECTRICIAN", "Coimbatore"))
        .when(stt)
        .parseSearchIntent(any(), any());
    mvc.perform(multipart("/api/v1/voice/parse-search").file(clip).header("Authorization", tok))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.tradeCode").value("ELECTRICIAN"))
        .andExpect(jsonPath("$.cityHint").value("Coimbatore"))
        .andExpect(jsonPath("$.tradeId").isNotEmpty());

    // 6. Configured WhatsApp provider records SENT + providerMsgId
    doReturn(true).when(whatsAppProvider).isConfigured();
    doReturn("wamid.hb_test_123")
        .when(whatsAppProvider)
        .sendTemplate(anyString(), eq(TemplateCode.BOOKING_CONFIRMED), eq("ta"), any());
    UUID ref2 = UUID.randomUUID();
    notifications.sendNotification(
        userId, "Booking Confirmed", "Electrician confirmed", "BOOKING_CONFIRMED", ref2);
    assertEquals(
        "SENT",
        sql.queryForObject(
            "SELECT status FROM whatsapp_delivery_logs WHERE user_id = ? AND reference_id = ?",
            String.class,
            userId,
            ref2));
  }
}
