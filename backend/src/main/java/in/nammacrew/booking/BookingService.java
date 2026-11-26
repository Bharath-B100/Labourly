package in.nammacrew.booking;

import in.nammacrew.notification.NotificationService;
import in.nammacrew.passport.PassportService;
import in.nammacrew.payment.WageGuaranteeService;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingService {
  private final BookingRepository bookings;
  private final org.springframework.jdbc.core.JdbcTemplate jdbc;
  private final NotificationService notifications;
  private final ObjectProvider<WageGuaranteeService> wageGuaranteeProvider;
  private final ObjectProvider<PassportService> passportProvider;

  public BookingService(
      BookingRepository bookings,
      org.springframework.jdbc.core.JdbcTemplate jdbc,
      NotificationService notifications) {
    this(bookings, jdbc, notifications, null, null);
  }

  public BookingService(
      BookingRepository bookings,
      org.springframework.jdbc.core.JdbcTemplate jdbc,
      NotificationService notifications,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider) {
    this(bookings, jdbc, notifications, wageGuaranteeProvider, null);
  }

  @Autowired
  public BookingService(
      BookingRepository bookings,
      org.springframework.jdbc.core.JdbcTemplate jdbc,
      NotificationService notifications,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider,
      ObjectProvider<PassportService> passportProvider) {
    this.bookings = bookings;
    this.jdbc = jdbc;
    this.notifications = notifications;
    this.wageGuaranteeProvider = wageGuaranteeProvider;
    this.passportProvider = passportProvider;
  }

  // Internal foundation only: no HTTP mutation endpoint in Phase 1.
  @Transactional
  @PreAuthorize("hasRole('ADMIN')")
  public void transition(UUID id, BookingState next) {
    transitionInternal(id, next);
  }

  /**
   * Unsecured transition for internal service-to-service calls (e.g. QuotationService accepting a
   * quote). Callers must ensure authorization has already been enforced at the calling layer.
   */
  @Transactional
  public void transitionInternal(UUID id, BookingState next) {
    Booking booking =
        bookings
            .findForUpdate(id)
            .orElseThrow(() -> new IllegalArgumentException("Unknown booking"));
    booking.transitionTo(next);
    // PostgreSQL synchronizes assignment reservations and enforces exclusion atomically.
    bookings.flush();
  }

  @Transactional
  public void cancelBooking(UUID userId, UUID bookingId, String reason) {
    if (reason == null || reason.isBlank() || reason.trim().length() > 2000) {
      throw new in.nammacrew.auth.AuthFailure(
          400, "Provide a cancellation reason of 1–2000 characters.");
    }
    // We must verify the user is either the customer or the worker of this booking.
    // We use JdbcTemplate since the JPA entity is minimal and doesn't map all joins.
    Boolean isCanceller =
        jdbc.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM bookings b "
                + "LEFT JOIN quotations q ON b.quotation_id = q.id "
                + "LEFT JOIN labour_requirements lr ON q.requirement_id = lr.id "
                + "LEFT JOIN booking_workers bw ON b.id = bw.booking_id "
                + "WHERE b.id = ? AND (lr.customer_id = ? OR (q.id IS NOT NULL AND q.worker_id = ?) OR (q.id IS NULL AND bw.worker_id = ?)))",
            Boolean.class,
            bookingId,
            userId,
            userId,
            userId);

    if (isCanceller == null || !isCanceller) {
      throw new in.nammacrew.auth.AuthFailure(404, "Booking not found.");
    }
    Booking booking =
        bookings
            .findForUpdate(bookingId)
            .orElseThrow(() -> new in.nammacrew.auth.AuthFailure(404, "Booking not found."));
    WageGuaranteeService wg =
        wageGuaranteeProvider == null ? null : wageGuaranteeProvider.getIfAvailable();
    boolean paymentGated = wg != null && wg.isEnabled();
    boolean allowedPending = paymentGated && booking.getStatus() == BookingState.PENDING;
    if (booking.getStatus() != BookingState.CONFIRMED && !allowedPending)
      throw new in.nammacrew.auth.AuthFailure(409, "Only confirmed bookings can be cancelled.");
    Timestamp startsTs =
        jdbc.queryForObject(
            "SELECT starts_at FROM bookings WHERE id = ?", Timestamp.class, bookingId);
    Instant bookingStartsAt = startsTs == null ? null : startsTs.toInstant();
    booking.transitionTo(BookingState.CANCELLED);
    bookings.flush();
    jdbc.update(
        "UPDATE bookings SET cancelled_by = ?, cancel_reason = ?, cancelled_at = now() WHERE id = ?",
        userId,
        reason.trim(),
        bookingId);
    if (paymentGated) {
      wg.handleCancellation(userId, bookingId, bookingStartsAt);
    }
    PassportService ps = passportProvider == null ? null : passportProvider.getIfAvailable();
    if (ps != null) {
      ps.refreshWorkersForBooking(bookingId);
    }

    try {
      var participants =
          jdbc.queryForList(
              "SELECT DISTINCT lr.customer_id, bw.worker_id "
                  + "FROM bookings b "
                  + "LEFT JOIN quotations q ON b.quotation_id = q.id "
                  + "LEFT JOIN labour_requirements lr ON q.requirement_id = lr.id "
                  + "LEFT JOIN booking_workers bw ON b.id = bw.booking_id "
                  + "WHERE b.id = ?",
              bookingId);
      java.util.Set<UUID> recipients = new java.util.LinkedHashSet<>();
      boolean customerCancelled = false;
      for (var row : participants) {
        UUID customerId = (UUID) row.get("customer_id");
        UUID workerId = (UUID) row.get("worker_id");
        if (userId.equals(customerId)) {
          customerCancelled = true;
          if (workerId != null) recipients.add(workerId);
        } else if (customerId != null) {
          recipients.add(customerId);
        }
      }
      for (UUID recipient : recipients) {
        notifications.sendNotification(
            recipient,
            "Booking Cancelled",
            (customerCancelled ? "Customer" : "Worker")
                + " cancelled the booking. Reason: "
                + reason.trim(),
            "BOOKING_CANCELLED",
            bookingId);
      }
    } catch (Exception ignored) {
    }
  }
}
