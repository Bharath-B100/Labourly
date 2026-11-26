package in.nammacrew.voice;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class VoiceIntentParserTest {

  @Test
  void parsesColloquialTamilTradeAndCoimbatoreCity() {
    var r1 = VoiceIntentParser.parse("கோயம்புத்தூர் எலெக்ட்ரீஷியன் வேண்டும்");
    assertEquals("ELECTRICIAN", r1.tradeCode());
    assertEquals("Coimbatore", r1.cityHint());

    var r2 = VoiceIntentParser.parse("கோவை மரவேலை தச்சர்");
    assertEquals("CARPENTER", r2.tradeCode());
    assertEquals("Coimbatore", r2.cityHint());
  }

  @Test
  void parsesTanglishAndEnglishQueries() {
    var r1 = VoiceIntentParser.parse("Need electrician in RS Puram Kovai urgently");
    assertEquals("ELECTRICIAN", r1.tradeCode());
    assertEquals("Coimbatore", r1.cityHint());

    var r2 = VoiceIntentParser.parse("door cupboard carpenter");
    assertEquals("CARPENTER", r2.tradeCode());
    assertNull(r2.cityHint());
  }

  @Test
  void blankOrUnrecognizedReturnsNullFields() {
    var empty = VoiceIntentParser.parse("   ");
    assertNull(empty.tradeCode());
    assertNull(empty.cityHint());

    var unknown = VoiceIntentParser.parse("hello world");
    assertNull(unknown.tradeCode());
    assertNull(unknown.cityHint());
  }
}
