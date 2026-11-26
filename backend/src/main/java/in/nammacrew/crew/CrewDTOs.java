package in.nammacrew.crew;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface CrewDTOs {

  record CrewMemberView(
      UUID workerId,
      String workerName,
      String profilePhotoUrl,
      String tradeName,
      UUID tradeId,
      int experienceYears,
      int completedBookingsCount,
      Instant lastWorkedAt,
      BigDecimal lastAgreedAmountInr,
      String lastPricingBasis,
      int lastDurationDays,
      String lastCity,
      String lastDistrict,
      String lastStateCode,
      String passportTier,
      Integer verifiedDays,
      boolean repeatDiscountEligible,
      boolean availableNow,
      List<String> blockedDates,
      UUID lastBookingId) {}

  record RehireRequest(
      UUID workerId,
      Instant startsAt,
      Instant endsAt,
      Integer workerCount,
      BigDecimal proposedAmountInr,
      String pricingBasis,
      String title,
      String description) {}

  record RehireResponse(
      UUID requirementId,
      UUID workerId,
      String workerName,
      String requirementTitle,
      Instant startsAt,
      Instant endsAt,
      BigDecimal prefilledAmountInr,
      String pricingBasis,
      boolean repeatDiscountEligible,
      int repeatFeeBps,
      boolean directInviteSent,
      String message) {}

  /** Privacy-preserving customer summary for workers (phone and street address never exposed). */
  record RegularCustomerView(
      UUID customerId,
      String maskedCustomerName,
      String cityLabel,
      int completedBookingsCount,
      Instant lastWorkedAt,
      BigDecimal lastAgreedAmountInr,
      String lastPricingBasis,
      boolean countsTowardSilverGoldPassport) {}

  record NudgePreferenceRequest(boolean optOut) {}

  record NudgePreferenceView(boolean optOut, Instant updatedAt) {}
}
