package in.nammacrew.passport;

import static org.junit.jupiter.api.Assertions.*;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.passport.PassportDTOs.WorkerPassportView;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PassportQrAndRulesTest {

  private static WorkerPassportView samplePassport(boolean exportConsent) {
    return new WorkerPassportView(
        UUID.randomUUID(),
        "Ravi Electrician",
        "Electrician",
        6,
        "Coimbatore",
        "Coimbatore",
        "TN",
        "ravi-12345678",
        "https://labourly.in/passport/public/ravi-12345678",
        true,
        false,
        true,
        true,
        exportConsent,
        "SILVER",
        2,
        32,
        14,
        0,
        3,
        9600,
        9500,
        420_000L,
        new BigDecimal("4.75"),
        11,
        false,
        Instant.now(),
        PassportQrGenerator.generateMatrix("https://labourly.in/passport/public/ravi-12345678"),
        List.of(),
        List.of());
  }

  @Test
  void qrGeneratorBuildsSquareMatrixWithFindersAndCleanSvg() {
    String url = "https://labourly.in/passport/public/ravi-coimbatore-01";
    int[][] m = PassportQrGenerator.generateMatrix(url);
    int n = m.length;
    assertTrue(n >= 25 && n % 4 == 1);
    assertEquals(n, m[0].length);
    // Top-left finder corners solid dark
    assertEquals(1, m[0][0]);
    assertEquals(1, m[6][6]);
    assertEquals(1, m[3][3]);
    // Top-right & bottom-left finders dark
    assertEquals(1, m[0][n - 1]);
    assertEquals(1, m[n - 1][0]);

    String svg = PassportQrGenerator.toSvg(m, 3);
    assertTrue(svg.startsWith("<svg "));
    assertTrue(svg.contains("<rect "));
    assertTrue(svg.endsWith("</svg>"));
  }

  @Test
  void financialExportFailsClosedByDefaultRequiresConsentAndSignsWhenEnabled() {
    FeatureFlagsProperties flags = new FeatureFlagsProperties();
    DefaultFinancialPartnerExportProvider provider =
        new DefaultFinancialPartnerExportProvider(flags, "test-partner-hmac-secret");

    // Flag OFF -> 503 fail closed
    AuthFailure disabled =
        assertThrows(AuthFailure.class, () -> provider.exportAttestation(samplePassport(true)));
    assertEquals(503, disabled.status());

    // Flag ON without worker consent -> 403
    flags.getFeatures().setFinancialPartnerExportEnabled(true);
    AuthFailure noConsent =
        assertThrows(AuthFailure.class, () -> provider.exportAttestation(samplePassport(false)));
    assertEquals(403, noConsent.status());

    // Flag ON + consent -> signed HMAC attestation without customer PII
    var payload = provider.exportAttestation(samplePassport(true));
    assertEquals("SILVER", payload.tier());
    assertEquals(32, payload.verifiedDays());
    assertEquals(420_000L, payload.verifiedEarningsPaise());
    assertEquals(64, payload.signatureHex().length());
    assertTrue(payload.legalNotice().contains("TODO(LEGAL)"));
  }
}
