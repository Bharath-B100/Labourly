package in.nammacrew.passport;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface PassportDTOs {

  record UpdatePassportPrivacyRequest(
      Boolean shareEnabled,
      Boolean showEarnings,
      Boolean showRatings,
      Boolean showDistrict,
      Boolean financialExportConsent,
      String publicSlug) {}

  record BadgeRuleView(
      String tier,
      int rankOrder,
      int minVerifiedDays,
      int minCompletionRateBps,
      int minRepeatCustomers,
      BigDecimal minAvgRating,
      boolean requiresKycApproved,
      String description) {}

  /** Strict zero-PII work history item (customer names, phones, and street addresses stripped). */
  record MaskedWorkHistoryItem(
      UUID bookingId,
      String tradeName,
      String localityLabel,
      String pricingBasis,
      int durationDays,
      String completedMonthYear,
      boolean verifiedAttendance) {}

  record WorkerPassportView(
      UUID workerId,
      String workerName,
      String tradeName,
      int experienceYears,
      String city,
      String district,
      String stateCode,
      String publicSlug,
      String publicUrl,
      boolean shareEnabled,
      boolean showEarnings,
      boolean showRatings,
      boolean showDistrict,
      boolean financialExportConsent,
      String tier,
      int tierRank,
      int verifiedDays,
      int completedBookings,
      int cancelledByWorkerCount,
      int repeatCustomerCount,
      int onTimeStartRateBps,
      int completionRateBps,
      long verifiedEarningsPaise,
      BigDecimal avgRating,
      int reviewCount,
      boolean kycApproved,
      Instant computedAt,
      int[][] qrMatrix,
      List<BadgeRuleView> badgeRules,
      List<MaskedWorkHistoryItem> workHistory) {}

  record PublicPassportView(
      String publicSlug,
      String workerName,
      String tradeName,
      int experienceYears,
      String district,
      String city,
      String tier,
      int tierRank,
      int verifiedDays,
      int completedBookings,
      int repeatCustomerCount,
      int onTimeStartRateBps,
      int completionRateBps,
      Long verifiedEarningsPaise,
      BigDecimal avgRating,
      int reviewCount,
      boolean kycApproved,
      Instant computedAt,
      int[][] qrMatrix,
      List<MaskedWorkHistoryItem> workHistory) {}

  record FinancialAttestationPayload(
      UUID workerId,
      String schemaVersion,
      Instant issuedAt,
      String legalNotice,
      String tier,
      int verifiedDays,
      int completedBookings,
      int repeatCustomerCount,
      int completionRateBps,
      long verifiedEarningsPaise,
      String signatureHex) {}
}
