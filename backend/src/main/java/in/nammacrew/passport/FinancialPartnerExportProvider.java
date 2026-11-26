package in.nammacrew.passport;

import in.nammacrew.passport.PassportDTOs.FinancialAttestationPayload;
import in.nammacrew.passport.PassportDTOs.WorkerPassportView;

/**
 * Clean extension interface for financial partner (NBFC/ESIC/BOCW/earned-wage) attestations.
 *
 * <p>TODO(LEGAL): Require signed DPDP Act explicit consent + financial partner data-sharing
 * agreement before enabling FEATURE_FINANCIAL_EXPORT in production.
 */
public interface FinancialPartnerExportProvider {

  FinancialAttestationPayload exportAttestation(WorkerPassportView passport);
}
