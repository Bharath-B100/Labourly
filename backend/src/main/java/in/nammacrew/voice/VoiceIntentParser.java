package in.nammacrew.voice;

import in.nammacrew.voice.SpeechToTextProvider.VoiceSearchIntent;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Deterministic keyword extractor mapping colloquial Tamil, Tanglish, Kannada, Hindi, and English
 * speech transcripts to canonical {@code tradeCode} and {@code cityHint} filters.
 */
public final class VoiceIntentParser {

  private static final Map<String, List<String>> TRADE_KEYWORDS = new LinkedHashMap<>();
  private static final Map<String, List<String>> CITY_KEYWORDS = new LinkedHashMap<>();

  static {
    TRADE_KEYWORDS.put(
        "ELECTRICIAN",
        List.of(
            "எலெக்ட்ரீஷியன்",
            "எலக்ட்ரீஷியன்",
            "மின்சார",
            "வயரிங்",
            "கரண்ட்",
            "மின்",
            "ஃபேன்",
            "electrician",
            "electrical",
            "wiring",
            "switchboard",
            "current",
            "விஜுலி",
            "ಬಿಜಲಿ",
            "ಎಲೆಕ್ಟ್ರಿಷಿಯನ್",
            "इलेक्ट्रीशियन"));
    TRADE_KEYWORDS.put(
        "CARPENTER",
        List.of(
            "தச்சர்",
            "ஆசாரி",
            "மரவேலை",
            "கதவு",
            "அலமாரி",
            "மர",
            "carpenter",
            "carpentry",
            "woodwork",
            "door",
            "cupboard",
            "ಮರಗೆಲಸ",
            "बढ़ई"));
    TRADE_KEYWORDS.put(
        "PLUMBER",
        List.of("பிளம்பர்", "குழாய்", "பைப்", "plumber", "plumbing", "pipe", "tap", "नल"));
    TRADE_KEYWORDS.put(
        "PAINTER", List.of("பெயிண்டர்", "வண்ணம்", "பெயிண்ட்", "painter", "painting", "paint"));
    TRADE_KEYWORDS.put(
        "MASON",
        List.of("கொத்தனார்", "மேஸ்திரி", "கட்டிட", "சிமெண்ட்", "mason", "masonry", "brick"));

    CITY_KEYWORDS.put(
        "Coimbatore",
        List.of(
            "கோயம்புத்தூர்",
            "கோவை",
            "ஆர்.எஸ்.புரம்",
            "காந்திபுரம்",
            "பீளமேடு",
            "coimbatore",
            "kovai",
            "rs puram",
            "gandhipuram",
            "peelamedu",
            "saibaba colony"));
    CITY_KEYWORDS.put("Pollachi", List.of("பொள்ளாச்சி", "pollachi"));
    CITY_KEYWORDS.put("Tiruppur", List.of("திருப்பூர்", "tiruppur", "tirupur"));
    CITY_KEYWORDS.put("Chennai", List.of("சென்னை", "chennai"));
    CITY_KEYWORDS.put("Bengaluru", List.of("பெங்களூரு", "ಬೆಂಗಳೂರು", "bengaluru", "bangalore"));
    CITY_KEYWORDS.put("Madurai", List.of("மதுரை", "madurai"));
    CITY_KEYWORDS.put("Salem", List.of("சேலம்", "salem"));
  }

  private VoiceIntentParser() {}

  public static VoiceSearchIntent parse(String transcript) {
    if (transcript == null || transcript.isBlank()) {
      return new VoiceSearchIntent(null, null);
    }
    String normalized = transcript.trim().toLowerCase(Locale.ROOT);
    String matchedTrade = null;
    for (var entry : TRADE_KEYWORDS.entrySet()) {
      for (String kw : entry.getValue()) {
        if (normalized.contains(kw.toLowerCase(Locale.ROOT))) {
          matchedTrade = entry.getKey();
          break;
        }
      }
      if (matchedTrade != null) break;
    }

    String matchedCity = null;
    for (var entry : CITY_KEYWORDS.entrySet()) {
      for (String kw : entry.getValue()) {
        if (normalized.contains(kw.toLowerCase(Locale.ROOT))) {
          matchedCity = entry.getKey();
          break;
        }
      }
      if (matchedCity != null) break;
    }

    return new VoiceSearchIntent(matchedTrade, matchedCity);
  }
}
