package in.nammacrew.review;

import in.nammacrew.review.ReviewDTOs.CreateReviewRequest;
import in.nammacrew.review.ReviewDTOs.ReviewView;
import in.nammacrew.review.ReviewDTOs.WorkerRatingSummary;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class ReviewController {

  private final ReviewService reviews;

  public ReviewController(ReviewService reviews) {
    this.reviews = reviews;
  }

  @PostMapping("/bookings/{bookingId}/review")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
  @ResponseStatus(HttpStatus.CREATED)
  public ReviewView submitReview(
      Authentication auth, @PathVariable UUID bookingId, @RequestBody CreateReviewRequest request) {
    return reviews.submitReview(UUID.fromString(auth.getName()), bookingId, request);
  }

  @GetMapping("/bookings/{bookingId}/review")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
  public ResponseEntity<ReviewView> getMyReviewForBooking(
      Authentication auth, @PathVariable UUID bookingId) {
    return reviews
        .getMyReviewForBooking(UUID.fromString(auth.getName()), bookingId)
        .map(ResponseEntity::ok)
        .orElseGet(() -> ResponseEntity.noContent().build());
  }

  @GetMapping("/workers/{workerId}/reviews")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'ADMIN')")
  public WorkerRatingSummary getWorkerReviews(@PathVariable UUID workerId) {
    return reviews.getWorkerRatingSummary(workerId);
  }
}
