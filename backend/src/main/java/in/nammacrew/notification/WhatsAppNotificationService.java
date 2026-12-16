package in.nammacrew.notification;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.notification.WhatsAppNotificationProvider.TemplateCode;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Manages user WhatsApp opt-in consent and safe, fail-closed alert dispatch.
 *
 * <p>Never throws out to primary booking/payment callers: if opted out or credentials are missing,
 * logs a sanitized {@code SKIPPED} audit record and lets Push / In-App notifications serve as
 * fallback. Never logs phone numbers, OTPs, or message content.
 *
 * <p>TODO(LEGAL): Verify DPDP retention period and TRAI explicit consent timestamp retention
 * policies before general Tamil Nadu launch.
 */
@Service
public class WhatsAppNotificationService {

  private static final Logger log = LoggerFactory.getLogger(WhatsAppNotificationService.class);
  private static final Set<String> ALLOWED_LANGUAGES = Set.of("ta", "en", "kn", "hi");

  public record CommunicationPreferencesView(
      boolean whatsappOptIn,
      String preferredLanguage,
      boolean providerConfigured,
      Instant optInUpdatedAt) {}

  private final JdbcTemplate sql;
  private final FeatureFlagsProperties flags;
  private final WhatsAppNotificationProvider provider;

  public WhatsAppNotificationService(
      JdbcTemplate sql, FeatureFlagsProperties flags, WhatsAppNotificationProvider provider) {
    this.sql = sql;
    this.flags = flags;
    this.provider = provider;
  }

  public boolean isEnabled() {
    return flags.getFeatures().isWhatsappNotificationsEnabled();
  }

  private void requireEnabled() {
    if (!isEnabled()) {
      throw new AuthFailure(404, "WhatsApp notifications feature is not enabled yet.");
    }
  }

  @Transactional(readOnly = true)
  public CommunicationPreferencesView getPreferences(UUID userId) {
    requireEnabled();
    List<Map<String, Object>> rows =
        sql.queryForList(
            "SELECT whatsapp_opt_in, preferred_language, opt_in_updated_at FROM user_communication_preferences WHERE user_id = ?",
            userId);
    if (rows.isEmpty()) {
      return new CommunicationPreferencesView(false, "ta", provider.isConfigured(), null);
    }
    var r = rows.getFirst();
    Timestamp ts = (Timestamp) r.get("opt_in_updated_at");
    return new CommunicationPreferencesView(
        Boolean.TRUE.equals(r.get("whatsapp_opt_in")),
        String.valueOf(r.get("preferred_language")),
        provider.isConfigured(),
        ts == null ? null : ts.toInstant());
  }

  @Transactional
  public CommunicationPreferencesView updatePreferences(
      UUID userId, boolean whatsappOptIn, String preferredLanguage) {
    requireEnabled();
    String lang =
        preferredLanguage == null || preferredLanguage.isBlank()
            ? "ta"
            : preferredLanguage.trim().toLowerCase();
    if (!ALLOWED_LANGUAGES.contains(lang)) {
      throw new IllegalArgumentException("Supported languages are ta, en, kn, hi.");
    }
    sql.update(
        "INSERT INTO user_communication_preferences(user_id, whatsapp_opt_in, preferred_language, opt_in_updated_at) "
            + "VALUES (?, ?, ?, now()) "
            + "ON CONFLICT (user_id) DO UPDATE SET whatsapp_opt_in = EXCLUDED.whatsapp_opt_in, "
            + "preferred_language = EXCLUDED.preferred_language, opt_in_updated_at = now()",
        userId,
        whatsappOptIn,
        lang);
    return getPreferences(userId);
  }

  /** Maps domain notification types to approved WhatsApp templates and dispatches fail-closed. */
  public void dispatchForNotificationType(
      UUID userId, String notificationType, UUID referenceId, String title) {
    if (!isEnabled() || userId == null || notificationType == null) {
      return;
    }
    TemplateCode code = mapType(notificationType);
    if (code == null) {
      return;
    }
    dispatchIfOptedIn(userId, code, referenceId, title == null ? "Labourly update" : title);
  }

  public void dispatchIfOptedIn(
      UUID userId, TemplateCode templateCode, UUID referenceId, String... params) {
    if (!isEnabled()) {
      return;
    }
    List<Map<String, Object>> prefs =
        sql.queryForList(
            "SELECT ucp.whatsapp_opt_in, ucp.preferred_language, u.contact_phone AS phone "
                + "FROM user_communication_preferences ucp "
                + "JOIN users u ON u.id = ucp.user_id "
                + "WHERE ucp.user_id = ?",
            userId);
    if (prefs.isEmpty() || !Boolean.TRUE.equals(prefs.getFirst().get("whatsapp_opt_in"))) {
      recordLog(userId, templateCode, referenceId, "SKIPPED", null, "User not opted in");
      return;
    }
    String phone = (String) prefs.getFirst().get("phone");
    String lang = String.valueOf(prefs.getFirst().get("preferred_language"));
    if (phone == null || phone.isBlank()) {
      recordLog(userId, templateCode, referenceId, "SKIPPED", null, "No phone linked to account");
      return;
    }
    if (!provider.isConfigured()) {
      recordLog(
          userId,
          templateCode,
          referenceId,
          "SKIPPED",
          null,
          "Fail-closed: credentials absent; push/SMS fallback used");
      return;
    }
    try {
      String msgId = provider.sendTemplate(phone, templateCode, lang, params);
      recordLog(userId, templateCode, referenceId, "SENT", msgId, null);
    } catch (Exception ex) {
      log.warn(
          "WhatsApp dispatch failed for user {} template {}; fallback to push ({})",
          userId,
          templateCode,
          ex.getClass().getSimpleName());
      // Provider error bodies may contain recipient details, access tokens, or message content.
      String detail = "Provider dispatch failed (" + ex.getClass().getSimpleName() + ")";
      recordLog(userId, templateCode, referenceId, "FAILED", null, detail);
    }
  }

  private void recordLog(
      UUID userId,
      TemplateCode code,
      UUID referenceId,
      String status,
      String providerMsgId,
      String errorDetail) {
    try {
      sql.update(
          "INSERT INTO whatsapp_delivery_logs(user_id, template_code, reference_id, status, provider_msg_id, error_detail) "
              + "VALUES (?, ?, ?, ?, ?, ?)",
          userId,
          code.name(),
          referenceId,
          status,
          providerMsgId,
          errorDetail);
    } catch (Exception ignored) {
    }
  }

  private static TemplateCode mapType(String type) {
    return switch (type.trim().toUpperCase()) {
      case "QUOTE_RECEIVED" -> TemplateCode.QUOTE_RECEIVED;
      case "BOOKING_CONFIRMED", "BOOKING_UPDATE" -> TemplateCode.BOOKING_CONFIRMED;
      case "ATTENDANCE_REMINDER" -> TemplateCode.ATTENDANCE_REMINDER;
      case "WAGE_RELEASED" -> TemplateCode.WAGE_RELEASED;
      case "DISPUTE_OPENED", "DISPUTE_ALERT", "DISPUTE_RESOLVED" -> TemplateCode.DISPUTE_ALERT;
      case "CREW_TEAM_INVITE" -> TemplateCode.CREW_INVITE;
      default -> null;
    };
  }
}
