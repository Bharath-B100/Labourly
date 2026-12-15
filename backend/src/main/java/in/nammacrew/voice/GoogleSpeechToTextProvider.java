package in.nammacrew.voice;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.shared.ExternalHttp;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Google Cloud Speech-to-Text REST adapter behind {@link SpeechToTextProvider}. Strictly fails
 * closed (HTTP 503) when {@code GOOGLE_STT_API_KEY} is absent, and never logs raw audio bytes or
 * user transcripts.
 */
@Service
public class GoogleSpeechToTextProvider implements SpeechToTextProvider {

  private final String apiKey;
  private final ObjectMapper mapper;
  private final HttpClient http;

  public GoogleSpeechToTextProvider(
      @Value("${labourly.voice.stt.google-api-key:}") String apiKey, ObjectMapper mapper) {
    this.apiKey = apiKey == null ? "" : apiKey.trim();
    this.mapper = mapper;
    this.http = ExternalHttp.client(Duration.ofSeconds(5));
  }

  @Override
  public boolean isConfigured() {
    return !apiKey.isBlank();
  }

  @Override
  public VoiceSearchIntent parseSearchIntent(InputStream audioStream, String languageHint) {
    if (!isConfigured()) {
      throw new AuthFailure(503, "Speech-to-text credentials are not configured.");
    }
    try {
      byte[] audioBytes = audioStream.readNBytes(1_048_576);
      if (audioBytes.length == 0) {
        throw new IllegalArgumentException("Empty audio clip.");
      }
      String langCode =
          languageHint == null || languageHint.isBlank() ? "ta-IN" : languageHint.trim();
      String encodedAudio = Base64.getEncoder().encodeToString(audioBytes);
      Map<String, Object> bodyMap =
          Map.of(
              "config",
              Map.of(
                  "encoding",
                  "WEBM_OPUS",
                  "languageCode",
                  langCode,
                  "alternativeLanguageCodes",
                  List.of("en-IN", "kn-IN", "hi-IN")),
              "audio",
              Map.of("content", encodedAudio));
      String payload = mapper.writeValueAsString(bodyMap);
      HttpRequest req =
          HttpRequest.newBuilder(URI.create("https://speech.googleapis.com/v1/speech:recognize"))
              .timeout(Duration.ofSeconds(12))
              .header("x-goog-api-key", apiKey)
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
      HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
      String responseBody = ExternalHttp.readBoundedString(res, 262_144);
      if (res.statusCode() < 200 || res.statusCode() >= 300) {
        throw new AuthFailure(502, "Speech-to-text request failed (" + res.statusCode() + ").");
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> parsed = mapper.readValue(responseBody, Map.class);
      String transcript = extractTopTranscript(parsed);
      return VoiceIntentParser.parse(transcript);
    } catch (AuthFailure e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(502, "Speech recognition service unavailable.");
    }
  }

  @SuppressWarnings("unchecked")
  private static String extractTopTranscript(Map<String, Object> body) {
    Object resultsObj = body.get("results");
    if (!(resultsObj instanceof List<?> results) || results.isEmpty()) {
      return "";
    }
    StringBuilder sb = new StringBuilder();
    for (Object res : results) {
      if (res instanceof Map<?, ?> rm
          && rm.get("alternatives") instanceof List<?> alts
          && !alts.isEmpty()
          && alts.getFirst() instanceof Map<?, ?> firstAlt
          && firstAlt.get("transcript") != null) {
        sb.append(firstAlt.get("transcript")).append(' ');
      }
    }
    return sb.toString().trim();
  }
}
