package in.nammacrew.admin;

import java.time.Instant;
import java.util.UUID;

public interface AdminDTOs {
  record OverviewStats(
      long totalUsers,
      long totalWorkers,
      long totalCustomers,
      long openRequirements,
      long activeBookings,
      long completedBookings,
      long totalReviews,
      long pendingVerifications) {}

  record VerificationQueueItem(
      UUID id,
      UUID workerId,
      String workerName,
      String tradeName,
      String city,
      String status,
      String verificationType,
      String documentMediaUrl,
      String documentNote,
      Instant createdAt,
      Instant reviewedAt) {}

  record VerificationDecisionRequest(String status) {}

  record AdminUserView(
      UUID id,
      String displayName,
      String phone,
      String status,
      String onboardingState,
      String roles,
      Instant createdAt) {}

  record UserStatusRequest(String status) {}
}
