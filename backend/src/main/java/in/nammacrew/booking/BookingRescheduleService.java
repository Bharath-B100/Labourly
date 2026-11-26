package in.nammacrew.booking;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.payment.WageGuaranteeService;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingRescheduleService {

  private final JdbcTemplate sql;
  private final BookingQueryService bookingQuery;
  private final NotificationService notifications;
  private final BookingService bookingService;
  private final ObjectProvider<WageGuaranteeService> wageGuaranteeProvider;

  public record RescheduleRequestView(
      UUID id,
      UUID bookingId,
      UUID requestedBy,
      String requestedByName,
      Instant proposedStartsAt,
      Instant proposedEndsAt,
      String reason,
      String status,
      Instant respondedAt,
      Instant createdAt,
      UUID resultingBookingId) {
    public RescheduleRequestView(
        UUID id,
        UUID bookingId,
        UUID requestedBy,
        String requestedByName,
        Instant proposedStartsAt,
        Instant proposedEndsAt,
        String reason,
        String status,
        Instant respondedAt,
        Instant createdAt) {
      this(
          id,
          bookingId,
          requestedBy,
          requestedByName,
          proposedStartsAt,
          proposedEndsAt,
          reason,
          status,
          respondedAt,
          createdAt,
          null);
    }
  }

  public record ProposeReschedulePayload(
      Instant proposedStartsAt, Instant proposedEndsAt, String reason) {}

  public record RespondReschedulePayload(String decision) {}

  public BookingRescheduleService(
      JdbcTemplate sql,
      BookingQueryService bookingQuery,
      NotificationService notifications,
      BookingService bookingService) {
    this(sql, bookingQuery, notifications, bookingService, null);
  }

  @Autowired
  public BookingRescheduleService(
      JdbcTemplate sql,
      BookingQueryService bookingQuery,
      NotificationService notifications,
      BookingService bookingService,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider) {
    this.sql = sql;
    this.bookingQuery = bookingQuery;
    this.notifications = notifications;
    this.bookingService = bookingService;
    this.wageGuaranteeProvider = wageGuaranteeProvider;
  }

  public List<RescheduleRequestView> listForBooking(UUID callerId, UUID bookingId) {
    bookingQuery.getBookingDetails(callerId, bookingId);
    return sql.query(
        "SELECT r.id, r.booking_id, r.requested_by, u.display_name AS requested_by_name, "
            + "r.proposed_starts_at, r.proposed_ends_at, r.reason, r.status, r.responded_at, "
            + "r.created_at, r.resulting_booking_id "
            + "FROM booking_reschedule_requests r "
            + "JOIN users u ON u.id = r.requested_by "
            + "WHERE r.booking_id = ? ORDER BY r.created_at DESC LIMIT 10",
        (rs, n) ->
            new RescheduleRequestView(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("booking_id")),
                UUID.fromString(rs.getString("requested_by")),
                rs.getString("requested_by_name"),
                rs.getTimestamp("proposed_starts_at").toInstant(),
                rs.getTimestamp("proposed_ends_at").toInstant(),
                rs.getString("reason"),
                rs.getString("status"),
                rs.getTimestamp("responded_at") == null
                    ? null
                    : rs.getTimestamp("responded_at").toInstant(),
                rs.getTimestamp("created_at").toInstant(),
                rs.getString("resulting_booking_id") == null
                    ? null
                    : UUID.fromString(rs.getString("resulting_booking_id"))),
        bookingId);
  }

  @Transactional
  public RescheduleRequestView propose(
      UUID callerId, UUID bookingId, ProposeReschedulePayload payload) {
    var booking = bookingQuery.getBookingDetails(callerId, bookingId);
    if (!callerId.equals(booking.customerId()) && !callerId.equals(booking.workerId())) {
      throw new AuthFailure(403, "Only the customer or primary lead can propose a reschedule.");
    }
    if (!"CONFIRMED".equals(booking.status())) {
      throw new AuthFailure(
          409,
          "Only confirmed upcoming bookings can be rescheduled to new dates before work begins.");
    }
    if (payload == null
        || payload.proposedStartsAt() == null
        || payload.proposedEndsAt() == null
        || !payload.proposedEndsAt().isAfter(payload.proposedStartsAt())) {
      throw new IllegalArgumentException("End date must be after start date.");
    }

    ensureRescheduleAllowedByEscrow(bookingId);
    ensureNoCompetingWorkerOverlap(bookingId, payload.proposedStartsAt(), payload.proposedEndsAt());

    String cleanReason =
        payload.reason() == null
            ? null
            : payload.reason().trim().substring(0, Math.min(payload.reason().trim().length(), 500));

    UUID id =
        sql.queryForObject(
            "INSERT INTO booking_reschedule_requests(booking_id, requested_by, proposed_starts_at, proposed_ends_at, reason) "
                + "VALUES (?, ?, ?, ?, ?) RETURNING id",
            UUID.class,
            bookingId,
            callerId,
            Timestamp.from(payload.proposedStartsAt()),
            Timestamp.from(payload.proposedEndsAt()),
            cleanReason);

    UUID counterparty =
        callerId.equals(booking.workerId()) ? booking.customerId() : booking.workerId();
    if (counterparty != null) {
      notifications.sendNotification(
          counterparty,
          "Reschedule Request",
          "A new work date was proposed for '"
              + booking.requirementTitle()
              + "'. Open Bookings to accept or decline.",
          "BOOKING_UPDATE",
          bookingId);
    }
    return listForBooking(callerId, bookingId).stream()
        .filter(r -> r.id().equals(id))
        .findFirst()
        .orElseThrow();
  }

  @Transactional
  public RescheduleRequestView respond(
      UUID callerId, UUID bookingId, UUID requestId, String decision) {
    var booking = bookingQuery.getBookingDetails(callerId, bookingId);
    if (!callerId.equals(booking.customerId()) && !callerId.equals(booking.workerId())) {
      throw new AuthFailure(403, "Only the customer or primary lead can respond to a reschedule.");
    }
    if (decision == null || !Set.of("ACCEPTED", "REJECTED").contains(decision.toUpperCase())) {
      throw new IllegalArgumentException("Decision must be ACCEPTED or REJECTED.");
    }
    String norm = decision.toUpperCase();

    var rows =
        sql.queryForList(
            "SELECT requested_by, proposed_starts_at, proposed_ends_at, status "
                + "FROM booking_reschedule_requests WHERE id = ? AND booking_id = ? FOR UPDATE",
            requestId,
            bookingId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Reschedule request not found.");
    }
    var row = rows.get(0);
    if (!"PENDING".equals(row.get("status"))) {
      throw new AuthFailure(409, "This reschedule request was already handled.");
    }
    UUID requester = (UUID) row.get("requested_by");
    if (callerId.equals(requester)) {
      throw new AuthFailure(403, "Only the other participant can respond to this request.");
    }

    Instant proposedStart = ((Timestamp) row.get("proposed_starts_at")).toInstant();
    Instant proposedEnd = ((Timestamp) row.get("proposed_ends_at")).toInstant();
    UUID resultingBookingId = null;

    if ("ACCEPTED".equals(norm)) {
      var bookingLock =
          sql.queryForMap(
              "SELECT status, quotation_id, amount, currency, pricing_basis FROM bookings WHERE id = ? FOR UPDATE",
              bookingId);
      if (!"CONFIRMED".equals(bookingLock.get("status"))) {
        throw new AuthFailure(
            409, "Only confirmed upcoming bookings can be rescheduled to new dates.");
      }
      UUID oldQuotationId = (UUID) bookingLock.get("quotation_id");
      if (oldQuotationId == null) {
        throw new AuthFailure(409, "This booking cannot be automatically rebooked.");
      }
      ensureRescheduleAllowedByEscrow(bookingId);
      ensureNoCompetingWorkerOverlap(bookingId, proposedStart, proposedEnd);

      resultingBookingId =
          createLinkedRescheduledBooking(
              bookingId, oldQuotationId, proposedStart, proposedEnd, callerId, bookingLock);
    }

    sql.update(
        "UPDATE booking_reschedule_requests "
            + "SET status = ?, responded_by = ?, responded_at = now(), resulting_booking_id = ? "
            + "WHERE id = ?",
        norm,
        callerId,
        resultingBookingId,
        requestId);

    UUID targetRef = resultingBookingId != null ? resultingBookingId : bookingId;
    notifications.sendNotification(
        requester,
        "ACCEPTED".equals(norm) ? "New Dates Confirmed" : "Reschedule Declined",
        "Your reschedule request for '"
            + booking.requirementTitle()
            + "' was "
            + norm.toLowerCase()
            + (resultingBookingId != null ? ". A linked booking was created." : "."),
        resultingBookingId != null ? "BOOKING_UPDATED" : "BOOKING_UPDATE",
        targetRef);

    return listForBooking(callerId, bookingId).stream()
        .filter(r -> r.id().equals(requestId))
        .findFirst()
        .orElseThrow();
  }

  private UUID createLinkedRescheduledBooking(
      UUID oldBookingId,
      UUID oldQuotationId,
      Instant proposedStart,
      Instant proposedEnd,
      UUID actorId,
      java.util.Map<String, Object> bookingLock) {
    var oldQuote =
        sql.queryForMap(
            "SELECT requirement_id, worker_id, team_id, amount, currency, pricing_basis, worker_note "
                + "FROM quotations WHERE id = ?",
            oldQuotationId);
    UUID oldReqId = (UUID) oldQuote.get("requirement_id");
    UUID leadWorkerId = (UUID) oldQuote.get("worker_id");
    UUID teamId = (UUID) oldQuote.get("team_id");

    UUID newReqId = UUID.randomUUID();
    sql.update(
        "INSERT INTO labour_requirements("
            + "id, customer_id, category_id, title, description, worker_count, starts_at, ends_at, "
            + "city, district, state_code, site_location, status, location_source, location_state_id, location_city_id, budget"
            + ") SELECT ?, customer_id, category_id, title, description, worker_count, ?, ?, "
            + "city, district, state_code, site_location, 'CLOSED', location_source, location_state_id, location_city_id, budget "
            + "FROM labour_requirements WHERE id = ?",
        newReqId,
        Timestamp.from(proposedStart),
        Timestamp.from(proposedEnd),
        oldReqId);
    sql.update(
        "INSERT INTO requirement_skills(requirement_id, skill_id, trade_id) "
            + "SELECT ?, skill_id, trade_id FROM requirement_skills WHERE requirement_id = ? ON CONFLICT DO NOTHING",
        newReqId,
        oldReqId);

    long seconds = Math.max(1L, Duration.between(proposedStart, proposedEnd).getSeconds());
    int durationDays = (int) Math.max(1L, Math.min(3650L, (seconds + 86399L) / 86400L));

    UUID newQuoteId =
        sql.queryForObject(
            "INSERT INTO quotations("
                + "requirement_id, worker_id, team_id, amount, currency, pricing_basis, starts_at, duration_days, worker_note, status"
                + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACCEPTED') RETURNING id",
            UUID.class,
            newReqId,
            leadWorkerId,
            teamId,
            oldQuote.get("amount"),
            oldQuote.get("currency"),
            oldQuote.get("pricing_basis"),
            Timestamp.from(proposedStart),
            durationDays,
            oldQuote.get("worker_note"));

    if (teamId != null) {
      sql.update(
          "INSERT INTO quotation_member_splits(quotation_id, worker_id, split_bps, role_label) "
              + "SELECT ?, worker_id, split_bps, role_label FROM quotation_member_splits WHERE quotation_id = ?",
          newQuoteId,
          oldQuotationId);
    }

    // Cancel old booking cleanly preserving V7 immutability and V9 cancellation audit rules
    UUID newBookingId = UUID.randomUUID();
    sql.update(
        "UPDATE bookings SET status = 'CANCELLED', cancelled_by = ?, cancel_reason = ?, cancelled_at = now(), version = version + 1 "
            + "WHERE id = ? AND status = 'CONFIRMED'",
        actorId,
        "Rescheduled by mutual agreement to linked booking " + newBookingId,
        oldBookingId);

    BigDecimal amount =
        bookingLock.get("amount") != null
            ? (BigDecimal) bookingLock.get("amount")
            : (BigDecimal) oldQuote.get("amount");
    String currency =
        bookingLock.get("currency") != null
            ? (String) bookingLock.get("currency")
            : (String) oldQuote.get("currency");
    String pricingBasis =
        bookingLock.get("pricing_basis") != null
            ? (String) bookingLock.get("pricing_basis")
            : (String) oldQuote.get("pricing_basis");

    sql.update(
        "INSERT INTO bookings(id, quotation_id, amount, currency, pricing_basis, starts_at, ends_at, status) "
            + "VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')",
        newBookingId,
        newQuoteId,
        amount,
        currency,
        pricingBasis,
        Timestamp.from(proposedStart),
        Timestamp.from(proposedEnd));

    sql.update(
        "INSERT INTO booking_workers(booking_id, worker_id, starts_at, ends_at, reserved, split_bps, planned_amount_paise) "
            + "SELECT ?, bw.worker_id, b2.starts_at, b2.ends_at, false, bw.split_bps, bw.planned_amount_paise "
            + "FROM booking_workers bw CROSS JOIN bookings b2 "
            + "WHERE bw.booking_id = ? AND b2.id = ?",
        newBookingId,
        oldBookingId,
        newBookingId);

    WageGuaranteeService wg =
        wageGuaranteeProvider == null ? null : wageGuaranteeProvider.getIfAvailable();
    boolean awaitedPayment =
        wg != null
            && wg.isEnabled()
            && wg.handleMutualReschedule(oldBookingId, newBookingId, actorId);

    if (!awaitedPayment) {
      try {
        bookingService.transitionInternal(newBookingId, BookingState.CONFIRMED);
      } catch (DataIntegrityViolationException conflict) {
        throw new AuthFailure(
            409, "Worker already has an overlapping booking on the proposed dates.");
      }
    }
    return newBookingId;
  }

  private void ensureRescheduleAllowedByEscrow(UUID bookingId) {
    var contracts =
        sql.queryForList(
            "SELECT state, released_gross_paise FROM booking_payment_contracts WHERE booking_id = ? FOR UPDATE",
            bookingId);
    if (!contracts.isEmpty()) {
      String state = String.valueOf(contracts.getFirst().get("state"));
      long released = ((Number) contracts.getFirst().get("released_gross_paise")).longValue();
      if ("DISPUTED".equals(state) || released > 0L) {
        throw new AuthFailure(
            409,
            "Cannot reschedule a disputed or partially paid booking. Use daily attendance or contact support.");
      }
    }
  }

  private void ensureNoCompetingWorkerOverlap(
      UUID bookingId, Instant proposedStart, Instant proposedEnd) {
    Boolean conflict =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM booking_workers target_bw "
                + "JOIN booking_workers busy ON busy.worker_id = target_bw.worker_id "
                + "WHERE target_bw.booking_id = ? "
                + "AND busy.booking_id <> ? "
                + "AND busy.reserved = true "
                + "AND tstzrange(busy.starts_at, busy.ends_at, '[)') && tstzrange(?, ?, '[)')"
                + ")",
            Boolean.class,
            bookingId,
            bookingId,
            Timestamp.from(proposedStart),
            Timestamp.from(proposedEnd));
    if (Boolean.TRUE.equals(conflict)) {
      throw new AuthFailure(
          409, "Worker or crew member already has an overlapping booking during these dates.");
    }
  }
}
