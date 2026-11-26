package in.nammacrew.review;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.booking.BookingDTOs.BookingView;
import in.nammacrew.booking.BookingQueryService;
import in.nammacrew.passport.PassportService;
import in.nammacrew.review.ReviewDTOs.CreateReviewRequest;
import in.nammacrew.review.ReviewDTOs.ReviewView;
import in.nammacrew.review.ReviewDTOs.WorkerRatingSummary;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReviewService {

  private final JdbcTemplate sql;
  private final BookingQueryService bookings;
  private final ObjectProvider<PassportService> passportProvider;

  public ReviewService(JdbcTemplate sql, BookingQueryService bookings) {
    this(sql, bookings, null);
  }

  @Autowired
  public ReviewService(
      JdbcTemplate sql,
      BookingQueryService bookings,
      ObjectProvider<PassportService> passportProvider) {
    this.sql = sql;
    this.bookings = bookings;
    this.passportProvider = passportProvider;
  }

  private static ReviewView mapRow(ResultSet rs, int rowNum) throws SQLException {
    return new ReviewView(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("booking_id")),
        UUID.fromString(rs.getString("reviewer_id")),
        rs.getString("reviewer_name"),
        UUID.fromString(rs.getString("reviewee_id")),
        rs.getInt("rating"),
        rs.getString("comment"),
        rs.getTimestamp("created_at").toInstant());
  }

  @Transactional
  public ReviewView submitReview(UUID callerId, UUID bookingId, CreateReviewRequest req) {
    if (req == null || req.rating() < 1 || req.rating() > 5) {
      throw new IllegalArgumentException("Rating must be between 1 and 5 stars.");
    }
    String cleanComment =
        req.comment() == null || req.comment().trim().isEmpty() ? null : req.comment().trim();
    if (cleanComment != null && cleanComment.length() > 500) {
      throw new IllegalArgumentException("Review comment must be 500 characters or fewer.");
    }

    BookingView booking = bookings.getBookingDetails(callerId, bookingId);
    if (!"COMPLETED".equals(booking.status())) {
      throw new AuthFailure(409, "Reviews can only be submitted after work is completed.");
    }

    UUID revieweeId;
    if (callerId.equals(booking.customerId())) {
      revieweeId = booking.workerId();
    } else if (callerId.equals(booking.workerId())) {
      revieweeId = booking.customerId();
    } else {
      throw new AuthFailure(403, "Only booking participants can submit a review.");
    }

    Integer existing =
        sql.queryForObject(
            "SELECT COUNT(*) FROM booking_reviews WHERE booking_id = ? AND reviewer_id = ?",
            Integer.class,
            bookingId,
            callerId);
    if (existing != null && existing > 0) {
      throw new AuthFailure(409, "You have already reviewed this booking.");
    }

    UUID reviewId =
        sql.queryForObject(
            "INSERT INTO booking_reviews(booking_id, reviewer_id, reviewee_id, rating, comment) "
                + "VALUES (?, ?, ?, ?, ?) RETURNING id",
            UUID.class,
            bookingId,
            callerId,
            revieweeId,
            req.rating(),
            cleanComment);

    PassportService ps = passportProvider == null ? null : passportProvider.getIfAvailable();
    if (ps != null) {
      ps.refreshIfWorker(revieweeId);
    }

    return getReviewById(reviewId);
  }

  public Optional<ReviewView> getMyReviewForBooking(UUID callerId, UUID bookingId) {
    // Enforce participant authorization first
    bookings.getBookingDetails(callerId, bookingId);
    List<ReviewView> rows =
        sql.query(
            "SELECT r.id, r.booking_id, r.reviewer_id, u.display_name AS reviewer_name, "
                + "r.reviewee_id, r.rating, r.comment, r.created_at "
                + "FROM booking_reviews r "
                + "JOIN users u ON u.id = r.reviewer_id "
                + "WHERE r.booking_id = ? AND r.reviewer_id = ?",
            ReviewService::mapRow,
            bookingId,
            callerId);
    return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
  }

  public WorkerRatingSummary getWorkerRatingSummary(UUID workerId) {
    List<ReviewView> recent =
        sql.query(
            "SELECT r.id, r.booking_id, r.reviewer_id, u.display_name AS reviewer_name, "
                + "r.reviewee_id, r.rating, r.comment, r.created_at "
                + "FROM booking_reviews r "
                + "JOIN users u ON u.id = r.reviewer_id "
                + "WHERE r.reviewee_id = ? "
                + "ORDER BY r.created_at DESC LIMIT 10",
            ReviewService::mapRow,
            workerId);

    record Stats(Double avg, int count) {}
    Stats stats =
        sql.queryForObject(
            "SELECT ROUND(AVG(rating)::numeric, 1)::double precision AS avg_rating, COUNT(*)::int AS total "
                + "FROM booking_reviews WHERE reviewee_id = ?",
            (rs, n) ->
                new Stats(
                    rs.getObject("avg_rating") == null ? null : rs.getDouble("avg_rating"),
                    rs.getInt("total")),
            workerId);

    return new WorkerRatingSummary(
        workerId, stats == null ? null : stats.avg(), stats == null ? 0 : stats.count(), recent);
  }

  private ReviewView getReviewById(UUID id) {
    return sql.queryForObject(
        "SELECT r.id, r.booking_id, r.reviewer_id, u.display_name AS reviewer_name, "
            + "r.reviewee_id, r.rating, r.comment, r.created_at "
            + "FROM booking_reviews r "
            + "JOIN users u ON u.id = r.reviewer_id "
            + "WHERE r.id = ?",
        ReviewService::mapRow,
        id);
  }
}
