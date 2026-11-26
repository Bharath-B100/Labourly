package in.nammacrew.voice;

import java.io.InputStream;

/**
 * Phase 6 — Speech-to-text provider abstraction for Tamil/English trade search voice input.
 *
 * <p>Fail-closed: implementations must fail closed when live provider credentials are absent or the
 * upstream service fails, allowing clients to fall back cleanly to quick-phrase / text search. No
 * raw audio or transcript PII may be stored in application logs.
 */
public interface SpeechToTextProvider {

  VoiceSearchIntent parseSearchIntent(InputStream audioStream, String languageHint);

  boolean isConfigured();

  record VoiceSearchIntent(String tradeCode, String cityHint) {}
}
