package in.nammacrew.passport;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.passport.PassportDTOs.FinancialAttestationPayload;
import in.nammacrew.passport.PassportDTOs.WorkerPassportView;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Fail-closed default provider for verified Work Passport financial attestations. Returns 503
 * unless FEATURE_FINANCIAL_EXPORT=true and the worker opted into financialExportConsent.
 *
 * <p>TODO(LEGAL): Confirm RBI/NBFC/DPDP Act consent & partner webhook signing before production.
 */
@Service
public class DefaultFinancialPartnerExportProvider implements FinancialPartnerExportProvider {

  private final FeatureFlagsProperties flags;
  private final String signingSecret;

  public DefaultFinancialPartnerExportProvider(
      FeatureFlagsProperties flags,
      @Value("${labourly.passport.export-signing-secret:}") String signingSecret) {
    this.flags = flags;
    this.signingSecret = signingSecret == null ? "" : signingSecret.trim();
  }

  @Override
  public FinancialAttestationPayload exportAttestation(WorkerPassportView passport) {
    if (!flags.getFeatures().isFinancialPartnerExportEnabled()) {
      throw new AuthFailure(
          503, "Financial partner export is disabled pending regulatory sign-off. TODO(LEGAL).");
    }
    if (!passport.financialExportConsent()) {
      throw new AuthFailure(
          403,
          "Enable explicit Work Passport financial sharing consent in privacy settings first.");
    }
    Instant issuedAt = Instant.now();
    String canonical =
        passport.workerId()
            + "|"
            + passport.tier()
            + "|"
            + passport.verifiedDays()
            + "|"
            + passport.completedBookings()
            + "|"
            + passport.verifiedEarningsPaise()
            + "|"
            + issuedAt.getEpochSecond();
    String signature =
        signingSecret.isEmpty() ? "UNSIGNED_DEV" : hmacSha256(canonical, signingSecret);
    return new FinancialAttestationPayload(
        passport.workerId(),
        "labourly.work_passport.v1",
        issuedAt,
        "TODO(LEGAL): Generated with explicit worker consent under DPDP privacy controls; excludes customer PII.",
        passport.tier(),
        passport.verifiedDays(),
        passport.completedBookings(),
        passport.repeatCustomerCount(),
        passport.completionRateBps(),
        passport.verifiedEarningsPaise(),
        signature);
  }

  private static String hmacSha256(String data, String secret) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException("Could not sign attestation payload.", e);
    }
  }
}
