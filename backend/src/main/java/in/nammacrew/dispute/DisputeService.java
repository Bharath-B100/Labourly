package in.nammacrew.dispute;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.dispute.DisputeDTOs.*;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.payment.PaymentDTOs.BookingPaymentView;
import in.nammacrew.payment.WageGuaranteeService;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Orchestrates Phase 2 Disputes and Rework Guarantee: dispute filing within configurable
 * post-completion windows, escrow freeze synchronization, worker counter-evidence & free-rework
 * offers, rolling 90-day abuse detection, SLA breach scanning, and unified admin settlement.
 */
@Service
public class DisputeService {

  private static final Set<String> VALID_REASONS =
      Set.of("INCOMPLETE_WORK", "QUALITY_ISSUE", "NO_SHOW", "DAMAGE", "OVERCHARGE", "OTHER");
  private static final Set<String> VALID_RESOLUTIONS =
      Set.of("FULL_RELEASE", "PARTIAL_SPLIT", "FULL_REFUND", "REWORK_AGREED");

  private record DisputePolicySnapshot(
      int postCompletionWindowDays,
      int workerRespondSlaHours,
      int adminResolveSlaHours,
      int abuseWindowDays,
      int abuseMaxDisputes) {}

  private final JdbcTemplate sql;
  private final FeatureFlagsProperties flags;
  private final WageGuaranteeService wageGuarantee;
  private final NotificationService notifications;
  private final TransactionTemplate newTx;

  public DisputeService(
      JdbcTemplate sql,
      FeatureFlagsProperties flags,
      WageGuaranteeService wageGuarantee,
      NotificationService notifications,
      PlatformTransactionManager txManager) {
    this.sql = sql;
    this.flags = flags;
    this.wageGuarantee = wageGuarantee;
    this.notifications = notifications;
    this.newTx = new TransactionTemplate(txManager);
    this.newTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  public boolean isEnabled() {
    return flags.getFeatures().isDisputesEnabled();
  }

  private void requireEnabled() {
    if (!isEnabled()) {
      throw new AuthFailure(404, "Disputes and Rework Guarantee is currently disabled.");
    }
  }

  private DisputePolicySnapshot loadPolicy() {
    var rows =
        sql.query(
            "SELECT post_completion_window_days, worker_respond_sla_hours, admin_resolve_sla_hours, "
                + "abuse_window_days, abuse_max_disputes FROM dispute_policies WHERE active = true ORDER BY created_at DESC LIMIT 1",
            (rs, n) ->
                new DisputePolicySnapshot(
                    rs.getInt("post_completion_window_days"),
                    rs.getInt("worker_respond_sla_hours"),
                    rs.getInt("admin_resolve_sla_hours"),
                    rs.getInt("abuse_window_days"),
                    rs.getInt("abuse_max_disputes")));
    return rows.isEmpty() ? new DisputePolicySnapshot(7, 24, 48, 90, 5) : rows.getFirst();
  }

  @Transactional
  public DisputeView openDispute(UUID callerId, UUID bookingId, OpenDisputeRequest req) {
    requireEnabled();
    if (req == null
        || req.reasonCode() == null
        || !VALID_REASONS.contains(req.reasonCode().trim().toUpperCase())) {
      throw new AuthFailure(400, "Valid dispute reasonCode is required.");
    }
    String description = req.description() == null ? "" : req.description().trim();
    if (description.length() < 10 || description.length() > 2000) {
      throw new AuthFailure(400, "Description must be between 10 and 2000 characters.");
    }
    String reasonCode = req.reasonCode().trim().toUpperCase();

    var bookingRows =
        sql.queryForList(
            "SELECT b.id, b.status, b.updated_at, lr.customer_id, q.worker_id, lr.title, "
                + "(SELECT MAX(blc.confirmed_at) FROM booking_lifecycle_confirmations blc "
                + " WHERE blc.booking_id = b.id AND blc.action = 'COMPLETE') AS completed_at "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE b.id = ?",
            bookingId);
    if (bookingRows.isEmpty()) {
      throw new AuthFailure(404, "Booking not found.");
    }
    var row = bookingRows.getFirst();
    UUID customerId = (UUID) row.get("customer_id");
    UUID workerId = (UUID) row.get("worker_id");
    String bookingStatus = String.valueOf(row.get("status"));

    if (!callerId.equals(customerId)) {
      if (callerId.equals(workerId)) {
        throw new AuthFailure(403, "Only the hiring customer can open a work dispute.");
      }
      throw new AuthFailure(403, "You are not authorized to open a dispute on this booking.");
    }

    if (!"CONFIRMED".equals(bookingStatus)
        && !"IN_PROGRESS".equals(bookingStatus)
        && !"COMPLETED".equals(bookingStatus)) {
      throw new AuthFailure(
          409, "Disputes can only be opened on CONFIRMED, IN_PROGRESS, or COMPLETED bookings.");
    }

    DisputePolicySnapshot policy = loadPolicy();
    if ("COMPLETED".equals(bookingStatus)) {
      Timestamp ts = (Timestamp) row.get("completed_at");
      if (ts == null) {
        ts = (Timestamp) row.get("updated_at");
      }
      Instant completedAt = ts.toInstant();
      if (Instant.now()
          .isAfter(completedAt.plus(policy.postCompletionWindowDays(), ChronoUnit.DAYS))) {
        throw new AuthFailure(
            409,
            "Dispute window expired ("
                + policy.postCompletionWindowDays()
                + " days after completion).");
      }
    }

    Integer existingCount =
        sql.queryForObject(
            "SELECT COUNT(*) FROM booking_disputes WHERE booking_id = ?", Integer.class, bookingId);
    if (existingCount != null && existingCount > 0) {
      throw new AuthFailure(409, "A dispute already exists for this booking.");
    }

    enforceAbuseThreshold(customerId, policy);

    // Acquire contract lock first (same lock order as WageGuaranteeService) to guarantee
    // concurrent auto-release cannot pay out held wages once a dispute is opened.
    UUID contractId = wageGuarantee.freezeForDispute(bookingId);

    Instant now = Instant.now();
    Instant respondBy = now.plus(policy.workerRespondSlaHours(), ChronoUnit.HOURS);
    Instant resolveBy = now.plus(policy.adminResolveSlaHours(), ChronoUnit.HOURS);

    UUID disputeId =
        sql.queryForObject(
            "INSERT INTO booking_disputes("
                + "booking_id, contract_id, opened_by, respondent_id, reason_code, description, "
                + "status, sla_respond_by, sla_resolve_by"
                + ") VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?) RETURNING id",
            UUID.class,
            bookingId,
            contractId,
            customerId,
            workerId,
            reasonCode,
            description,
            Timestamp.from(respondBy),
            Timestamp.from(resolveBy));

    attachMediaEvidence(disputeId, customerId, req.mediaIds(), null);

    notifyParticipant(
        workerId,
        "Work Dispute Opened — Respond Within 24h",
        "Customer raised a " + reasonCode + " issue on your booking. Remaining escrow is paused.",
        "DISPUTE_OPENED",
        disputeId);

    return getDisputeById(customerId, disputeId);
  }

  private void enforceAbuseThreshold(UUID customerId, DisputePolicySnapshot policy) {
    Boolean blocked =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM user_abuse_flags WHERE user_id = ? AND flag_type = 'DISPUTE_BLOCK' AND active = true)",
            Boolean.class,
            customerId);
    if (Boolean.TRUE.equals(blocked)) {
      throw new AuthFailure(
          403, "Dispute creation is restricted on this account due to prior abuse flags.");
    }

    Instant cutoff = Instant.now().minus(policy.abuseWindowDays(), ChronoUnit.DAYS);
    Integer recentDisputes =
        sql.queryForObject(
            "SELECT COUNT(*) FROM booking_disputes WHERE opened_by = ? AND created_at >= ?",
            Integer.class,
            customerId,
            Timestamp.from(cutoff));
    if (recentDisputes != null && recentDisputes >= policy.abuseMaxDisputes()) {
      newTx.executeWithoutResult(
          st ->
              sql.update(
                  "INSERT INTO user_abuse_flags(user_id, flag_type, note, active) VALUES (?, 'FREQUENT_DISPUTES', ?, true)",
                  customerId,
                  "Exceeded "
                      + policy.abuseMaxDisputes()
                      + " disputes within "
                      + policy.abuseWindowDays()
                      + " days"));
      throw new AuthFailure(
          429,
          "Maximum dispute limit ("
              + policy.abuseMaxDisputes()
              + " in "
              + policy.abuseWindowDays()
              + " days) reached. Contact Labourly Support.");
    }
  }

  @Transactional
  public DisputeView respondToDispute(
      UUID workerId, UUID disputeId, WorkerRespondDisputeRequest req) {
    requireEnabled();
    var row = lockDisputeRow(disputeId);
    UUID respondentId = (UUID) row.get("respondent_id");
    UUID openedBy = (UUID) row.get("opened_by");
    if (!workerId.equals(respondentId)) {
      throw new AuthFailure(403, "Only the assigned worker can respond to this dispute.");
    }
    DisputeState current = DisputeState.valueOf(String.valueOf(row.get("status")));
    if (current == DisputeState.UNDER_REVIEW || current == DisputeState.RESOLVED) {
      throw new AuthFailure(
          409, "Cannot submit worker response in dispute state " + current.name() + ".");
    }
    String note = req == null || req.responseNote() == null ? "" : req.responseNote().trim();
    boolean offerRework = req != null && req.offerFreeRework();
    if (note.length() < 5 && !offerRework) {
      throw new AuthFailure(400, "Provide a response explanation or offer free rework.");
    }
    String finalNote = note.isEmpty() ? "Worker offered free rework visit." : note;

    sql.update(
        "UPDATE booking_disputes SET "
            + "worker_response_note = ?, rework_offered = ?, rework_proposed_at = ?, "
            + "status = 'WORKER_RESPONDED', version = version + 1 "
            + "WHERE id = ?",
        finalNote,
        offerRework,
        req != null && req.reworkProposedAt() != null
            ? Timestamp.from(req.reworkProposedAt())
            : null,
        disputeId);

    if (req != null) {
      attachMediaEvidence(disputeId, workerId, req.mediaIds(), null);
    }

    notifyParticipant(
        openedBy,
        offerRework ? "Worker Offered Free Rework" : "Worker Responded to Dispute",
        offerRework
            ? "The worker proposed a free rework visit and submitted counter-evidence."
            : "The worker submitted evidence on your dispute.",
        "DISPUTE_RESPONDED",
        disputeId);

    return getDisputeById(workerId, disputeId);
  }

  @Transactional
  public DisputeView addEvidence(UUID callerId, UUID disputeId, AddEvidenceRequest req) {
    requireEnabled();
    var row = lockDisputeRow(disputeId);
    UUID openedBy = (UUID) row.get("opened_by");
    UUID respondentId = (UUID) row.get("respondent_id");
    if (!callerId.equals(openedBy) && !callerId.equals(respondentId)) {
      throw new AuthFailure(403, "Only dispute participants can upload evidence.");
    }
    DisputeState current = DisputeState.valueOf(String.valueOf(row.get("status")));
    if (current == DisputeState.RESOLVED) {
      throw new AuthFailure(409, "Cannot attach evidence to a resolved dispute.");
    }
    if (req == null
        || (req.mediaId() == null && (req.note() == null || req.note().trim().isEmpty()))) {
      throw new AuthFailure(400, "Provide a mediaId or evidence note.");
    }
    if (req.mediaId() != null) {
      validateOwnedMedia(req.mediaId(), callerId);
    }
    sql.update(
        "INSERT INTO dispute_evidence(dispute_id, submitted_by, media_id, note) VALUES (?, ?, ?, ?)",
        disputeId,
        callerId,
        req.mediaId(),
        req.note() == null ? null : req.note().trim());
    return getDisputeById(callerId, disputeId);
  }

  @Transactional(readOnly = true)
  public DisputeView getDisputeById(UUID callerId, UUID disputeId) {
    requireEnabled();
    var rows = sql.queryForList("SELECT * FROM booking_disputes WHERE id = ?", disputeId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Dispute not found.");
    }
    var row = rows.getFirst();
    UUID bookingId = (UUID) row.get("booking_id");
    verifyCanViewDispute(
        callerId, (UUID) row.get("opened_by"), (UUID) row.get("respondent_id"), bookingId);
    return toDisputeView(row);
  }

  @Transactional(readOnly = true)
  public DisputeView getDisputeByBookingId(UUID callerId, UUID bookingId) {
    requireEnabled();
    var bookingRows =
        sql.queryForList(
            "SELECT lr.customer_id, q.worker_id "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE b.id = ?",
            bookingId);
    if (bookingRows.isEmpty()) {
      throw new AuthFailure(404, "Booking not found.");
    }
    verifyCanViewDispute(
        callerId,
        (UUID) bookingRows.getFirst().get("customer_id"),
        (UUID) bookingRows.getFirst().get("worker_id"),
        bookingId);

    var rows = sql.queryForList("SELECT * FROM booking_disputes WHERE booking_id = ?", bookingId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "No dispute exists for this booking.");
    }
    return toDisputeView(rows.getFirst());
  }

  @Transactional(readOnly = true)
  public List<DisputeSummaryView> listAdminDisputes() {
    Instant now = Instant.now();
    return sql.query(
        "SELECT d.id, d.booking_id, lr.title AS req_title, "
            + "cu.display_name AS opener_name, wu.display_name AS respondent_name, "
            + "d.reason_code, d.status, d.rework_offered, d.resolution_type, "
            + "COALESCE(c.funded_paise - c.released_gross_paise - c.refunded_paise, 0) AS remaining_held_paise, "
            + "d.sla_respond_by, d.sla_resolve_by, d.created_at "
            + "FROM booking_disputes d "
            + "JOIN bookings b ON b.id = d.booking_id "
            + "JOIN quotations q ON q.id = b.quotation_id "
            + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
            + "JOIN users cu ON cu.id = d.opened_by "
            + "JOIN users wu ON wu.id = d.respondent_id "
            + "LEFT JOIN booking_payment_contracts c ON c.id = d.contract_id "
            + "ORDER BY (CASE WHEN d.status = 'RESOLVED' THEN 1 ELSE 0 END) ASC, d.created_at DESC LIMIT 100",
        (rs, n) -> {
          Instant respondBy = rs.getTimestamp("sla_respond_by").toInstant();
          Instant resolveBy = rs.getTimestamp("sla_resolve_by").toInstant();
          String st = rs.getString("status");
          return new DisputeSummaryView(
              UUID.fromString(rs.getString("id")),
              UUID.fromString(rs.getString("booking_id")),
              rs.getString("req_title"),
              rs.getString("opener_name"),
              rs.getString("respondent_name"),
              rs.getString("reason_code"),
              st,
              rs.getBoolean("rework_offered"),
              rs.getString("resolution_type"),
              Math.max(0L, rs.getLong("remaining_held_paise")),
              respondBy,
              resolveBy,
              "OPEN".equals(st) && now.isAfter(respondBy),
              !"RESOLVED".equals(st) && now.isAfter(resolveBy),
              rs.getTimestamp("created_at").toInstant());
        });
  }

  @Transactional
  public AdminDisputeDossierView markUnderReview(UUID adminId, UUID disputeId) {
    var row = lockDisputeRow(disputeId);
    DisputeState current = DisputeState.valueOf(String.valueOf(row.get("status")));
    if (!current.canTransitionTo(DisputeState.UNDER_REVIEW)) {
      throw new AuthFailure(
          409, "Cannot move dispute to UNDER_REVIEW from " + current.name() + ".");
    }
    sql.update(
        "UPDATE booking_disputes SET status = 'UNDER_REVIEW', version = version + 1 WHERE id = ?",
        disputeId);
    return getAdminDossier(disputeId);
  }

  @Transactional(readOnly = true)
  public AdminDisputeDossierView getAdminDossier(UUID disputeId) {
    var dRows = sql.queryForList("SELECT * FROM booking_disputes WHERE id = ?", disputeId);
    if (dRows.isEmpty()) {
      throw new AuthFailure(404, "Dispute not found.");
    }
    DisputeView dispute = toDisputeView(dRows.getFirst());
    UUID bookingId = dispute.bookingId();

    var bookingMeta =
        sql.queryForMap(
            "SELECT lr.title, lr.city, lr.district, b.status, b.pricing_basis, b.amount, b.starts_at, b.ends_at "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE b.id = ?",
            bookingId);

    BookingPaymentView payment = wageGuarantee.getAdminBookingPaymentOrNull(bookingId);

    List<AttendanceSnapshotView> attendance =
        sql.query(
            "SELECT a.id, a.work_date::text AS work_date, a.status, u.display_name AS marked_by_name, a.confirmed_at, a.note "
                + "FROM booking_attendance_logs a JOIN users u ON u.id = a.marked_by "
                + "WHERE a.booking_id = ? ORDER BY a.work_date ASC",
            (rs, n) -> {
              Timestamp conf = rs.getTimestamp("confirmed_at");
              return new AttendanceSnapshotView(
                  UUID.fromString(rs.getString("id")),
                  rs.getString("work_date"),
                  rs.getString("status"),
                  rs.getString("marked_by_name"),
                  conf == null ? null : conf.toInstant(),
                  rs.getString("note"));
            },
            bookingId);

    List<ChatMessageSnapshotView> chat =
        sql.query(
            "SELECT m.id, m.sender_id, u.display_name AS sender_name, "
                + "CASE WHEN m.sender_id = ct.customer_id THEN 'CUSTOMER' ELSE 'WORKER' END AS sender_role, "
                + "m.body, m.sent_at "
                + "FROM chat_messages m "
                + "JOIN chat_threads ct ON ct.id = m.thread_id "
                + "JOIN users u ON u.id = m.sender_id "
                + "WHERE ct.booking_id = ? ORDER BY m.sent_at ASC LIMIT 200",
            (rs, n) ->
                new ChatMessageSnapshotView(
                    UUID.fromString(rs.getString("id")),
                    UUID.fromString(rs.getString("sender_id")),
                    rs.getString("sender_name"),
                    rs.getString("sender_role"),
                    rs.getString("body"),
                    rs.getTimestamp("sent_at").toInstant()),
            bookingId);

    Instant cutoff90 = Instant.now().minus(90, ChronoUnit.DAYS);
    Integer customer90 =
        sql.queryForObject(
            "SELECT COUNT(*) FROM booking_disputes WHERE opened_by = ? AND created_at >= ?",
            Integer.class,
            dispute.openedBy(),
            Timestamp.from(cutoff90));
    Integer worker90 =
        sql.queryForObject(
            "SELECT COUNT(*) FROM booking_disputes WHERE respondent_id = ? AND created_at >= ?",
            Integer.class,
            dispute.respondentId(),
            Timestamp.from(cutoff90));

    List<AbuseFlagView> abuseFlags =
        sql.query(
            "SELECT f.id, f.user_id, u.display_name AS user_name, f.flag_type, f.note, f.active, f.created_at "
                + "FROM user_abuse_flags f JOIN users u ON u.id = f.user_id "
                + "WHERE f.user_id IN (?, ?) ORDER BY f.created_at DESC LIMIT 50",
            (rs, n) ->
                new AbuseFlagView(
                    UUID.fromString(rs.getString("id")),
                    UUID.fromString(rs.getString("user_id")),
                    rs.getString("user_name"),
                    rs.getString("flag_type"),
                    rs.getString("note"),
                    rs.getBoolean("active"),
                    rs.getTimestamp("created_at").toInstant()),
            dispute.openedBy(),
            dispute.respondentId());

    return new AdminDisputeDossierView(
        dispute,
        String.valueOf(bookingMeta.get("title")),
        (String) bookingMeta.get("city"),
        (String) bookingMeta.get("district"),
        String.valueOf(bookingMeta.get("status")),
        String.valueOf(bookingMeta.get("pricing_basis")),
        (BigDecimal) bookingMeta.get("amount"),
        ((Timestamp) bookingMeta.get("starts_at")).toInstant(),
        ((Timestamp) bookingMeta.get("ends_at")).toInstant(),
        payment,
        attendance,
        chat,
        customer90 == null ? 0 : customer90,
        worker90 == null ? 0 : worker90,
        abuseFlags);
  }

  @Transactional
  public AdminDisputeDossierView resolveDispute(
      UUID adminId, UUID disputeId, AdminResolveDisputeRequest req) {
    if (req == null
        || req.resolutionType() == null
        || !VALID_RESOLUTIONS.contains(req.resolutionType().trim().toUpperCase())) {
      throw new AuthFailure(400, "Valid resolutionType is required.");
    }
    String resType = req.resolutionType().trim().toUpperCase();
    String note = req.resolutionNote() == null ? "" : req.resolutionNote().trim();
    if (note.length() < 5 || note.length() > 1000) {
      throw new AuthFailure(400, "Mandatory resolution note (min 5 characters) is required.");
    }

    var row = lockDisputeRow(disputeId);
    DisputeState current = DisputeState.valueOf(String.valueOf(row.get("status")));
    if (!current.canTransitionTo(DisputeState.RESOLVED)) {
      throw new AuthFailure(409, "Dispute is already resolved.");
    }

    UUID bookingId = (UUID) row.get("booking_id");
    UUID customerId = (UUID) row.get("opened_by");
    UUID workerId = (UUID) row.get("respondent_id");

    wageGuarantee.settleDisputeEscrow(
        bookingId, adminId, resType, req.workerReleasePaise(), req.customerRefundPaise(), note);

    BookingPaymentView afterPayment = wageGuarantee.getAdminBookingPaymentOrNull(bookingId);
    long finalWorkerRelease =
        "FULL_RELEASE".equals(resType) && afterPayment != null
            ? Math.max(req.workerReleasePaise(), afterPayment.releasedGrossPaise())
            : req.workerReleasePaise();
    long finalCustomerRefund =
        "FULL_REFUND".equals(resType) && afterPayment != null
            ? Math.max(req.customerRefundPaise(), afterPayment.refundedPaise())
            : req.customerRefundPaise();

    sql.update(
        "UPDATE booking_disputes SET "
            + "status = 'RESOLVED', resolution_type = ?, resolution_note = ?, "
            + "worker_release_paise = ?, customer_refund_paise = ?, "
            + "resolved_by = ?, resolved_at = now(), version = version + 1 "
            + "WHERE id = ?",
        resType,
        note,
        Math.max(0L, finalWorkerRelease),
        Math.max(0L, finalCustomerRefund),
        adminId,
        disputeId);

    String abuseNote =
        req.abuseNote() != null && !req.abuseNote().isBlank()
            ? req.abuseNote().trim()
            : "Flagged during dispute resolution (" + resType + ")";
    if (req.flagCustomerAbuse()) {
      sql.update(
          "INSERT INTO user_abuse_flags(user_id, dispute_id, flag_type, note, active, flagged_by) "
              + "VALUES (?, ?, 'FRIVOLOUS_CLAIM', ?, true, ?)",
          customerId,
          disputeId,
          abuseNote,
          adminId);
    }
    if (req.flagWorkerAbuse()) {
      sql.update(
          "INSERT INTO user_abuse_flags(user_id, dispute_id, flag_type, note, active, flagged_by) "
              + "VALUES (?, ?, 'MANUAL_REVIEW', ?, true, ?)",
          workerId,
          disputeId,
          abuseNote,
          adminId);
    }

    notifyParticipant(
        customerId,
        "Dispute Resolved (" + resType.replace('_', ' ') + ")",
        note,
        "DISPUTE_RESOLVED",
        disputeId);
    notifyParticipant(
        workerId,
        "Dispute Resolved (" + resType.replace('_', ' ') + ")",
        note,
        "DISPUTE_RESOLVED",
        disputeId);

    return getAdminDossier(disputeId);
  }

  public int runSlaMonitorSweep() {
    if (!isEnabled()) {
      return 0;
    }
    List<java.util.Map<String, Object>> overdueRows =
        sql.queryForList(
            "SELECT id, booking_id, opened_by, respondent_id, status, sla_respond_by, sla_resolve_by "
                + "FROM booking_disputes "
                + "WHERE status <> 'RESOLVED' AND sla_breached_notified_at IS NULL "
                + "AND ((status = 'OPEN' AND sla_respond_by < now()) OR sla_resolve_by < now()) "
                + "ORDER BY created_at ASC LIMIT 100");
    int count = 0;
    Instant now = Instant.now();
    for (var row : overdueRows) {
      UUID disputeId = (UUID) row.get("id");
      UUID openedBy = (UUID) row.get("opened_by");
      UUID respondentId = (UUID) row.get("respondent_id");
      String status = String.valueOf(row.get("status"));
      Instant respondBy = ((Timestamp) row.get("sla_respond_by")).toInstant();

      newTx.executeWithoutResult(
          st -> {
            int updated =
                sql.update(
                    "UPDATE booking_disputes SET sla_breached_notified_at = now(), version = version + 1 "
                        + "WHERE id = ? AND sla_breached_notified_at IS NULL",
                    disputeId);
            if (updated == 0) {
              return;
            }
            if ("OPEN".equals(status) && now.isAfter(respondBy)) {
              sql.update(
                  "INSERT INTO user_abuse_flags(user_id, dispute_id, flag_type, note, active) "
                      + "VALUES (?, ?, 'NON_RESPONSE', 'Worker missed 24h dispute response SLA', true)",
                  respondentId,
                  disputeId);
              notifyParticipant(
                  respondentId,
                  "Urgent: Dispute Response Overdue",
                  "Please respond with site photos or a rework offer now so ops can resolve this case.",
                  "DISPUTE_SLA_OVERDUE",
                  disputeId);
            } else {
              notifyParticipant(
                  openedBy,
                  "Dispute Review Escalated",
                  "Your dispute exceeded target resolution SLA and has been prioritized for review.",
                  "DISPUTE_SLA_OVERDUE",
                  disputeId);
            }
          });
      count++;
    }
    return count;
  }

  private java.util.Map<String, Object> lockDisputeRow(UUID disputeId) {
    var rows =
        sql.queryForList("SELECT * FROM booking_disputes WHERE id = ? FOR UPDATE", disputeId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Dispute not found.");
    }
    return rows.getFirst();
  }

  private void verifyCanViewDispute(
      UUID callerId, UUID openerId, UUID respondentId, UUID bookingId) {
    if (callerId.equals(openerId) || callerId.equals(respondentId)) {
      return;
    }
    if (bookingId != null) {
      Boolean crewMember =
          sql.queryForObject(
              "SELECT EXISTS(SELECT 1 FROM booking_workers WHERE booking_id = ? AND worker_id = ?)",
              Boolean.class,
              bookingId,
              callerId);
      if (Boolean.TRUE.equals(crewMember)) {
        return;
      }
    }
    Boolean isAdmin =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id = ? AND role_code = 'ADMIN')",
            Boolean.class,
            callerId);
    if (!Boolean.TRUE.equals(isAdmin)) {
      throw new AuthFailure(403, "You are not authorized to inspect this dispute.");
    }
  }

  private void attachMediaEvidence(
      UUID disputeId, UUID submitterId, List<UUID> mediaIds, String note) {
    if (mediaIds == null || mediaIds.isEmpty()) {
      return;
    }
    for (UUID mediaId : mediaIds) {
      if (mediaId == null) continue;
      validateOwnedMedia(mediaId, submitterId);
      sql.update(
          "INSERT INTO dispute_evidence(dispute_id, submitted_by, media_id, note) VALUES (?, ?, ?, ?)",
          disputeId,
          submitterId,
          mediaId,
          note);
    }
  }

  private void validateOwnedMedia(UUID mediaId, UUID callerId) {
    var rows =
        sql.queryForList("SELECT owner_id, entity_type FROM media_assets WHERE id = ?", mediaId);
    if (rows.isEmpty()) {
      throw new AuthFailure(400, "Referenced media asset was not found.");
    }
    UUID ownerId = (UUID) rows.getFirst().get("owner_id");
    if (!callerId.equals(ownerId)) {
      throw new AuthFailure(403, "You can only attach media uploaded by your own account.");
    }
    String entityType = String.valueOf(rows.getFirst().get("entity_type"));
    if (!"DISPUTE_EVIDENCE".equals(entityType)) {
      throw new AuthFailure(400, "Dispute evidence must be uploaded with type DISPUTE_EVIDENCE.");
    }
  }

  private DisputeView toDisputeView(java.util.Map<String, Object> row) {
    UUID disputeId = (UUID) row.get("id");
    UUID openedBy = (UUID) row.get("opened_by");
    UUID respondentId = (UUID) row.get("respondent_id");
    String openerName = lookupDisplayName(openedBy);
    String respondentName = lookupDisplayName(respondentId);

    List<EvidenceItemView> evidence =
        sql.query(
            "SELECT e.id, e.submitted_by, u.display_name AS submitted_name, "
                + "CASE WHEN e.submitted_by = ? THEN 'CUSTOMER' WHEN e.submitted_by = ? THEN 'WORKER' ELSE 'ADMIN' END AS role_label, "
                + "e.media_id, e.note, e.created_at "
                + "FROM dispute_evidence e JOIN users u ON u.id = e.submitted_by "
                + "WHERE e.dispute_id = ? ORDER BY e.created_at ASC",
            (rs, n) -> mapEvidenceRow(rs),
            openedBy,
            respondentId,
            disputeId);

    Instant now = Instant.now();
    String status = String.valueOf(row.get("status"));
    Instant respondBy = ((Timestamp) row.get("sla_respond_by")).toInstant();
    Instant resolveBy = ((Timestamp) row.get("sla_resolve_by")).toInstant();
    Timestamp reworkTs = (Timestamp) row.get("rework_proposed_at");
    Timestamp resolvedTs = (Timestamp) row.get("resolved_at");

    return new DisputeView(
        disputeId,
        (UUID) row.get("booking_id"),
        (UUID) row.get("contract_id"),
        openedBy,
        openerName,
        respondentId,
        respondentName,
        String.valueOf(row.get("reason_code")),
        String.valueOf(row.get("description")),
        status,
        (String) row.get("worker_response_note"),
        Boolean.TRUE.equals(row.get("rework_offered")),
        reworkTs == null ? null : reworkTs.toInstant(),
        (String) row.get("resolution_type"),
        (String) row.get("resolution_note"),
        ((Number) row.get("worker_release_paise")).longValue(),
        ((Number) row.get("customer_refund_paise")).longValue(),
        respondBy,
        resolveBy,
        "OPEN".equals(status) && now.isAfter(respondBy),
        !"RESOLVED".equals(status) && now.isAfter(resolveBy),
        (UUID) row.get("resolved_by"),
        resolvedTs == null ? null : resolvedTs.toInstant(),
        ((Timestamp) row.get("created_at")).toInstant(),
        evidence);
  }

  private EvidenceItemView mapEvidenceRow(ResultSet rs) throws SQLException {
    String mediaStr = rs.getString("media_id");
    UUID mediaId = mediaStr == null ? null : UUID.fromString(mediaStr);
    return new EvidenceItemView(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("submitted_by")),
        rs.getString("submitted_name"),
        rs.getString("role_label"),
        mediaId,
        mediaId == null ? null : "/api/v1/media/" + mediaId,
        rs.getString("note"),
        rs.getTimestamp("created_at").toInstant());
  }

  private String lookupDisplayName(UUID userId) {
    List<String> names =
        sql.queryForList("SELECT display_name FROM users WHERE id = ?", String.class, userId);
    return names.isEmpty() || names.getFirst() == null ? "Labourly User" : names.getFirst();
  }

  private void notifyParticipant(
      UUID userId, String title, String body, String type, UUID referenceId) {
    try {
      notifications.sendNotification(userId, title, body, type, referenceId);
    } catch (Exception ignored) {
    }
  }
}
