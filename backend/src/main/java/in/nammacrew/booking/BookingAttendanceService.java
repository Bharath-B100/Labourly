package in.nammacrew.booking;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.passport.PassportService;
import in.nammacrew.payment.WageGuaranteeService;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingAttendanceService {

  private final JdbcTemplate sql;
  private final BookingQueryService bookingQuery;
  private final ObjectProvider<WageGuaranteeService> wageGuaranteeProvider;
  private final ObjectProvider<PassportService> passportProvider;

  public record AttendanceLogView(
      UUID id,
      UUID bookingId,
      String workDate,
      String status,
      UUID markedBy,
      String markedByName,
      UUID confirmedBy,
      Instant confirmedAt,
      String note,
      UUID workerId,
      String workerName) {
    public AttendanceLogView(
        UUID id,
        UUID bookingId,
        String workDate,
        String status,
        UUID markedBy,
        String markedByName,
        UUID confirmedBy,
        Instant confirmedAt,
        String note) {
      this(
          id,
          bookingId,
          workDate,
          status,
          markedBy,
          markedByName,
          confirmedBy,
          confirmedAt,
          note,
          null,
          null);
    }
  }

  public record MarkAttendancePayload(String workDate, String status, String note, UUID workerId) {
    public MarkAttendancePayload(String workDate, String status, String note) {
      this(workDate, status, note, null);
    }
  }

  public BookingAttendanceService(JdbcTemplate sql, BookingQueryService bookingQuery) {
    this(sql, bookingQuery, null, null);
  }

  public BookingAttendanceService(
      JdbcTemplate sql,
      BookingQueryService bookingQuery,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider) {
    this(sql, bookingQuery, wageGuaranteeProvider, null);
  }

  @Autowired
  public BookingAttendanceService(
      JdbcTemplate sql,
      BookingQueryService bookingQuery,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider,
      ObjectProvider<PassportService> passportProvider) {
    this.sql = sql;
    this.bookingQuery = bookingQuery;
    this.wageGuaranteeProvider = wageGuaranteeProvider;
    this.passportProvider = passportProvider;
  }

  public List<AttendanceLogView> listForBooking(UUID callerId, UUID bookingId) {
    bookingQuery.getBookingDetails(callerId, bookingId);
    return sql.query(
        "SELECT a.id, a.booking_id, a.work_date, a.status, a.marked_by, u.display_name AS marked_by_name, "
            + "a.confirmed_by, a.confirmed_at, a.note, a.worker_id, wu.display_name AS worker_name "
            + "FROM booking_attendance_logs a "
            + "JOIN users u ON u.id = a.marked_by "
            + "JOIN users wu ON wu.id = a.worker_id "
            + "WHERE a.booking_id = ? ORDER BY a.work_date DESC, wu.display_name ASC LIMIT 120",
        (rs, n) ->
            new AttendanceLogView(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("booking_id")),
                rs.getDate("work_date").toLocalDate().toString(),
                rs.getString("status"),
                UUID.fromString(rs.getString("marked_by")),
                rs.getString("marked_by_name"),
                rs.getString("confirmed_by") == null
                    ? null
                    : UUID.fromString(rs.getString("confirmed_by")),
                rs.getTimestamp("confirmed_at") == null
                    ? null
                    : rs.getTimestamp("confirmed_at").toInstant(),
                rs.getString("note"),
                UUID.fromString(rs.getString("worker_id")),
                rs.getString("worker_name")),
        bookingId);
  }

  @Transactional
  public List<AttendanceLogView> markDay(
      UUID callerId, UUID bookingId, MarkAttendancePayload payload) {
    var booking = bookingQuery.getBookingDetails(callerId, bookingId);
    if (!Set.of("CONFIRMED", "IN_PROGRESS", "COMPLETED").contains(booking.status())) {
      throw new AuthFailure(409, "Attendance can only be logged for active or completed bookings.");
    }
    if (payload == null
        || payload.status() == null
        || !Set.of("PRESENT", "HALF_DAY", "ABSENT").contains(payload.status().toUpperCase())) {
      throw new IllegalArgumentException("Status must be PRESENT, HALF_DAY, or ABSENT.");
    }
    LocalDate date;
    try {
      date =
          payload.workDate() == null || payload.workDate().isBlank()
              ? LocalDate.now()
              : LocalDate.parse(payload.workDate());
    } catch (Exception e) {
      throw new IllegalArgumentException("workDate must be YYYY-MM-DD.");
    }

    List<UUID> bookingWorkers =
        sql.queryForList(
            "SELECT worker_id FROM booking_workers WHERE booking_id = ?", UUID.class, bookingId);
    UUID targetWorkerId = payload.workerId();
    if (targetWorkerId == null) {
      if (bookingWorkers.size() == 1) {
        targetWorkerId = bookingWorkers.getFirst();
      } else if (bookingWorkers.contains(callerId)) {
        targetWorkerId = callerId;
      } else {
        throw new IllegalArgumentException(
            "Select which crew member to mark daily attendance for.");
      }
    } else if (!bookingWorkers.contains(targetWorkerId)) {
      throw new AuthFailure(400, "Target worker is not assigned to this booking.");
    }

    boolean isCustomer = callerId.equals(booking.customerId());
    boolean isLead = callerId.equals(booking.workerId());
    boolean isSelf = callerId.equals(targetWorkerId);
    if (!isCustomer && !isLead && !isSelf) {
      throw new AuthFailure(403, "You cannot log attendance for another crew member.");
    }

    String cleanNote =
        payload.note() == null
            ? null
            : payload.note().trim().substring(0, Math.min(payload.note().trim().length(), 300));

    sql.update(
        "INSERT INTO booking_attendance_logs(booking_id, work_date, worker_id, status, marked_by, note) "
            + "VALUES (?, ?, ?, ?, ?, ?) "
            + "ON CONFLICT (booking_id, work_date, worker_id) DO UPDATE SET status = EXCLUDED.status, "
            + "marked_by = EXCLUDED.marked_by, note = EXCLUDED.note, confirmed_by = NULL, confirmed_at = NULL",
        bookingId,
        Date.valueOf(date),
        targetWorkerId,
        payload.status().toUpperCase(),
        callerId,
        cleanNote);
    return listForBooking(callerId, bookingId);
  }

  @Transactional
  public List<AttendanceLogView> confirmDay(UUID callerId, UUID bookingId, UUID logId) {
    var booking = bookingQuery.getBookingDetails(callerId, bookingId);
    var rows =
        sql.queryForList(
            "SELECT marked_by, worker_id FROM booking_attendance_logs WHERE id = ? AND booking_id = ?",
            logId,
            bookingId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Attendance log not found.");
    }
    UUID markedBy = (UUID) rows.getFirst().get("marked_by");
    UUID logWorkerId = (UUID) rows.getFirst().get("worker_id");

    // Cross-side verification: Customer confirms worker-side logs; Lead or that worker confirms
    // customer logs. Crew members cannot confirm another crew member's mark to bypass customer
    // review.
    boolean callerIsCustomer = callerId.equals(booking.customerId());
    boolean markedByCustomer = markedBy.equals(booking.customerId());
    if (callerIsCustomer == markedByCustomer) {
      throw new AuthFailure(
          409, "Only the other participant side can confirm this attendance entry.");
    }
    if (!callerIsCustomer
        && !callerId.equals(booking.workerId())
        && !callerId.equals(logWorkerId)) {
      throw new AuthFailure(403, "Only the Crew Lead or the worker can confirm this entry.");
    }

    int updated =
        sql.update(
            "UPDATE booking_attendance_logs SET confirmed_by = ?, confirmed_at = now() "
                + "WHERE id = ? AND booking_id = ? AND marked_by <> ?",
            callerId,
            logId,
            bookingId,
            callerId);
    if (updated == 0) {
      throw new AuthFailure(409, "Only the other participant can confirm this attendance entry.");
    }
    WageGuaranteeService wg =
        wageGuaranteeProvider == null ? null : wageGuaranteeProvider.getIfAvailable();
    if (wg != null && wg.isEnabled()) {
      wg.releaseForAttendance(bookingId, logId, callerId, "ATTENDANCE_CONFIRMED");
    }
    PassportService ps = passportProvider == null ? null : passportProvider.getIfAvailable();
    if (ps != null) {
      ps.refreshWorkersForBooking(bookingId);
    }
    return listForBooking(callerId, bookingId);
  }
}
