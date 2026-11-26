package in.nammacrew.voice;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.notification.WhatsAppNotificationService;
import in.nammacrew.notification.WhatsAppNotificationService.CommunicationPreferencesView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.io.InputStream;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * Phase 6 endpoints — Voice search intent parsing & WhatsApp Business opt-in preferences.
 *
 * <p>Feature-gated behind {@code FEATURE_VOICE_UX} and {@code FEATURE_WHATSAPP} (both default
 * {@code false}). Returns 404 when flag is OFF and fails closed (503) if cloud STT credentials are
 * absent when voice parsing is invoked.
 */
@RestController
@RequestMapping("/api/v1")
@PreAuthorize("isAuthenticated()")
@Tag(name = "Phase 6 Voice & WhatsApp")
public class VoiceAndWhatsAppController {

  private static final Set<String> ALLOWED_TRADES =
      Set.of("ELECTRICIAN", "CARPENTER", "PLUMBER", "PAINTER", "MASON");

  public record VoiceSearchResponse(
      String tradeCode, String cityHint, String tradeId, String tradeName) {}

  public record VoicePhraseSuggestion(
      String key, String tamilPhrase, String englishPhrase, String tradeCode, String cityHint) {}

  public record OptInRequest(boolean optIn, String preferredLanguage) {}

  private final FeatureFlagsProperties flags;
  private final SpeechToTextProvider stt;
  private final WhatsAppNotificationService whatsApp;
  private final JdbcTemplate sql;

  public VoiceAndWhatsAppController(
      FeatureFlagsProperties flags,
      SpeechToTextProvider stt,
      WhatsAppNotificationService whatsApp,
      JdbcTemplate sql) {
    this.flags = flags;
    this.stt = stt;
    this.whatsApp = whatsApp;
    this.sql = sql;
  }

  @PostMapping(value = "/voice/parse-search", consumes = "multipart/form-data")
  @Operation(summary = "Parse short Tamil/English voice clip into structured trade & city filter")
  public VoiceSearchResponse parseVoiceSearch(
      @RequestParam("audio") MultipartFile audio,
      @RequestParam(value = "lang", defaultValue = "ta-IN") String lang) {
    if (!flags.getFeatures().isVoiceUxEnabled()) {
      throw new AuthFailure(404, "Voice UX is not enabled yet.");
    }
    if (!stt.isConfigured()) {
      throw new AuthFailure(503, "Speech-to-text provider credentials are not configured.");
    }
    if (audio == null || audio.isEmpty() || audio.getSize() > 1_048_576L) {
      throw new IllegalArgumentException("Audio clip must be non-empty and under 1 MB.");
    }
    try (InputStream stream = audio.getInputStream()) {
      SpeechToTextProvider.VoiceSearchIntent intent = stt.parseSearchIntent(stream, lang);
      return enrichIntent(intent);
    } catch (AuthFailure e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "Voice parse failed; please try text or quick trade chips.");
    }
  }

  @GetMapping("/voice/quick-phrases")
  @Operation(summary = "Return colloquial Tamil quick voice search chips for Coimbatore launch")
  public List<VoicePhraseSuggestion> quickPhrases() {
    if (!flags.getFeatures().isVoiceUxEnabled()) {
      throw new AuthFailure(404, "Voice UX is not enabled yet.");
    }
    return List.of(
        new VoicePhraseSuggestion(
            "coimbatore_electrician",
            "கோயம்புத்தூர் எலெக்ட்ரீஷியன் வேண்டும்",
            "Electrician in Coimbatore",
            "ELECTRICIAN",
            "Coimbatore"),
        new VoicePhraseSuggestion(
            "coimbatore_carpenter",
            "கோவை தச்சர் வேலை வேண்டும்",
            "Carpenter in Coimbatore",
            "CARPENTER",
            "Coimbatore"));
  }

  @GetMapping("/notifications/whatsapp-preferences")
  @Operation(summary = "Fetch current user's WhatsApp Business opt-in & preferred language")
  public CommunicationPreferencesView getWhatsAppPreferences(Authentication auth) {
    return whatsApp.getPreferences(UUID.fromString(auth.getName()));
  }

  @PutMapping("/notifications/whatsapp-optin")
  @Operation(summary = "Save explicit WhatsApp Business opt-in consent & preferred language")
  public CommunicationPreferencesView putWhatsAppOptIn(
      Authentication auth, @RequestBody OptInRequest req) {
    boolean optIn = req != null && req.optIn();
    String lang = req == null ? "ta" : req.preferredLanguage();
    return whatsApp.updatePreferences(UUID.fromString(auth.getName()), optIn, lang);
  }

  @PostMapping("/notifications/whatsapp-optin")
  @Operation(summary = "Save explicit WhatsApp Business opt-in consent & preferred language")
  public CommunicationPreferencesView postWhatsAppOptIn(
      Authentication auth, @RequestBody OptInRequest req) {
    return putWhatsAppOptIn(auth, req);
  }

  private VoiceSearchResponse enrichIntent(SpeechToTextProvider.VoiceSearchIntent intent) {
    String safeTrade =
        intent.tradeCode() != null && ALLOWED_TRADES.contains(intent.tradeCode().toUpperCase())
            ? intent.tradeCode().toUpperCase()
            : null;
    String tradeId = null;
    String tradeName = null;
    if (safeTrade != null) {
      var rows =
          sql.queryForList(
              "SELECT id, name FROM labour_categories WHERE code = ? LIMIT 1", safeTrade);
      if (!rows.isEmpty()) {
        tradeId = String.valueOf(rows.getFirst().get("id"));
        tradeName = String.valueOf(rows.getFirst().get("name"));
      }
    }
    return new VoiceSearchResponse(safeTrade, intent.cityHint(), tradeId, tradeName);
  }
}
