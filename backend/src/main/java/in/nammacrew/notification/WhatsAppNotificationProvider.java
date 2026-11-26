package in.nammacrew.notification;

/**
 * Phase 6 — WhatsApp Business API notification provider abstraction.
 *
 * <p>Implementations MUST fail closed (throw or report {@code isConfigured() == false}) when live
 * credentials are absent. Callers fall back automatically to Push / in-app notifications and log
 * delivery status without storing PII (phones, OTPs, or message bodies).
 *
 * <p>TODO(LEGAL): Complete Meta Business verification, TRAI DLT template approval, and explicit
 * user consent auditing under DPDP Act before enabling live dispatch in production.
 */
public interface WhatsAppNotificationProvider {

  enum TemplateCode {
    QUOTE_RECEIVED,
    BOOKING_CONFIRMED,
    ATTENDANCE_REMINDER,
    WAGE_RELEASED,
    DISPUTE_ALERT,
    CREW_INVITE
  }

  /**
   * Dispatches a templated WhatsApp Business message to {@code e164Phone}.
   *
   * @return provider message ID for tracking in {@code whatsapp_delivery_logs}
   */
  String sendTemplate(
      String e164Phone, TemplateCode templateCode, String languageCode, String... params);

  /** Returns {@code true} only when required gateway credentials are configured. */
  boolean isConfigured();
}
