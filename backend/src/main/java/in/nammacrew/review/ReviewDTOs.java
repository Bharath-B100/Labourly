package in.nammacrew.review;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface ReviewDTOs {
  record CreateReviewRequest(int rating, String comment) {}

  record ReviewView(
      UUID id,
      UUID bookingId,
      UUID reviewerId,
      String reviewerName,
      UUID revieweeId,
      int rating,
      String comment,
      Instant createdAt) {}

  record WorkerRatingSummary(
      UUID workerId, Double averageRating, int reviewCount, List<ReviewView> recentReviews) {}
}
