package in.nammacrew.booking;

import in.nammacrew.booking.BookingDTOs.BookingView;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class BookingQueryService {

  private final JdbcTemplate sql;

  private static final String SELECT_BOOKING =
      "SELECT b.cancel_reason, b.cancelled_at, actor.display_name AS cancelled_by_name, "
          + "CASE WHEN b.cancelled_by=lr.customer_id THEN 'CUSTOMER' WHEN b.cancelled_by=q.worker_id THEN 'WORKER' ELSE NULL END AS cancelled_by_role, "
          + "b.id, b.status, b.starts_at, b.ends_at, b.amount, b.currency, b.pricing_basis, "
          + "lr.id as req_id, lr.title as req_title, lr.customer_id as customer_id, "
          + "lr.city as req_city, lr.district as req_district, lr.state_code as req_state, "
          + "CASE WHEN lr.site_location IS NOT NULL THEN ST_Y(lr.site_location::geometry) ELSE NULL END AS req_lat, "
          + "CASE WHEN lr.site_location IS NOT NULL THEN ST_X(lr.site_location::geometry) ELSE NULL END AS req_lng, "
          + "u.id as worker_id, u.display_name as worker_name, "
          + "cust.display_name as customer_name, "
          + "CASE WHEN b.status IN ('CONFIRMED', 'IN_PROGRESS') THEN COALESCE(u.contact_phone, u.phone) ELSE NULL END AS worker_phone, "
          + "CASE WHEN b.status IN ('CONFIRMED', 'IN_PROGRESS') THEN COALESCE(cust.contact_phone, cust.phone) ELSE NULL END AS customer_phone, "
          + "q.team_id, wt.name AS team_name, "
          + "(SELECT COUNT(*)::int FROM booking_workers bw_cnt WHERE bw_cnt.booking_id = b.id) AS crew_member_count "
          + "FROM bookings b "
          + "JOIN quotations q ON b.quotation_id = q.id "
          + "JOIN labour_requirements lr ON q.requirement_id = lr.id "
          + "JOIN users u ON q.worker_id = u.id "
          + "JOIN users cust ON lr.customer_id = cust.id "
          + "LEFT JOIN worker_teams wt ON wt.id = q.team_id "
          + "LEFT JOIN users actor ON actor.id=b.cancelled_by ";

  private static BookingView mapRow(java.sql.ResultSet rs, int rowNum)
      throws java.sql.SQLException {
    Double lat = rs.getObject("req_lat") == null ? null : rs.getDouble("req_lat");
    Double lng = rs.getObject("req_lng") == null ? null : rs.getDouble("req_lng");
    String teamStr = rs.getString("team_id");
    Integer crewCnt =
        rs.getObject("crew_member_count") == null ? null : rs.getInt("crew_member_count");
    return new BookingView(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("req_id")),
        rs.getString("req_title"),
        UUID.fromString(rs.getString("worker_id")),
        rs.getString("worker_name"),
        rs.getBigDecimal("amount"),
        rs.getString("currency"),
        rs.getString("pricing_basis"),
        rs.getTimestamp("starts_at").toInstant(),
        rs.getTimestamp("ends_at").toInstant(),
        rs.getString("status"),
        rs.getString("cancel_reason"),
        rs.getString("cancelled_by_name"),
        rs.getString("cancelled_by_role"),
        rs.getTimestamp("cancelled_at") == null
            ? null
            : rs.getTimestamp("cancelled_at").toInstant(),
        UUID.fromString(rs.getString("customer_id")),
        rs.getString("req_city"),
        rs.getString("req_district"),
        rs.getString("req_state"),
        lat,
        lng,
        rs.getString("customer_name"),
        rs.getString("worker_phone"),
        rs.getString("customer_phone"),
        teamStr == null ? null : UUID.fromString(teamStr),
        rs.getString("team_name"),
        crewCnt);
  }

  public BookingQueryService(JdbcTemplate sql) {
    this.sql = sql;
  }

  public List<BookingView> getCustomerBookings(UUID customerId) {
    return sql.query(
        SELECT_BOOKING + "WHERE lr.customer_id = ? ORDER BY b.starts_at DESC",
        BookingQueryService::mapRow,
        customerId);
  }

  public List<BookingView> getWorkerBookings(UUID workerId) {
    return sql.query(
        SELECT_BOOKING
            + "WHERE q.worker_id = ? OR EXISTS(SELECT 1 FROM booking_workers bw WHERE bw.booking_id = b.id AND bw.worker_id = ?) "
            + "ORDER BY b.starts_at DESC",
        BookingQueryService::mapRow,
        workerId,
        workerId);
  }

  public BookingView getBookingDetails(UUID userId, UUID bookingId) {
    List<BookingView> results =
        sql.query(
            SELECT_BOOKING
                + "WHERE b.id = ? AND (lr.customer_id = ? OR q.worker_id = ? OR EXISTS(SELECT 1 FROM booking_workers bw WHERE bw.booking_id = b.id AND bw.worker_id = ?))",
            BookingQueryService::mapRow,
            bookingId,
            userId,
            userId,
            userId);
    if (results.isEmpty()) throw new in.nammacrew.auth.AuthFailure(404, "Booking not found.");
    return results.get(0);
  }

  /** Returns the booking if the caller is the customer, lead worker, or assigned crew member. */
  public Optional<BookingView> getBookingForUser(UUID bookingId, UUID callerId) {
    List<BookingView> results =
        sql.query(
            SELECT_BOOKING
                + "WHERE b.id = ? AND (lr.customer_id = ? OR q.worker_id = ? OR EXISTS(SELECT 1 FROM booking_workers bw WHERE bw.booking_id = b.id AND bw.worker_id = ?))",
            BookingQueryService::mapRow,
            bookingId,
            callerId,
            callerId,
            callerId);
    return results.isEmpty() ? Optional.empty() : Optional.of(results.get(0));
  }
}
