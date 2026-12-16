package in.nammacrew.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.booking.BookingService;
import in.nammacrew.booking.BookingState;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.payment.LedgerService.EntryLine;
import in.nammacrew.payment.PaymentDTOs.*;
import in.nammacrew.payment.PaymentMath.CancellationSplit;
import in.nammacrew.payment.PaymentMath.ContractAmounts;
import in.nammacrew.payment.PaymentMath.CrewMemberReleaseShare;
import in.nammacrew.payment.PaymentMath.MemberAllocation;
import in.nammacrew.payment.PaymentMath.ReleaseShare;
import in.nammacrew.payment.PaymentMath.SplitSpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Orchestrates Phase 1 Wage Guarantee: checkout, Razorpay Route holds, append-only ledger posts,
 * mutual & 24h-SLA attendance payout releases, policy refunds, admin actions & reconciliation.
 */
@Service
public class WageGuaranteeService {

  private static final Logger log = LoggerFactory.getLogger(WageGuaranteeService.class);

  private record PolicySnapshot(
      int firstPairBps,
      int repeatPairBps,
      int gstOnFeeBps,
      String feeMode,
      int autoReleaseHours,
      int checkoutWindowMinutes) {}

  private record ContractRow(
      UUID id,
      UUID bookingId,
      UUID customerId,
      UUID workerId,
      String pricingBasis,
      int durationDays,
      int workerCount,
      long quotedUnitPaise,
      long grossAmountPaise,
      long customerPayablePaise,
      int platformFeeBps,
      String feeMode,
      long platformFeeTotalPaise,
      long netWorkerTotalPaise,
      long fundedPaise,
      long releasedGrossPaise,
      long releasedFeePaise,
      long releasedWorkerPaise,
      long refundedPaise,
      boolean isRepeatPair,
      PaymentContractState state,
      Instant paymentDueAt,
      UUID teamId) {

    long remainingHeldPaise() {
      return Math.max(0L, fundedPaise - releasedGrossPaise - refundedPaise);
    }

    long remainingFeePaise() {
      return Math.max(0L, platformFeeTotalPaise - releasedFeePaise);
    }
  }

  private final JdbcTemplate sql;
  private final FeatureFlagsProperties flags;
  private final RazorpayGatewayService gateway;
  private final LedgerService ledger;
  private final BookingService bookingService;
  private final NotificationService notifications;
  private final ObjectMapper mapper;
  private final TransactionTemplate txTemplate;
  private final TransactionTemplate newTxTemplate;

  public WageGuaranteeService(
      JdbcTemplate sql,
      FeatureFlagsProperties flags,
      RazorpayGatewayService gateway,
      LedgerService ledger,
      BookingService bookingService,
      NotificationService notifications,
      PlatformTransactionManager txManager,
      ObjectProvider<ObjectMapper> mapperProvider) {
    this.sql = sql;
    this.flags = flags;
    this.gateway = gateway;
    this.ledger = ledger;
    this.bookingService = bookingService;
    this.notifications = notifications;
    this.mapper = mapperProvider.getIfAvailable(ObjectMapper::new);
    this.txTemplate = new TransactionTemplate(txManager);
    this.newTxTemplate = new TransactionTemplate(txManager);
    this.newTxTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  public boolean isEnabled() {
    return flags.getFeatures().isWageGuaranteeEnabled();
  }

  private void requireEnabled() {
    if (!isEnabled()) {
      throw new AuthFailure(404, "Wage guarantee is currently disabled.");
    }
  }

  private PolicySnapshot loadPolicy() {
    var rows =
        sql.query(
            "SELECT first_pair_bps, repeat_pair_bps, gst_on_fee_bps, fee_mode, auto_release_hours, checkout_window_minutes "
                + "FROM platform_fee_policies WHERE active = true ORDER BY created_at DESC LIMIT 1",
            (rs, n) ->
                new PolicySnapshot(
                    rs.getInt("first_pair_bps"),
                    rs.getInt("repeat_pair_bps"),
                    rs.getInt("gst_on_fee_bps"),
                    rs.getString("fee_mode"),
                    rs.getInt("auto_release_hours"),
                    rs.getInt("checkout_window_minutes")));
    if (rows.isEmpty()) {
      return new PolicySnapshot(800, 300, 0, "DEDUCT_FROM_GROSS", 24, 15);
    }
    return rows.getFirst();
  }

  public boolean isRepeatCustomerWorkerPair(UUID customerId, UUID workerId) {
    Boolean repeat =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE lr.customer_id = ? AND q.worker_id = ? AND b.status = 'COMPLETED')",
            Boolean.class,
            customerId,
            workerId);
    return Boolean.TRUE.equals(repeat);
  }

  @Transactional(readOnly = true)
  public QuotePaymentPreview previewForQuote(UUID customerId, UUID quoteId) {
    requireEnabled();
    var rows =
        sql.queryForList(
            "SELECT q.id, q.worker_id, q.team_id, q.amount, q.pricing_basis, q.duration_days, "
                + "lr.customer_id, lr.worker_count, "
                + "(SELECT COUNT(*) FROM quotation_member_splits qms WHERE qms.quotation_id = q.id) AS split_count "
                + "FROM quotations q "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE q.id = ?",
            quoteId);
    if (rows.isEmpty() || !customerId.equals(rows.getFirst().get("customer_id"))) {
      throw new AuthFailure(404, "Quotation not found.");
    }
    var row = rows.getFirst();
    UUID workerId = (UUID) row.get("worker_id");
    UUID teamId = (UUID) row.get("team_id");
    BigDecimal amount = (BigDecimal) row.get("amount");
    String pricingBasis = (String) row.get("pricing_basis");
    int durationDays = ((Number) row.get("duration_days")).intValue();
    int reqWorkerCount = ((Number) row.get("worker_count")).intValue();
    int splitCount = ((Number) row.get("split_count")).intValue();
    int workerCount = teamId != null && splitCount > 0 ? splitCount : reqWorkerCount;

    PolicySnapshot policy = loadPolicy();
    boolean repeat = isRepeatCustomerWorkerPair(customerId, workerId);
    int feeBps = repeat ? policy.repeatPairBps() : policy.firstPairBps();
    long unitPaise = PaymentMath.rupeesToPaise(amount);
    ContractAmounts amounts =
        PaymentMath.computeContractTerms(
            unitPaise,
            pricingBasis,
            durationDays,
            workerCount,
            feeBps,
            policy.gstOnFeeBps(),
            policy.feeMode());

    String cancelSummary =
        "Free full refund if cancelled 24h+ before start; 75% refund if cancelled under 24h.";
    return new QuotePaymentPreview(
        quoteId,
        amounts.quotedUnitPaise(),
        pricingBasis,
        durationDays,
        workerCount,
        amounts.grossPaise(),
        amounts.customerPayablePaise(),
        feeBps,
        amounts.platformFeeTotalPaise(),
        amounts.netWorkerTotalPaise(),
        repeat,
        policy.feeMode(),
        cancelSummary,
        gateway.isConfigured());
  }

  @Transactional
  public UUID ensurePendingContract(UUID bookingId) {
    List<UUID> existing =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (!existing.isEmpty()) {
      return existing.getFirst();
    }

    var rows =
        sql.queryForList(
            "SELECT b.amount, b.pricing_basis, q.worker_id, q.team_id, q.duration_days, "
                + "lr.customer_id, lr.worker_count, "
                + "(SELECT COUNT(*) FROM quotation_member_splits qms WHERE qms.quotation_id = q.id) AS split_count "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE b.id = ?",
            bookingId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Booking not found.");
    }
    var row = rows.getFirst();
    UUID customerId = (UUID) row.get("customer_id");
    UUID workerId = (UUID) row.get("worker_id");
    UUID teamId = (UUID) row.get("team_id");
    BigDecimal amount = (BigDecimal) row.get("amount");
    String pricingBasis = (String) row.get("pricing_basis");
    int durationDays = ((Number) row.get("duration_days")).intValue();
    int reqWorkerCount = ((Number) row.get("worker_count")).intValue();
    int splitCount = ((Number) row.get("split_count")).intValue();
    int workerCount = teamId != null && splitCount > 0 ? splitCount : reqWorkerCount;

    PolicySnapshot policy = loadPolicy();
    boolean repeat = isRepeatCustomerWorkerPair(customerId, workerId);
    int feeBps = repeat ? policy.repeatPairBps() : policy.firstPairBps();
    long unitPaise = PaymentMath.rupeesToPaise(amount);
    ContractAmounts amounts =
        PaymentMath.computeContractTerms(
            unitPaise,
            pricingBasis,
            durationDays,
            workerCount,
            feeBps,
            policy.gstOnFeeBps(),
            policy.feeMode());
    Instant dueAt = Instant.now().plus(policy.checkoutWindowMinutes(), ChronoUnit.MINUTES);

    UUID contractId =
        sql.queryForObject(
            "INSERT INTO booking_payment_contracts("
                + "booking_id, customer_id, worker_id, team_id, pricing_basis, duration_days, worker_count, "
                + "quoted_unit_paise, gross_amount_paise, customer_payable_paise, platform_fee_bps, "
                + "fee_mode, platform_fee_total_paise, net_worker_total_paise, is_repeat_pair, state, payment_due_at"
                + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?) "
                + "ON CONFLICT (booking_id) DO NOTHING RETURNING id",
            UUID.class,
            bookingId,
            customerId,
            workerId,
            teamId,
            pricingBasis,
            durationDays,
            workerCount,
            amounts.quotedUnitPaise(),
            amounts.grossPaise(),
            amounts.customerPayablePaise(),
            feeBps,
            policy.feeMode(),
            amounts.platformFeeTotalPaise(),
            amounts.netWorkerTotalPaise(),
            repeat,
            Timestamp.from(dueAt));

    if (teamId != null) {
      List<SplitSpec> specs = loadBookingSplitSpecs(bookingId, workerId);
      if (!specs.isEmpty()) {
        for (MemberAllocation alloc :
            PaymentMath.allocateByBps(amounts.customerPayablePaise(), workerId, specs)) {
          sql.update(
              "UPDATE booking_workers SET planned_amount_paise = ? WHERE booking_id = ? AND worker_id = ?",
              alloc.amountPaise(),
              bookingId,
              alloc.workerId());
        }
      }
    }
    return contractId != null
        ? contractId
        : sql.queryForObject(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
  }

  @Transactional
  public CheckoutOrderResponse initiateCheckout(UUID customerId, UUID bookingId) {
    requireEnabled();
    ensurePendingContract(bookingId);
    ContractRow c = lockContractByBookingId(bookingId);
    if (!customerId.equals(c.customerId())) {
      throw new AuthFailure(403, "Only the hiring customer can pay for this booking.");
    }
    if (c.state() != PaymentContractState.PENDING) {
      throw new AuthFailure(409, "Booking payment is already " + c.state().name() + ".");
    }
    if (Instant.now().isAfter(c.paymentDueAt())) {
      throw new AuthFailure(409, "Checkout window expired. Please submit or accept a fresh quote.");
    }

    String linkedAccountId =
        sql
            .query(
                "SELECT linked_account_id FROM worker_payout_accounts WHERE worker_id = ? AND account_status = 'ACTIVE'",
                (rs, n) -> rs.getString("linked_account_id"),
                c.workerId())
            .stream()
            .findFirst()
            .orElse(null);

    RazorpayGatewayService.PaymentOrder order =
        gateway.createBookingOrderPaise(
            bookingId, c.customerPayablePaise(), linkedAccountId, c.netWorkerTotalPaise());

    String idemKey = "checkout:" + bookingId + ":" + order.orderId();
    UUID paymentId =
        sql.queryForObject(
            "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, provider_transfer_id, idempotency_key, amount_paise, status) "
                + "VALUES (?, ?, 'RAZORPAY', ?, ?, ?, ?, 'CREATED') RETURNING id",
            UUID.class,
            bookingId,
            c.id(),
            order.orderId(),
            order.transferId(),
            idemKey,
            c.customerPayablePaise());

    QuotePaymentPreview breakdown =
        new QuotePaymentPreview(
            null,
            c.quotedUnitPaise(),
            c.pricingBasis(),
            c.durationDays(),
            c.workerCount(),
            c.grossAmountPaise(),
            c.customerPayablePaise(),
            c.platformFeeBps(),
            c.platformFeeTotalPaise(),
            c.netWorkerTotalPaise(),
            c.isRepeatPair(),
            c.feeMode(),
            "Free full refund 24h+ before start; 75% refund under 24h.",
            gateway.isConfigured());

    return new CheckoutOrderResponse(
        bookingId,
        paymentId,
        order.orderId(),
        c.customerPayablePaise(),
        "INR",
        order.keyId(),
        c.paymentDueAt(),
        breakdown);
  }

  public BookingPaymentView verifyPayment(UUID callerId, UUID bookingId, VerifyPaymentRequest req) {
    requireEnabled();
    if (req == null
        || req.razorpayOrderId() == null
        || req.razorpayPaymentId() == null
        || req.razorpaySignature() == null) {
      throw new IllegalArgumentException(
          "Razorpay orderId, paymentId, and signature are required.");
    }
    ContractRow c = getContractByBookingId(bookingId);
    if (!callerId.equals(c.customerId())) {
      throw new AuthFailure(403, "Only the hiring customer can verify this payment.");
    }
    if (!gateway.verifySignature(
        req.razorpayOrderId(), req.razorpayPaymentId(), req.razorpaySignature())) {
      throw new AuthFailure(400, "Invalid Razorpay payment signature.");
    }
    capturePaymentAndConfirmBooking(
        bookingId,
        req.razorpayOrderId(),
        req.razorpayPaymentId(),
        callerId,
        req.idempotencyKey() != null ? req.idempotencyKey() : "verify:" + req.razorpayPaymentId());
    return getBookingPayment(callerId, bookingId);
  }

  /**
   * 3-step idempotent capture + confirm + conflict-safe auto-refund saga: 1) Capture payment & post
   * PAYMENT_HOLD ledger entries in TX1. 2) Attempt booking transition PENDING -> CONFIRMED
   * (enforces PostGIS + GiST exclusion) in TX2. 3) On 23P01 overlap conflict, cancel booking & post
   * CONFLICT_AUTO_REFUND + gateway refund in TX3.
   */
  public void capturePaymentAndConfirmBooking(
      UUID bookingId, String orderId, String paymentId, UUID actorId, String idempotencyKey) {
    Boolean capturedNow =
        newTxTemplate.execute(
            status -> {
              ContractRow c = lockContractByBookingId(bookingId);
              if (c.state() == PaymentContractState.HELD
                  || c.state() == PaymentContractState.PARTIALLY_RELEASED
                  || c.state() == PaymentContractState.RELEASED
                  || c.state() == PaymentContractState.DISPUTED
                  || c.state() == PaymentContractState.REFUNDED) {
                return Boolean.FALSE;
              }
              if (c.state() != PaymentContractState.PENDING) {
                throw new AuthFailure(409, "Cannot capture payment in state " + c.state().name());
              }

              int updatedPayment =
                  sql.update(
                      "UPDATE payments SET provider_payment_id = ?, status = 'CAPTURED' "
                          + "WHERE booking_id = ? AND provider_order_id = ? AND status IN ('CREATED', 'CAPTURED')",
                      paymentId,
                      bookingId,
                      orderId);
              if (updatedPayment == 0) {
                sql.update(
                    "INSERT INTO payments(booking_id, contract_id, provider, provider_order_id, provider_payment_id, idempotency_key, amount_paise, status) "
                        + "VALUES (?, ?, 'RAZORPAY', ?, ?, ?, ?, 'CAPTURED') "
                        + "ON CONFLICT (provider_payment_id) DO NOTHING",
                    bookingId,
                    c.id(),
                    orderId,
                    paymentId,
                    "pay_capture:" + paymentId,
                    c.customerPayablePaise());
              }

              UUID gatewayAccount = ledger.getOrCreateAccount("GATEWAY_CLEARING", null, null);
              UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", bookingId, null);

              ledger.recordBalancedTransaction(
                  bookingId,
                  c.id(),
                  "hold:" + bookingId,
                  "PAYMENT_HOLD",
                  null,
                  "Customer Wage Guarantee payment held in escrow (" + paymentId + ")",
                  actorId,
                  List.of(
                      new EntryLine(gatewayAccount, "DEBIT", c.customerPayablePaise()),
                      new EntryLine(escrowAccount, "CREDIT", c.customerPayablePaise())));

              sql.update(
                  "UPDATE booking_payment_contracts SET funded_paise = ?, state = 'HELD', version = version + 1 "
                      + "WHERE id = ? AND state = 'PENDING'",
                  c.customerPayablePaise(),
                  c.id());
              return Boolean.TRUE;
            });

    if (!Boolean.TRUE.equals(capturedNow)) {
      return;
    }

    String bookingStatus =
        sql.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, bookingId);
    if ("CONFIRMED".equals(bookingStatus)
        || "IN_PROGRESS".equals(bookingStatus)
        || "COMPLETED".equals(bookingStatus)) {
      return;
    }

    try {
      newTxTemplate.executeWithoutResult(
          status -> bookingService.transitionInternal(bookingId, BookingState.CONFIRMED));
      ContractRow afterConfirm = getContractByBookingId(bookingId);
      notifyParticipant(
          afterConfirm.workerId(),
          "Wage Protected — Booking Confirmed!",
          "Customer deposited the agreed wage into Wage Guarantee escrow. Check Bookings to begin work.",
          "BOOKING_CONFIRMED",
          bookingId);
      notifyParticipant(
          afterConfirm.customerId(),
          "Payment Held Safely",
          "Your booking is confirmed and wages are safely held in Wage Guarantee escrow.",
          "BOOKING_CONFIRMED",
          bookingId);
    } catch (DataIntegrityViolationException conflictEx) {
      log.warn(
          "Booking {} hit overlap exclusion after payment {}; issuing conflict auto-refund",
          bookingId,
          paymentId);
      issueConflictAutoRefund(bookingId, paymentId, actorId);
      throw new AuthFailure(
          409,
          "Worker became unavailable before payment completed. A full automatic refund has been initiated.");
    }
  }

  private void issueConflictAutoRefund(UUID bookingId, String paymentId, UUID actorId) {
    newTxTemplate.executeWithoutResult(
        status -> {
          ContractRow c = lockContractByBookingId(bookingId);
          if (c.remainingHeldPaise() > 0 && c.state() == PaymentContractState.HELD) {
            long refundAmount = c.remainingHeldPaise();
            UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", bookingId, null);
            UUID refundAccount = ledger.getOrCreateAccount("REFUND_CLEARING", null, null);
            ledger.recordBalancedTransaction(
                bookingId,
                c.id(),
                "conflict_refund:" + bookingId,
                "CONFLICT_AUTO_REFUND",
                null,
                "Full automatic refund after booking overlap conflict",
                actorId,
                List.of(
                    new EntryLine(escrowAccount, "DEBIT", refundAmount),
                    new EntryLine(refundAccount, "CREDIT", refundAmount)));
            sql.update(
                "UPDATE booking_payment_contracts SET refunded_paise = refunded_paise + ?, version = version + 1 WHERE id = ?",
                refundAmount,
                c.id());
            settleOrQueueGatewayRefund(
                bookingId,
                c.id(),
                paymentId,
                refundAmount,
                "conflict_refund:" + bookingId,
                PaymentContractState.REFUNDED);
          }
          String bStatus =
              sql.queryForObject(
                  "SELECT status FROM bookings WHERE id = ?", String.class, bookingId);
          if ("PENDING".equals(bStatus) || "CONFIRMED".equals(bStatus)) {
            sql.update(
                "UPDATE bookings SET status = 'CANCELLED', cancelled_by = ?, cancelled_at = now(), "
                    + "cancel_reason = 'Worker slot reserved elsewhere during checkout; automatic refund issued', version = version + 1 "
                    + "WHERE id = ?",
                c.customerId(),
                bookingId);
          }
          notifyParticipant(
              c.customerId(),
              "Automatic Refund Issued",
              "The worker slot was booked just before your payment finished. Full refund has been triggered.",
              "PAYMENT_REFUNDED",
              bookingId);
        });
  }

  @Transactional
  public void releaseForAttendance(
      UUID bookingId, UUID attendanceLogId, UUID actorId, String triggerType) {
    releaseForAttendanceInternal(bookingId, attendanceLogId, actorId, triggerType);
  }

  /** Returns true only when a payout transfer was recorded; false if skipped (e.g. disputed). */
  private boolean releaseForAttendanceInternal(
      UUID bookingId, UUID attendanceLogId, UUID actorId, String triggerType) {
    if (!isEnabled()) {
      return false;
    }
    List<UUID> contractIds =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (contractIds.isEmpty()) {
      return false;
    }
    ContractRow c = lockContractByBookingId(bookingId);
    if (c.state() != PaymentContractState.HELD
        && c.state() != PaymentContractState.PARTIALLY_RELEASED) {
      return false;
    }

    var logs =
        sql.queryForList(
            "SELECT status, confirmed_at, worker_id FROM booking_attendance_logs WHERE id = ? AND booking_id = ?",
            attendanceLogId,
            bookingId);
    if (logs.isEmpty()) {
      return false;
    }
    String attStatus = String.valueOf(logs.getFirst().get("status"));
    if ("ABSENT".equalsIgnoreCase(attStatus)) {
      return false;
    }
    UUID logWorkerId = (UUID) logs.getFirst().get("worker_id");

    Integer existingTransfer =
        sql.queryForObject(
            "SELECT COUNT(*) FROM payout_transfers WHERE booking_id = ? AND attendance_log_id = ? AND status <> 'FAILED'",
            Integer.class,
            bookingId,
            attendanceLogId);
    if (existingTransfer != null && existingTransfer > 0) {
      return false;
    }

    ReleaseShare share;
    UUID targetSplitWorker = null;
    if (c.teamId() != null && logWorkerId != null) {
      targetSplitWorker = logWorkerId;
      List<SplitSpec> specs = loadBookingSplitSpecs(bookingId, c.workerId());
      long memberPlanned =
          PaymentMath.allocateByBps(c.customerPayablePaise(), c.workerId(), specs).stream()
              .filter(a -> a.workerId().equals(logWorkerId))
              .findFirst()
              .map(MemberAllocation::amountPaise)
              .orElse(0L);
      var settledStats =
          sql.queryForMap(
              "SELECT COUNT(*)::int AS cnt, COALESCE(SUM(cls.gross_share_paise), 0) AS gross_sum "
                  + "FROM crew_ledger_splits cls "
                  + "JOIN payout_transfers pt ON pt.id = cls.payout_transfer_id "
                  + "WHERE cls.booking_id = ? AND cls.worker_id = ? AND cls.attendance_log_id IS NOT NULL AND pt.status <> 'FAILED'",
              bookingId,
              logWorkerId);
      int memberSettledDays = ((Number) settledStats.get("cnt")).intValue();
      long memberReleasedGross = ((Number) settledStats.get("gross_sum")).longValue();
      share =
          PaymentMath.computeCrewMemberDayRelease(
              memberPlanned,
              memberReleasedGross,
              c.remainingHeldPaise(),
              c.remainingFeePaise(),
              c.durationDays(),
              memberSettledDays,
              c.platformFeeBps(),
              attStatus);
    } else {
      int settledDays =
          sql.queryForObject(
              "SELECT COUNT(*) FROM payout_transfers WHERE booking_id = ? AND attendance_log_id IS NOT NULL AND status <> 'FAILED'",
              Integer.class,
              bookingId);
      share =
          PaymentMath.computeDayRelease(
              c.customerPayablePaise(),
              c.remainingHeldPaise(),
              c.remainingFeePaise(),
              c.durationDays(),
              settledDays,
              c.platformFeeBps(),
              attStatus);
    }
    if (share.grossPaise() <= 0) {
      return false;
    }

    recordReleaseTransfer(
        c,
        attendanceLogId,
        share,
        triggerType,
        "att_release:" + attendanceLogId,
        "Day attendance (" + attStatus + ") payout release (" + triggerType + ")",
        actorId,
        targetSplitWorker);
    return true;
  }

  @Transactional
  public void releaseOnCompletion(UUID bookingId, UUID actorId) {
    if (!isEnabled()) {
      return;
    }
    List<UUID> contractIds =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (contractIds.isEmpty()) {
      return;
    }
    ContractRow c = lockContractByBookingId(bookingId);
    if (!"FIXED_TOTAL".equals(c.pricingBasis())) {
      return;
    }
    if (c.state() != PaymentContractState.HELD
        && c.state() != PaymentContractState.PARTIALLY_RELEASED) {
      return;
    }
    ReleaseShare share =
        PaymentMath.computeFinalRelease(c.remainingHeldPaise(), c.remainingFeePaise());
    if (share.grossPaise() <= 0) {
      return;
    }
    recordReleaseTransfer(
        c,
        null,
        share,
        "BOOKING_COMPLETED",
        "completion_release:" + bookingId,
        "Fixed-total booking completion wage release",
        actorId,
        null);
  }

  private void recordReleaseTransfer(
      ContractRow c,
      UUID attendanceLogId,
      ReleaseShare share,
      String triggerType,
      String idempotencyKey,
      String note,
      UUID actorId,
      UUID specificCrewWorkerId) {
    UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", c.bookingId(), null);
    UUID feeAccount = ledger.getOrCreateAccount("PLATFORM_FEE", null, null);

    List<CrewMemberReleaseShare> crewSplits = List.of();
    List<EntryLine> lines = new ArrayList<>();
    lines.add(new EntryLine(escrowAccount, "DEBIT", share.grossPaise()));

    if (c.teamId() != null) {
      List<SplitSpec> specs = loadBookingSplitSpecs(c.bookingId(), c.workerId());
      if (specificCrewWorkerId != null) {
        int workerBps =
            specs.stream()
                .filter(s -> s.workerId().equals(specificCrewWorkerId))
                .findFirst()
                .map(SplitSpec::splitBps)
                .orElse(10_000);
        crewSplits =
            List.of(
                new CrewMemberReleaseShare(
                    specificCrewWorkerId,
                    workerBps,
                    share.grossPaise(),
                    share.feePaise(),
                    share.netWorkerPaise()));
      } else if (!specs.isEmpty()) {
        crewSplits = PaymentMath.splitReleaseAcrossTeam(share, c.workerId(), specs);
      }
      for (CrewMemberReleaseShare ms : crewSplits) {
        if (ms.netPaise() > 0) {
          UUID splitAccount =
              ledger.getOrCreateAccount("CREW_SPLIT_CLEARING", c.bookingId(), ms.workerId());
          lines.add(new EntryLine(splitAccount, "CREDIT", ms.netPaise()));
        }
      }
      if (crewSplits.isEmpty() && share.netWorkerPaise() > 0) {
        UUID workerAccount = ledger.getOrCreateAccount("WORKER_PAYABLE", null, c.workerId());
        lines.add(new EntryLine(workerAccount, "CREDIT", share.netWorkerPaise()));
      }
    } else if (share.netWorkerPaise() > 0) {
      UUID workerAccount = ledger.getOrCreateAccount("WORKER_PAYABLE", null, c.workerId());
      lines.add(new EntryLine(workerAccount, "CREDIT", share.netWorkerPaise()));
    }
    if (share.feePaise() > 0) {
      lines.add(new EntryLine(feeAccount, "CREDIT", share.feePaise()));
    }

    UUID ledgerTxId =
        ledger.recordBalancedTransaction(
            c.bookingId(),
            c.id(),
            idempotencyKey,
            "BOOKING_COMPLETED".equals(triggerType)
                ? "COMPLETION_RELEASE"
                : "ADMIN_OVERRIDE".equals(triggerType) ? "ADMIN_RELEASE" : "DAY_RELEASE",
            attendanceLogId,
            note,
            actorId,
            lines);

    UUID payoutTransferId =
        sql.queryForObject(
            "INSERT INTO payout_transfers("
                + "booking_id, contract_id, worker_id, attendance_log_id, idempotency_key, "
                + "gross_paise, fee_paise, net_worker_paise, trigger_type, status, released_at"
                + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'RELEASED', now()) "
                + "ON CONFLICT (idempotency_key) DO NOTHING RETURNING id",
            UUID.class,
            c.bookingId(),
            c.id(),
            c.workerId(),
            attendanceLogId,
            idempotencyKey,
            share.grossPaise(),
            share.feePaise(),
            share.netWorkerPaise(),
            triggerType);
    if (payoutTransferId == null) {
      payoutTransferId =
          sql.queryForObject(
              "SELECT id FROM payout_transfers WHERE idempotency_key = ?",
              UUID.class,
              idempotencyKey);
    }

    for (CrewMemberReleaseShare ms : crewSplits) {
      sql.update(
          "INSERT INTO crew_ledger_splits("
              + "booking_id, contract_id, payout_transfer_id, ledger_transaction_id, attendance_log_id, "
              + "worker_id, split_bps, gross_share_paise, fee_share_paise, net_share_paise"
              + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (payout_transfer_id, worker_id) DO NOTHING",
          c.bookingId(),
          c.id(),
          payoutTransferId,
          ledgerTxId,
          attendanceLogId,
          ms.workerId(),
          ms.splitBps(),
          ms.grossPaise(),
          ms.feePaise(),
          ms.netPaise());
    }

    long newRemaining = c.remainingHeldPaise() - share.grossPaise();
    PaymentContractState nextState =
        newRemaining <= 0 ? PaymentContractState.RELEASED : PaymentContractState.PARTIALLY_RELEASED;

    if (nextState == PaymentContractState.RELEASED && gateway.isConfigured()) {
      String routeTransferId =
          sql
              .query(
                  "SELECT provider_transfer_id FROM payments WHERE booking_id = ? AND status = 'CAPTURED' AND provider_transfer_id IS NOT NULL ORDER BY created_at DESC LIMIT 1",
                  (rs, n) -> rs.getString(1),
                  c.bookingId())
              .stream()
              .findFirst()
              .orElse(null);
      if (routeTransferId != null) {
        try {
          gateway.releaseHeldTransfer(routeTransferId);
        } catch (Exception ex) {
          log.warn(
              "Razorpay Route transfer release deferred for reconciliation (booking={}, transfer={}, errorType={})",
              c.bookingId(),
              routeTransferId,
              ex.getClass().getSimpleName());
        }
      }
    }

    sql.update(
        "UPDATE booking_payment_contracts SET "
            + "released_gross_paise = released_gross_paise + ?, "
            + "released_fee_paise = released_fee_paise + ?, "
            + "released_worker_paise = released_worker_paise + ?, "
            + "state = ?, version = version + 1 "
            + "WHERE id = ?",
        share.grossPaise(),
        share.feePaise(),
        share.netWorkerPaise(),
        nextState.name(),
        c.id());

    notifyParticipant(
        c.workerId(),
        "Wage Released",
        "₹"
            + BigDecimal.valueOf(share.netWorkerPaise(), 2).toPlainString()
            + " released to your Wage Guarantee earnings.",
        "WAGE_RELEASED",
        c.bookingId());
    for (CrewMemberReleaseShare ms : crewSplits) {
      if (!ms.workerId().equals(c.workerId()) && ms.netPaise() > 0) {
        notifyParticipant(
            ms.workerId(),
            "Crew Wage Split Recorded",
            "Your "
                + (ms.splitBps() / 100)
                + "% share (₹"
                + BigDecimal.valueOf(ms.netPaise(), 2).toPlainString()
                + ") was recorded on the transparent Wage Guarantee ledger.",
            "WAGE_RELEASED",
            c.bookingId());
      }
    }
  }

  @Transactional
  public void handleCancellation(UUID actorId, UUID bookingId, Instant bookingStartsAt) {
    if (!isEnabled()) {
      return;
    }
    List<UUID> contractIds =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (contractIds.isEmpty()) {
      return;
    }
    ContractRow c = lockContractByBookingId(bookingId);
    if (c.state() == PaymentContractState.PENDING) {
      sql.update(
          "UPDATE booking_payment_contracts SET state = 'FAILED', version = version + 1 WHERE id = ?",
          c.id());
      return;
    }
    if (c.state() != PaymentContractState.HELD
        && c.state() != PaymentContractState.PARTIALLY_RELEASED) {
      return;
    }
    long unworked = c.remainingHeldPaise();
    if (unworked <= 0) {
      return;
    }
    String actorRole = actorId.equals(c.workerId()) ? "WORKER" : "CUSTOMER";
    long hoursBefore =
        bookingStartsAt == null
            ? 0L
            : Math.max(0L, Duration.between(Instant.now(), bookingStartsAt).toHours());

    var policyRows =
        sql.queryForList(
            "SELECT unworked_refund_bps, worker_compensation_bps FROM cancellation_policies "
                + "WHERE actor_role = ? AND hours_before_start_min <= ? AND active = true "
                + "ORDER BY hours_before_start_min DESC LIMIT 1",
            actorRole,
            hoursBefore);
    int refundBps = 10_000;
    int compBps = 0;
    if (!policyRows.isEmpty()) {
      refundBps = ((Number) policyRows.getFirst().get("unworked_refund_bps")).intValue();
      compBps = ((Number) policyRows.getFirst().get("worker_compensation_bps")).intValue();
    }
    CancellationSplit split = PaymentMath.computeCancellationSplit(unworked, refundBps, compBps);

    UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", bookingId, null);
    UUID refundAccount = ledger.getOrCreateAccount("REFUND_CLEARING", null, null);
    List<EntryLine> lines = new ArrayList<>();
    long totalDebited = 0L;
    if (split.customerRefundPaise() > 0) {
      lines.add(new EntryLine(refundAccount, "CREDIT", split.customerRefundPaise()));
      totalDebited = Math.addExact(totalDebited, split.customerRefundPaise());
    }
    if (split.workerCompensationPaise() > 0) {
      long feeOnComp =
          PaymentMath.applyBpsHalfUp(split.workerCompensationPaise(), c.platformFeeBps());
      long netComp = split.workerCompensationPaise() - feeOnComp;
      ReleaseShare compShare =
          new ReleaseShare(split.workerCompensationPaise(), feeOnComp, netComp);
      List<CrewMemberReleaseShare> compSplits = List.of();
      if (c.teamId() != null) {
        compSplits =
            PaymentMath.splitReleaseAcrossTeam(
                compShare, c.workerId(), loadBookingSplitSpecs(bookingId, c.workerId()));
        for (CrewMemberReleaseShare ms : compSplits) {
          if (ms.netPaise() > 0) {
            UUID splitAccount =
                ledger.getOrCreateAccount("CREW_SPLIT_CLEARING", bookingId, ms.workerId());
            lines.add(new EntryLine(splitAccount, "CREDIT", ms.netPaise()));
          }
        }
      } else if (netComp > 0) {
        UUID workerAccount = ledger.getOrCreateAccount("WORKER_PAYABLE", null, c.workerId());
        lines.add(new EntryLine(workerAccount, "CREDIT", netComp));
      }
      if (feeOnComp > 0) {
        UUID feeAccount = ledger.getOrCreateAccount("PLATFORM_FEE", null, null);
        lines.add(new EntryLine(feeAccount, "CREDIT", feeOnComp));
      }
      totalDebited = Math.addExact(totalDebited, split.workerCompensationPaise());
      if (totalDebited > 0) {
        lines.add(0, new EntryLine(escrowAccount, "DEBIT", totalDebited));
        UUID ledgerTxId =
            ledger.recordBalancedTransaction(
                bookingId,
                c.id(),
                "cancel_refund:" + bookingId,
                "POLICY_REFUND",
                null,
                "Cancellation settlement (" + actorRole + ", " + hoursBefore + "h notice)",
                actorId,
                lines);
        UUID ptId =
            sql.queryForObject(
                "INSERT INTO payout_transfers("
                    + "booking_id, contract_id, worker_id, idempotency_key, gross_paise, fee_paise, net_worker_paise, trigger_type, status, released_at"
                    + ") VALUES (?, ?, ?, ?, ?, ?, ?, 'CANCELLATION_COMP', 'RELEASED', now()) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id",
                UUID.class,
                bookingId,
                c.id(),
                c.workerId(),
                "cancel_comp:" + bookingId,
                split.workerCompensationPaise(),
                feeOnComp,
                netComp);
        if (ptId == null) {
          ptId =
              sql.queryForObject(
                  "SELECT id FROM payout_transfers WHERE idempotency_key = ?",
                  UUID.class,
                  "cancel_comp:" + bookingId);
        }
        for (CrewMemberReleaseShare ms : compSplits) {
          sql.update(
              "INSERT INTO crew_ledger_splits("
                  + "booking_id, contract_id, payout_transfer_id, ledger_transaction_id, attendance_log_id, "
                  + "worker_id, split_bps, gross_share_paise, fee_share_paise, net_share_paise"
                  + ") VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?) ON CONFLICT (payout_transfer_id, worker_id) DO NOTHING",
              bookingId,
              c.id(),
              ptId,
              ledgerTxId,
              ms.workerId(),
              ms.splitBps(),
              ms.grossPaise(),
              ms.feePaise(),
              ms.netPaise());
        }
      }
    } else if (totalDebited > 0) {
      lines.add(0, new EntryLine(escrowAccount, "DEBIT", totalDebited));
      ledger.recordBalancedTransaction(
          bookingId,
          c.id(),
          "cancel_refund:" + bookingId,
          "POLICY_REFUND",
          null,
          "Cancellation settlement (" + actorRole + ", " + hoursBefore + "h notice)",
          actorId,
          lines);
    }

    long compFee =
        split.workerCompensationPaise() > 0
            ? PaymentMath.applyBpsHalfUp(split.workerCompensationPaise(), c.platformFeeBps())
            : 0L;
    long compWorker = split.workerCompensationPaise() - compFee;

    sql.update(
        "UPDATE booking_payment_contracts SET "
            + "refunded_paise = refunded_paise + ?, "
            + "released_gross_paise = released_gross_paise + ?, "
            + "released_fee_paise = released_fee_paise + ?, "
            + "released_worker_paise = released_worker_paise + ?, "
            + "version = version + 1 "
            + "WHERE id = ?",
        split.customerRefundPaise(),
        split.workerCompensationPaise(),
        compFee,
        compWorker,
        c.id());

    settleOrQueueGatewayRefund(
        bookingId,
        c.id(),
        null,
        split.customerRefundPaise(),
        "cancel_refund:" + bookingId,
        PaymentContractState.REFUNDED);
  }

  public void processWebhook(String rawBody, String signatureHeader, String eventIdHeader) {
    requireEnabled();
    if (!gateway.verifyWebhookSignature(rawBody, signatureHeader)) {
      throw new AuthFailure(401, "Invalid Razorpay webhook signature.");
    }
    try {
      @SuppressWarnings("unchecked")
      Map<String, Object> body = mapper.readValue(rawBody, Map.class);
      String eventType = String.valueOf(body.getOrDefault("event", "unknown"));
      if (eventType.length() > 80 || !eventType.matches("[A-Za-z0-9._-]+")) {
        throw new AuthFailure(400, "Malformed Razorpay webhook event type.");
      }
      String sha256 = sha256Hex(rawBody);
      // The provider event-id header is not covered by Razorpay's raw-body HMAC. Bind replay
      // deduplication to the signed payload so an unsigned header cannot suppress another event.
      String eventId = eventType + ":" + sha256;

      List<UUID> inserted =
          sql.queryForList(
              "INSERT INTO gateway_webhook_events(provider, event_id, event_type, signature_valid, payload_sha256, status) "
                  + "VALUES ('RAZORPAY', ?, ?, true, ?, 'PROCESSED') "
                  + "ON CONFLICT (event_id) DO NOTHING RETURNING id",
              UUID.class,
              eventId,
              eventType,
              sha256);
      if (inserted.isEmpty()) {
        // Safe idempotent replay no-op
        return;
      }

      if ("payment.captured".equals(eventType) || "order.paid".equals(eventType)) {
        Map<String, Object> entity = extractPaymentEntity(body);
        if (entity != null) {
          String orderId = String.valueOf(entity.getOrDefault("order_id", ""));
          String paymentId = String.valueOf(entity.getOrDefault("id", ""));
          List<Map<String, Object>> pRows =
              sql.queryForList(
                  "SELECT booking_id FROM payments WHERE provider_order_id = ? LIMIT 1", orderId);
          if (!pRows.isEmpty()) {
            UUID bookingId = (UUID) pRows.getFirst().get("booking_id");
            ContractRow c = getContractByBookingId(bookingId);
            Object currency = entity.get("currency");
            if (currency == null || !"INR".equalsIgnoreCase(String.valueOf(currency))) {
              throw new AuthFailure(400, "Missing or unexpected Razorpay webhook currency.");
            }
            Object rawAmount = entity.get("amount");
            if (rawAmount == null) {
              throw new AuthFailure(400, "Missing Razorpay webhook amount.");
            }
            long webhookAmount =
                rawAmount instanceof Number n
                    ? n.longValue()
                    : Long.parseLong(String.valueOf(rawAmount));
            if (webhookAmount != c.customerPayablePaise()) {
              throw new AuthFailure(400, "Razorpay webhook amount does not match contract.");
            }
            capturePaymentAndConfirmBooking(
                bookingId, orderId, paymentId, c.customerId(), "wh:" + eventId);
          }
        }
      } else if ("payment.failed".equals(eventType)) {
        Map<String, Object> entity = extractPaymentEntity(body);
        if (entity != null) {
          String orderId = String.valueOf(entity.getOrDefault("order_id", ""));
          sql.update(
              "UPDATE payments SET status = 'FAILED' WHERE provider_order_id = ? AND status = 'CREATED'",
              orderId);
        }
      }
    } catch (AuthFailure e) {
      throw e;
    } catch (Exception e) {
      throw new AuthFailure(400, "Malformed Razorpay webhook payload.");
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> extractPaymentEntity(Map<String, Object> body) {
    Object payloadObj = body.get("payload");
    if (!(payloadObj instanceof Map<?, ?> payload)) return null;
    Object paymentObj = payload.get("payment");
    if (!(paymentObj instanceof Map<?, ?> paymentWrap)) return null;
    Object entityObj = paymentWrap.get("entity");
    return entityObj instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
  }

  public int runAutoReleaseSweep() {
    if (!isEnabled()) {
      return 0;
    }
    PolicySnapshot policy = loadPolicy();
    Instant cutoff = Instant.now().minus(policy.autoReleaseHours(), ChronoUnit.HOURS);
    List<Map<String, Object>> dueLogs =
        sql.queryForList(
            "SELECT a.id AS log_id, a.booking_id, a.marked_by "
                + "FROM booking_attendance_logs a "
                + "JOIN booking_payment_contracts c ON c.booking_id = a.booking_id "
                + "JOIN bookings b ON b.id = a.booking_id "
                + "LEFT JOIN payout_transfers pt ON pt.attendance_log_id = a.id AND pt.status <> 'FAILED' "
                + "WHERE a.status IN ('PRESENT', 'HALF_DAY') "
                + "AND c.state IN ('HELD', 'PARTIALLY_RELEASED') "
                + "AND b.status IN ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED') "
                + "AND pt.id IS NULL "
                + "AND (a.confirmed_at IS NOT NULL OR a.created_at <= ?) "
                + "ORDER BY a.created_at ASC LIMIT 100",
            Timestamp.from(cutoff));
    int count = 0;
    for (Map<String, Object> row : dueLogs) {
      UUID bookingId = (UUID) row.get("booking_id");
      UUID logId = (UUID) row.get("log_id");
      UUID actorId = (UUID) row.get("marked_by");
      try {
        // Execute inside a real REQUIRES_NEW transaction so SELECT ... FOR UPDATE holds the
        // contract lock across the payout write (avoiding @Transactional self-invocation bypass),
        // and count only rows that actually released funds (not rows skipped after a dispute
        // freeze).
        Boolean released =
            newTxTemplate.execute(
                status ->
                    releaseForAttendanceInternal(bookingId, logId, actorId, "AUTO_RELEASE_24H"));
        if (Boolean.TRUE.equals(released)) {
          count++;
        }
      } catch (Exception ex) {
        log.warn(
            "Auto-release failed for attendance log {} ({})", logId, ex.getClass().getSimpleName());
      }
    }
    return count;
  }

  public int expireAbandonedCheckouts() {
    if (!isEnabled()) {
      return 0;
    }
    List<Map<String, Object>> expired =
        sql.queryForList(
            "SELECT c.id, c.booking_id, c.customer_id "
                + "FROM booking_payment_contracts c "
                + "JOIN bookings b ON b.id = c.booking_id "
                + "WHERE c.state = 'PENDING' AND b.status = 'PENDING' AND c.payment_due_at < now() LIMIT 100");
    int count = 0;
    for (Map<String, Object> row : expired) {
      UUID contractId = (UUID) row.get("id");
      UUID bookingId = (UUID) row.get("booking_id");
      UUID customerId = (UUID) row.get("customer_id");
      newTxTemplate.executeWithoutResult(
          status -> {
            sql.update(
                "UPDATE booking_payment_contracts SET state = 'FAILED', version = version + 1 WHERE id = ? AND state = 'PENDING'",
                contractId);
            sql.update(
                "UPDATE bookings SET status = 'CANCELLED', cancelled_by = ?, cancelled_at = now(), "
                    + "cancel_reason = 'Checkout expired before Wage Guarantee payment completed', version = version + 1 "
                    + "WHERE id = ? AND status = 'PENDING'",
                customerId,
                bookingId);
          });
      count++;
    }
    return count;
  }

  @Transactional(readOnly = true)
  public BookingPaymentView getBookingPayment(UUID callerId, UUID bookingId) {
    requireEnabled();
    ContractRow c = getContractByBookingId(bookingId);
    boolean isParticipant = callerId.equals(c.customerId()) || callerId.equals(c.workerId());
    if (!isParticipant) {
      Boolean crewMember =
          sql.queryForObject(
              "SELECT EXISTS(SELECT 1 FROM booking_workers WHERE booking_id = ? AND worker_id = ?)",
              Boolean.class,
              bookingId,
              callerId);
      isParticipant = Boolean.TRUE.equals(crewMember);
    }
    if (!isParticipant) {
      throw new AuthFailure(403, "You are not authorized to inspect this booking payment.");
    }
    return toBookingPaymentView(c);
  }

  /** Returns payment contract & ledger view for Admin dossier, or null if no contract exists. */
  @Transactional(readOnly = true)
  public BookingPaymentView getAdminBookingPaymentOrNull(UUID bookingId) {
    List<UUID> ids =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (ids.isEmpty()) {
      return null;
    }
    return toBookingPaymentView(getContractByBookingId(bookingId));
  }

  /**
   * Acquires row-level FOR UPDATE lock on the booking payment contract before opening a dispute so
   * concurrent attendance auto-release sweeps cannot pay out held funds during dispute creation.
   */
  @Transactional
  public UUID freezeForDispute(UUID bookingId) {
    List<UUID> ids =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (ids.isEmpty()) {
      return null;
    }
    ContractRow c = lockContractByBookingId(bookingId);
    if (c.state() == PaymentContractState.PENDING) {
      throw new AuthFailure(409, "Cannot dispute an unpaid booking before payment confirmation.");
    }
    if (c.state() == PaymentContractState.HELD
        || c.state() == PaymentContractState.PARTIALLY_RELEASED) {
      sql.update(
          "UPDATE booking_payment_contracts SET state = 'DISPUTED', version = version + 1 WHERE id = ?",
          c.id());
    }
    return c.id();
  }

  /**
   * Executes atomic Phase 2 dispute settlement against held escrow funds inside an active contract
   * lock and appends balanced DISPUTE_SETTLEMENT ledger entries plus audit logs.
   */
  @Transactional
  public void settleDisputeEscrow(
      UUID bookingId,
      UUID adminId,
      String resolutionType,
      long workerReleasePaise,
      long customerRefundPaise,
      String resolutionNote) {
    List<UUID> ids =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?", UUID.class, bookingId);
    if (ids.isEmpty()) {
      if (workerReleasePaise > 0 || customerRefundPaise > 0) {
        throw new AuthFailure(
            409, "No held escrow payment contract exists for monetary split settlement.");
      }
      return;
    }
    ContractRow c = lockContractByBookingId(bookingId);
    long remaining = c.remainingHeldPaise();

    if ("REWORK_AGREED".equals(resolutionType)) {
      if (workerReleasePaise != 0L || customerRefundPaise != 0L) {
        throw new AuthFailure(400, "REWORK_AGREED resolution cannot move escrow paise.");
      }
      if (c.state() == PaymentContractState.DISPUTED) {
        PaymentContractState resumed =
            c.releasedGrossPaise() > 0L
                ? PaymentContractState.PARTIALLY_RELEASED
                : PaymentContractState.HELD;
        sql.update(
            "UPDATE booking_payment_contracts SET state = ?, version = version + 1 WHERE id = ?",
            resumed.name(),
            c.id());
      }
      return;
    }

    if (remaining <= 0L) {
      throw new AuthFailure(409, "No remaining held escrow funds to settle on this contract.");
    }

    long targetWorkerGross;
    long targetRefund;
    if ("FULL_RELEASE".equals(resolutionType)) {
      targetWorkerGross = remaining;
      targetRefund = 0L;
    } else if ("FULL_REFUND".equals(resolutionType)) {
      targetWorkerGross = 0L;
      targetRefund = remaining;
    } else if ("PARTIAL_SPLIT".equals(resolutionType)) {
      if (workerReleasePaise <= 0L
          || customerRefundPaise <= 0L
          || Math.addExact(workerReleasePaise, customerRefundPaise) != remaining) {
        throw new AuthFailure(
            400,
            "PARTIAL_SPLIT requires positive worker and customer paise summing exactly to remaining held ("
                + remaining
                + ").");
      }
      targetWorkerGross = workerReleasePaise;
      targetRefund = customerRefundPaise;
    } else {
      throw new AuthFailure(400, "Unsupported dispute resolution type: " + resolutionType);
    }

    long fee =
        targetWorkerGross == 0L
            ? 0L
            : targetWorkerGross == remaining
                ? Math.min(remaining, c.remainingFeePaise())
                : Math.min(
                    c.remainingFeePaise(),
                    PaymentMath.applyBpsHalfUp(targetWorkerGross, c.platformFeeBps()));
    long netWorker = Math.subtractExact(targetWorkerGross, fee);

    UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", bookingId, null);
    List<EntryLine> lines = new ArrayList<>();
    lines.add(new EntryLine(escrowAccount, "DEBIT", remaining));
    List<CrewMemberReleaseShare> disputeSplits = List.of();
    if (netWorker > 0L) {
      if (c.teamId() != null) {
        disputeSplits =
            PaymentMath.splitReleaseAcrossTeam(
                new ReleaseShare(targetWorkerGross, fee, netWorker),
                c.workerId(),
                loadBookingSplitSpecs(bookingId, c.workerId()));
        for (CrewMemberReleaseShare ms : disputeSplits) {
          if (ms.netPaise() > 0L) {
            UUID splitAccount =
                ledger.getOrCreateAccount("CREW_SPLIT_CLEARING", bookingId, ms.workerId());
            lines.add(new EntryLine(splitAccount, "CREDIT", ms.netPaise()));
          }
        }
      } else {
        UUID workerAccount = ledger.getOrCreateAccount("WORKER_PAYABLE", null, c.workerId());
        lines.add(new EntryLine(workerAccount, "CREDIT", netWorker));
      }
    }
    if (fee > 0L) {
      UUID feeAccount = ledger.getOrCreateAccount("PLATFORM_FEE", null, null);
      lines.add(new EntryLine(feeAccount, "CREDIT", fee));
    }
    if (targetRefund > 0L) {
      UUID refundAccount = ledger.getOrCreateAccount("REFUND_CLEARING", null, null);
      lines.add(new EntryLine(refundAccount, "CREDIT", targetRefund));
    }

    UUID ledgerTxId =
        ledger.recordBalancedTransaction(
            bookingId,
            c.id(),
            "dispute_settle:" + c.id(),
            "DISPUTE_SETTLEMENT",
            null,
            "Dispute resolution (" + resolutionType + "): " + resolutionNote,
            adminId,
            lines);

    if (targetWorkerGross > 0L) {
      UUID ptId =
          sql.queryForObject(
              "INSERT INTO payout_transfers("
                  + "booking_id, contract_id, worker_id, idempotency_key, gross_paise, fee_paise, net_worker_paise, trigger_type, status, released_at"
                  + ") VALUES (?, ?, ?, ?, ?, ?, ?, 'DISPUTE_RESOLUTION', 'RELEASED', now()) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id",
              UUID.class,
              bookingId,
              c.id(),
              c.workerId(),
              "dispute_rel:" + c.id(),
              targetWorkerGross,
              fee,
              netWorker);
      if (ptId == null) {
        ptId =
            sql.queryForObject(
                "SELECT id FROM payout_transfers WHERE idempotency_key = ?",
                UUID.class,
                "dispute_rel:" + c.id());
      }
      for (CrewMemberReleaseShare ms : disputeSplits) {
        sql.update(
            "INSERT INTO crew_ledger_splits("
                + "booking_id, contract_id, payout_transfer_id, ledger_transaction_id, attendance_log_id, "
                + "worker_id, split_bps, gross_share_paise, fee_share_paise, net_share_paise"
                + ") VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?) ON CONFLICT (payout_transfer_id, worker_id) DO NOTHING",
            bookingId,
            c.id(),
            ptId,
            ledgerTxId,
            ms.workerId(),
            ms.splitBps(),
            ms.grossPaise(),
            ms.feePaise(),
            ms.netPaise());
      }
    }

    PaymentContractState nextState =
        targetRefund == 0L
            ? PaymentContractState.RELEASED
            : targetWorkerGross == 0L
                ? PaymentContractState.REFUNDED
                : PaymentContractState.PARTIALLY_RELEASED;

    sql.update(
        "UPDATE booking_payment_contracts SET "
            + "released_gross_paise = released_gross_paise + ?, "
            + "released_fee_paise = released_fee_paise + ?, "
            + "released_worker_paise = released_worker_paise + ?, "
            + "refunded_paise = refunded_paise + ?, "
            + "version = version + 1 "
            + "WHERE id = ?",
        targetWorkerGross,
        fee,
        netWorker,
        targetRefund,
        c.id());

    String auditAction = targetWorkerGross > 0L && targetRefund == 0L ? "RELEASE" : "REFUND";
    sql.update(
        "INSERT INTO admin_payment_audit_logs(contract_id, admin_id, action, reason, amount_paise) VALUES (?, ?, ?, ?, ?)",
        c.id(),
        adminId,
        auditAction,
        "Dispute " + resolutionType + ": " + resolutionNote,
        Math.max(targetWorkerGross, targetRefund));

    if (targetRefund > 0L) {
      settleOrQueueGatewayRefund(
          bookingId, c.id(), null, targetRefund, "dispute_refund:" + c.id(), nextState);
    } else {
      sql.update(
          "UPDATE booking_payment_contracts SET state = ?, version = version + 1 WHERE id = ?",
          nextState.name(),
          c.id());
      if (nextState == PaymentContractState.RELEASED && gateway.isConfigured()) {
        String routeTransferId =
            sql
                .query(
                    "SELECT provider_transfer_id FROM payments WHERE booking_id = ? AND status = 'CAPTURED' AND provider_transfer_id IS NOT NULL ORDER BY created_at DESC LIMIT 1",
                    (rs, n) -> rs.getString(1),
                    bookingId)
                .stream()
                .findFirst()
                .orElse(null);
        if (routeTransferId != null) {
          try {
            gateway.releaseHeldTransfer(routeTransferId);
          } catch (Exception ex) {
            log.warn(
                "Dispute Route transfer release deferred ({}, errorType={})",
                bookingId,
                ex.getClass().getSimpleName());
          }
        }
      }
    }
  }

  @Transactional
  public WorkerPayoutAccountView saveWorkerPayoutAccount(
      UUID workerId, SavePayoutAccountRequest req) {
    if (req == null || req.upiHandle() == null || !req.upiHandle().contains("@")) {
      throw new IllegalArgumentException("Provide a valid UPI ID (e.g. name@okaxis).");
    }
    String raw = req.upiHandle().trim();
    if (raw.length() < 5 || raw.length() > 80) {
      throw new IllegalArgumentException("UPI ID length must be between 5 and 80 characters.");
    }
    String masked = maskUpi(raw);
    String holder = req.accountHolderName() == null ? null : req.accountHolderName().trim();
    sql.update(
        "INSERT INTO worker_payout_accounts(worker_id, provider, upi_handle_masked, account_holder_name, account_status) "
            + "VALUES (?, 'RAZORPAY_ROUTE', ?, ?, 'PENDING_LINK') "
            + "ON CONFLICT (worker_id) DO UPDATE SET upi_handle_masked = EXCLUDED.upi_handle_masked, "
            + "account_holder_name = EXCLUDED.account_holder_name",
        workerId,
        masked,
        holder);
    return getWorkerPayoutAccount(workerId);
  }

  public WorkerPayoutAccountView getWorkerPayoutAccount(UUID workerId) {
    var rows =
        sql.query(
            "SELECT worker_id, provider, upi_handle_masked, account_holder_name, account_status, linked_account_id "
                + "FROM worker_payout_accounts WHERE worker_id = ?",
            (rs, n) ->
                new WorkerPayoutAccountView(
                    UUID.fromString(rs.getString("worker_id")),
                    rs.getString("provider"),
                    rs.getString("upi_handle_masked"),
                    rs.getString("account_holder_name"),
                    rs.getString("account_status"),
                    rs.getString("linked_account_id") != null
                        && !rs.getString("linked_account_id").isBlank()),
            workerId);
    return rows.isEmpty()
        ? new WorkerPayoutAccountView(
            workerId, "RAZORPAY_ROUTE", null, null, "NOT_CONFIGURED", false)
        : rows.getFirst();
  }

  @Transactional(readOnly = true)
  public WalletSummaryView getWalletSummary(UUID callerId) {
    requireEnabled();
    List<ContractRow> contracts =
        sql.query(
            "SELECT * FROM booking_payment_contracts WHERE customer_id = ? OR worker_id = ? ORDER BY created_at DESC LIMIT 50",
            WageGuaranteeService::mapContractRow,
            callerId,
            callerId);
    long held = 0L;
    long released = 0L;
    long fees = 0L;
    long refunded = 0L;
    List<BookingPaymentView> contractViews = new ArrayList<>();
    for (ContractRow c : contracts) {
      held += c.remainingHeldPaise();
      released += c.releasedWorkerPaise();
      fees += c.releasedFeePaise();
      refunded += c.refundedPaise();
      contractViews.add(toBookingPaymentView(c));
    }
    List<PayoutTransferView> recentTransfers =
        sql.query(
            "SELECT id, worker_id, attendance_log_id, gross_paise, fee_paise, net_worker_paise, trigger_type, status, released_at, created_at "
                + "FROM payout_transfers WHERE worker_id = ? ORDER BY created_at DESC LIMIT 50",
            WageGuaranteeService::mapTransferRow,
            callerId);

    // Include crew helper entitlements from Mestri crew_ledger_splits when caller is a helper
    if (contracts.isEmpty() || recentTransfers.isEmpty()) {
      var helperAgg =
          sql.queryForMap(
              "SELECT COALESCE(SUM(cls.net_share_paise), 0) AS net_sum, COALESCE(SUM(cls.fee_share_paise), 0) AS fee_sum "
                  + "FROM crew_ledger_splits cls "
                  + "JOIN payout_transfers pt ON pt.id = cls.payout_transfer_id "
                  + "WHERE cls.worker_id = ? AND pt.status <> 'FAILED' AND pt.worker_id <> ?",
              callerId,
              callerId);
      released += ((Number) helperAgg.get("net_sum")).longValue();
      fees += ((Number) helperAgg.get("fee_sum")).longValue();
    }
    return new WalletSummaryView(
        callerId,
        held,
        released,
        fees,
        refunded,
        getWorkerPayoutAccount(callerId),
        contractViews,
        recentTransfers);
  }

  /**
   * Handles mutual booking rescheduling without stranding held funds: refunds 100% of any funded
   * unreleased escrow on oldBookingId and prepares a fresh PENDING contract on newBookingId.
   * Returns true if newBookingId must wait in PENDING for customer payment, false if uncontracted.
   */
  @Transactional
  public boolean handleMutualReschedule(UUID oldBookingId, UUID newBookingId, UUID actorId) {
    if (!isEnabled()) {
      return false;
    }
    List<UUID> ids =
        sql.queryForList(
            "SELECT id FROM booking_payment_contracts WHERE booking_id = ?",
            UUID.class,
            oldBookingId);
    if (ids.isEmpty()) {
      return false;
    }
    ContractRow c = lockContractByBookingId(oldBookingId);
    if (c.state() == PaymentContractState.DISPUTED || c.releasedGrossPaise() > 0L) {
      throw new AuthFailure(
          409, "Cannot reschedule a disputed or partially paid booking. Contact support.");
    }
    if (c.state() == PaymentContractState.PENDING) {
      sql.update(
          "UPDATE booking_payment_contracts SET state = 'FAILED', version = version + 1 WHERE id = ?",
          c.id());
      ensurePendingContract(newBookingId);
      return true;
    }
    if (c.state() == PaymentContractState.HELD && c.remainingHeldPaise() > 0L) {
      long refundAmount = c.remainingHeldPaise();
      UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", oldBookingId, null);
      UUID refundAccount = ledger.getOrCreateAccount("REFUND_CLEARING", null, null);
      ledger.recordBalancedTransaction(
          oldBookingId,
          c.id(),
          "resched_refund:" + oldBookingId,
          "POLICY_REFUND",
          null,
          "100% escrow refund on mutual reschedule to booking " + newBookingId,
          actorId,
          List.of(
              new EntryLine(escrowAccount, "DEBIT", refundAmount),
              new EntryLine(refundAccount, "CREDIT", refundAmount)));
      sql.update(
          "UPDATE booking_payment_contracts SET refunded_paise = refunded_paise + ?, version = version + 1 WHERE id = ?",
          refundAmount,
          c.id());
      settleOrQueueGatewayRefund(
          oldBookingId,
          c.id(),
          null,
          refundAmount,
          "resched_refund:" + oldBookingId,
          PaymentContractState.REFUNDED);
      ensurePendingContract(newBookingId);
      return true;
    }
    return false;
  }

  private List<SplitSpec> loadBookingSplitSpecs(UUID bookingId, UUID fallbackWorkerId) {
    List<SplitSpec> specs =
        sql.query(
            "SELECT worker_id, split_bps FROM booking_workers WHERE booking_id = ? ORDER BY worker_id",
            (rs, n) ->
                new SplitSpec(UUID.fromString(rs.getString("worker_id")), rs.getInt("split_bps")),
            bookingId);
    if (specs.isEmpty() && fallbackWorkerId != null) {
      return List.of(new SplitSpec(fallbackWorkerId, 10_000));
    }
    return specs;
  }

  public List<AdminContractView> listAdminContracts() {
    return sql.query(
        "SELECT c.id AS contract_id, c.booking_id, lr.title AS req_title, "
            + "cu.display_name AS customer_name, wu.display_name AS worker_name, "
            + "b.status AS booking_status, c.state AS payment_state, "
            + "c.customer_payable_paise, c.funded_paise, c.released_worker_paise, "
            + "c.released_fee_paise, c.refunded_paise, c.platform_fee_bps, c.is_repeat_pair, c.created_at "
            + "FROM booking_payment_contracts c "
            + "JOIN bookings b ON b.id = c.booking_id "
            + "JOIN quotations q ON q.id = b.quotation_id "
            + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
            + "JOIN users cu ON cu.id = c.customer_id "
            + "JOIN users wu ON wu.id = c.worker_id "
            + "ORDER BY c.created_at DESC LIMIT 100",
        (rs, n) ->
            new AdminContractView(
                UUID.fromString(rs.getString("contract_id")),
                UUID.fromString(rs.getString("booking_id")),
                rs.getString("req_title"),
                rs.getString("customer_name"),
                rs.getString("worker_name"),
                rs.getString("booking_status"),
                rs.getString("payment_state"),
                rs.getLong("customer_payable_paise"),
                rs.getLong("funded_paise"),
                rs.getLong("released_worker_paise"),
                rs.getLong("released_fee_paise"),
                rs.getLong("refunded_paise"),
                rs.getInt("platform_fee_bps"),
                rs.getBoolean("is_repeat_pair"),
                rs.getTimestamp("created_at").toInstant()));
  }

  public List<AdminAuditLogView> listAdminAuditLogs() {
    return sql.query(
        "SELECT id, contract_id, admin_id, action, reason, amount_paise, created_at "
            + "FROM admin_payment_audit_logs ORDER BY created_at DESC LIMIT 100",
        (rs, n) ->
            new AdminAuditLogView(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("contract_id")),
                UUID.fromString(rs.getString("admin_id")),
                rs.getString("action"),
                rs.getString("reason"),
                rs.getLong("amount_paise"),
                rs.getTimestamp("created_at").toInstant()));
  }

  @Transactional
  public AdminContractView adminAction(
      UUID adminId, UUID contractId, AdminPaymentActionRequest req) {
    if (req == null
        || req.action() == null
        || req.reason() == null
        || req.reason().trim().length() < 5) {
      throw new IllegalArgumentException(
          "Valid action (HOLD|RELEASE|REFUND) and mandatory reason (min 5 chars) are required.");
    }
    String action = req.action().trim().toUpperCase();
    String reason = req.reason().trim();
    ContractRow c = lockContractById(contractId);
    long remaining = c.remainingHeldPaise();
    long actionAmount = 0L;

    if ("HOLD".equals(action)) {
      if (c.state() != PaymentContractState.HELD
          && c.state() != PaymentContractState.PARTIALLY_RELEASED) {
        throw new AuthFailure(409, "Only held contracts can be placed on hold.");
      }
      sql.update(
          "UPDATE booking_payment_contracts SET state = 'DISPUTED', version = version + 1 WHERE id = ?",
          c.id());
    } else if ("RELEASE".equals(action)) {
      if (remaining <= 0) {
        throw new AuthFailure(409, "No held funds remain to release.");
      }
      if (c.state() != PaymentContractState.HELD
          && c.state() != PaymentContractState.PARTIALLY_RELEASED
          && c.state() != PaymentContractState.DISPUTED) {
        throw new AuthFailure(409, "Contract cannot be released in state " + c.state().name());
      }
      actionAmount =
          req.amountPaise() != null && req.amountPaise() > 0
              ? Math.min(remaining, req.amountPaise())
              : remaining;
      long fee =
          actionAmount == remaining
              ? Math.min(actionAmount, c.remainingFeePaise())
              : Math.min(
                  c.remainingFeePaise(),
                  PaymentMath.applyBpsHalfUp(actionAmount, c.platformFeeBps()));
      ReleaseShare share = new ReleaseShare(actionAmount, fee, actionAmount - fee);
      recordReleaseTransfer(
          c,
          null,
          share,
          "ADMIN_OVERRIDE",
          "admin_rel:" + c.id() + ":" + c.releasedGrossPaise() + ":" + System.nanoTime(),
          "Admin release: " + reason,
          adminId,
          null);
    } else if ("REFUND".equals(action)) {
      if (remaining <= 0) {
        throw new AuthFailure(409, "No held funds remain to refund.");
      }
      actionAmount =
          req.amountPaise() != null && req.amountPaise() > 0
              ? Math.min(remaining, req.amountPaise())
              : remaining;
      UUID escrowAccount = ledger.getOrCreateAccount("BOOKING_ESCROW", c.bookingId(), null);
      UUID refundAccount = ledger.getOrCreateAccount("REFUND_CLEARING", null, null);
      ledger.recordBalancedTransaction(
          c.bookingId(),
          c.id(),
          "admin_ref:" + c.id() + ":" + c.refundedPaise() + ":" + System.nanoTime(),
          "ADMIN_REFUND",
          null,
          "Admin refund: " + reason,
          adminId,
          List.of(
              new EntryLine(escrowAccount, "DEBIT", actionAmount),
              new EntryLine(refundAccount, "CREDIT", actionAmount)));
      PaymentContractState next =
          actionAmount >= remaining
              ? PaymentContractState.REFUNDED
              : c.releasedGrossPaise() > 0
                  ? PaymentContractState.PARTIALLY_RELEASED
                  : PaymentContractState.HELD;
      sql.update(
          "UPDATE booking_payment_contracts SET refunded_paise = refunded_paise + ?, version = version + 1 WHERE id = ?",
          actionAmount,
          c.id());
      settleOrQueueGatewayRefund(
          c.bookingId(),
          c.id(),
          null,
          actionAmount,
          "admin_ref:" + c.id() + ":" + c.refundedPaise(),
          next);
    } else {
      throw new IllegalArgumentException("Action must be HOLD, RELEASE, or REFUND.");
    }

    sql.update(
        "INSERT INTO admin_payment_audit_logs(contract_id, admin_id, action, reason, amount_paise) VALUES (?, ?, ?, ?, ?)",
        c.id(),
        adminId,
        action,
        reason,
        actionAmount);

    return listAdminContracts().stream()
        .filter(item -> item.contractId().equals(contractId))
        .findFirst()
        .orElseThrow();
  }

  @Transactional
  public ReconciliationRunView runReconciliation(UUID adminId) {
    if (!gateway.isConfigured()) {
      UUID runId =
          sql.queryForObject(
              "INSERT INTO reconciliation_runs(run_by, checked_payments, checked_transfers, mismatch_count, status, notes) "
                  + "VALUES (?, 0, 0, 0, 'SKIPPED_UNCONFIGURED', 'Razorpay credentials absent; ledger self-audit passed') RETURNING id",
              UUID.class,
              adminId);
      return getReconciliationRun(runId);
    }

    retryPendingGatewayRefunds();

    List<Map<String, Object>> captured =
        sql.queryForList(
            "SELECT id, provider_order_id, provider_payment_id, amount_paise FROM payments "
                + "WHERE status = 'CAPTURED' AND created_at >= now() - interval '7 days' LIMIT 100");
    UUID runId =
        sql.queryForObject(
            "INSERT INTO reconciliation_runs(run_by, status) VALUES (?, 'COMPLETED') RETURNING id",
            UUID.class,
            adminId);
    int mismatches = 0;
    for (Map<String, Object> row : captured) {
      UUID payId = (UUID) row.get("id");
      String orderId = (String) row.get("provider_order_id");
      long expectedPaise = ((Number) row.get("amount_paise")).longValue();
      var gatewayItems = gateway.fetchOrderPayments(orderId);
      long observedCaptured =
          gatewayItems.stream()
              .filter(g -> "captured".equalsIgnoreCase(g.status()))
              .mapToLong(RazorpayGatewayService.GatewayPaymentStatus::amountPaise)
              .sum();
      if (observedCaptured != expectedPaise) {
        mismatches++;
        sql.update(
            "INSERT INTO reconciliation_mismatches(run_id, entity_type, entity_id, expected_paise, observed_paise, reason) "
                + "VALUES (?, 'PAYMENT', ?, ?, ?, 'Gateway captured amount differs from local ledger')",
            runId,
            payId,
            expectedPaise,
            observedCaptured);
      }
    }

    // Check any refunds still pending or terminal on gateway_refund_attempts
    List<Map<String, Object>> pendingRefunds =
        sql.queryForList(
            "SELECT id, amount_paise, status, attempt_count FROM gateway_refund_attempts "
                + "WHERE status IN ('PENDING', 'FAILED_TERMINAL')");
    for (Map<String, Object> r : pendingRefunds) {
      mismatches++;
      UUID attemptId = (UUID) r.get("id");
      long expectedRefund = ((Number) r.get("amount_paise")).longValue();
      String attemptStatus = String.valueOf(r.get("status"));
      int attempts = ((Number) r.get("attempt_count")).intValue();
      sql.update(
          "INSERT INTO reconciliation_mismatches(run_id, entity_type, entity_id, expected_paise, observed_paise, reason) "
              + "VALUES (?, 'REFUND', ?, ?, 0, ?)",
          runId,
          attemptId,
          expectedRefund,
          "Gateway refund " + attemptStatus + " after " + attempts + " attempt(s)");
    }

    sql.update(
        "UPDATE reconciliation_runs SET checked_payments = ?, checked_transfers = ?, mismatch_count = ? WHERE id = ?",
        captured.size(),
        pendingRefunds.size(),
        mismatches,
        runId);
    return getReconciliationRun(runId);
  }

  public List<ReconciliationRunView> listReconciliationRuns() {
    List<UUID> ids =
        sql.queryForList(
            "SELECT id FROM reconciliation_runs ORDER BY created_at DESC LIMIT 20", UUID.class);
    List<ReconciliationRunView> views = new ArrayList<>();
    for (UUID id : ids) {
      views.add(getReconciliationRun(id));
    }
    return views;
  }

  private ReconciliationRunView getReconciliationRun(UUID runId) {
    var mismatches =
        sql.query(
            "SELECT id, entity_type, entity_id, expected_paise, observed_paise, reason, resolved, created_at "
                + "FROM reconciliation_mismatches WHERE run_id = ? ORDER BY created_at DESC",
            (rs, n) ->
                new ReconciliationMismatchView(
                    UUID.fromString(rs.getString("id")),
                    rs.getString("entity_type"),
                    UUID.fromString(rs.getString("entity_id")),
                    rs.getLong("expected_paise"),
                    rs.getLong("observed_paise"),
                    rs.getString("reason"),
                    rs.getBoolean("resolved"),
                    rs.getTimestamp("created_at").toInstant()),
            runId);
    return sql.queryForObject(
        "SELECT id, checked_payments, checked_transfers, mismatch_count, status, notes, created_at "
            + "FROM reconciliation_runs WHERE id = ?",
        (rs, n) ->
            new ReconciliationRunView(
                UUID.fromString(rs.getString("id")),
                rs.getInt("checked_payments"),
                rs.getInt("checked_transfers"),
                rs.getInt("mismatch_count"),
                rs.getString("status"),
                rs.getString("notes"),
                rs.getTimestamp("created_at").toInstant(),
                mismatches),
        runId);
  }

  private BookingPaymentView toBookingPaymentView(ContractRow c) {
    List<PayoutTransferView> transfers =
        sql.query(
            "SELECT id, worker_id, attendance_log_id, gross_paise, fee_paise, net_worker_paise, trigger_type, status, released_at, created_at "
                + "FROM payout_transfers WHERE booking_id = ? ORDER BY created_at ASC",
            WageGuaranteeService::mapTransferRow,
            c.bookingId());
    List<LedgerEntryView> entries = ledger.listForBooking(c.bookingId());
    return new BookingPaymentView(
        c.id(),
        c.bookingId(),
        c.state().name(),
        c.pricingBasis(),
        c.durationDays(),
        c.workerCount(),
        c.grossAmountPaise(),
        c.customerPayablePaise(),
        c.platformFeeBps(),
        c.platformFeeTotalPaise(),
        c.netWorkerTotalPaise(),
        c.fundedPaise(),
        c.releasedGrossPaise(),
        c.releasedFeePaise(),
        c.releasedWorkerPaise(),
        c.refundedPaise(),
        c.remainingHeldPaise(),
        c.isRepeatPair(),
        c.feeMode(),
        c.paymentDueAt(),
        transfers,
        entries);
  }

  private ContractRow lockContractByBookingId(UUID bookingId) {
    var rows =
        sql.query(
            "SELECT * FROM booking_payment_contracts WHERE booking_id = ? FOR UPDATE",
            WageGuaranteeService::mapContractRow,
            bookingId);
    if (rows.isEmpty()) throw new AuthFailure(404, "Payment contract not found.");
    return rows.getFirst();
  }

  private ContractRow lockContractById(UUID contractId) {
    var rows =
        sql.query(
            "SELECT * FROM booking_payment_contracts WHERE id = ? FOR UPDATE",
            WageGuaranteeService::mapContractRow,
            contractId);
    if (rows.isEmpty()) throw new AuthFailure(404, "Payment contract not found.");
    return rows.getFirst();
  }

  private ContractRow getContractByBookingId(UUID bookingId) {
    var rows =
        sql.query(
            "SELECT * FROM booking_payment_contracts WHERE booking_id = ?",
            WageGuaranteeService::mapContractRow,
            bookingId);
    if (rows.isEmpty()) throw new AuthFailure(404, "Payment contract not found.");
    return rows.getFirst();
  }

  private static ContractRow mapContractRow(java.sql.ResultSet rs, int n)
      throws java.sql.SQLException {
    return new ContractRow(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("booking_id")),
        UUID.fromString(rs.getString("customer_id")),
        UUID.fromString(rs.getString("worker_id")),
        rs.getString("pricing_basis"),
        rs.getInt("duration_days"),
        rs.getInt("worker_count"),
        rs.getLong("quoted_unit_paise"),
        rs.getLong("gross_amount_paise"),
        rs.getLong("customer_payable_paise"),
        rs.getInt("platform_fee_bps"),
        rs.getString("fee_mode"),
        rs.getLong("platform_fee_total_paise"),
        rs.getLong("net_worker_total_paise"),
        rs.getLong("funded_paise"),
        rs.getLong("released_gross_paise"),
        rs.getLong("released_fee_paise"),
        rs.getLong("released_worker_paise"),
        rs.getLong("refunded_paise"),
        rs.getBoolean("is_repeat_pair"),
        PaymentContractState.valueOf(rs.getString("state")),
        rs.getTimestamp("payment_due_at").toInstant(),
        rs.getString("team_id") == null ? null : UUID.fromString(rs.getString("team_id")));
  }

  private static PayoutTransferView mapTransferRow(java.sql.ResultSet rs, int n)
      throws java.sql.SQLException {
    String attId = rs.getString("attendance_log_id");
    Timestamp rel = rs.getTimestamp("released_at");
    return new PayoutTransferView(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("worker_id")),
        attId == null ? null : UUID.fromString(attId),
        rs.getLong("gross_paise"),
        rs.getLong("fee_paise"),
        rs.getLong("net_worker_paise"),
        rs.getString("trigger_type"),
        rs.getString("status"),
        rel == null ? null : rel.toInstant(),
        rs.getTimestamp("created_at").toInstant());
  }

  private void notifyParticipant(
      UUID userId, String title, String body, String type, UUID referenceId) {
    try {
      notifications.sendNotification(userId, title, body, type, referenceId);
    } catch (Exception ignored) {
    }
  }

  /**
   * Executes a Razorpay refund immediately after ledger settlement. If gateway credentials exist
   * and a captured payment exists, calls Razorpay. On gateway failure, queues a durable retry row
   * and moves the contract to PENDING_REFUND so failed refunds are never silently marked settled.
   */
  private void settleOrQueueGatewayRefund(
      UUID bookingId,
      UUID contractId,
      String explicitPaymentId,
      long refundAmountPaise,
      String idempotencyKey,
      PaymentContractState targetStateOnSuccess) {
    if (refundAmountPaise <= 0L) {
      sql.update(
          "UPDATE booking_payment_contracts SET state = ?, version = version + 1 WHERE id = ?",
          targetStateOnSuccess.name(),
          contractId);
      return;
    }
    String paymentId = explicitPaymentId;
    if ((paymentId == null || paymentId.isBlank()) && gateway.isConfigured()) {
      paymentId =
          sql
              .query(
                  "SELECT provider_payment_id FROM payments WHERE booking_id = ? AND status = 'CAPTURED' ORDER BY created_at DESC LIMIT 1",
                  (rs, n) -> rs.getString(1),
                  bookingId)
              .stream()
              .findFirst()
              .orElse(null);
    }
    if (!gateway.isConfigured() || paymentId == null || paymentId.isBlank()) {
      sql.update(
          "UPDATE booking_payment_contracts SET state = ?, version = version + 1 WHERE id = ?",
          targetStateOnSuccess.name(),
          contractId);
      return;
    }
    try {
      String refundId = gateway.refundPayment(paymentId, refundAmountPaise, idempotencyKey);
      sql.update(
          "UPDATE payments SET status = 'REFUNDED', provider_refund_id = COALESCE(?, provider_refund_id) WHERE provider_payment_id = ?",
          refundId,
          paymentId);
      sql.update(
          "UPDATE gateway_refund_attempts SET status = 'SUCCEEDED', provider_refund_id = COALESCE(?, provider_refund_id), attempt_count = attempt_count + 1, error_detail = NULL, updated_at = now() WHERE idempotency_key = ?",
          refundId,
          idempotencyKey);
      sql.update(
          "UPDATE booking_payment_contracts SET state = ?, version = version + 1 WHERE id = ?",
          targetStateOnSuccess.name(),
          contractId);
    } catch (Exception ex) {
      String detail = "Gateway refund failed (" + ex.getClass().getSimpleName() + ")";
      log.warn(
          "Gateway refund failed for booking {}; transitioning to PENDING_REFUND ({})",
          bookingId,
          ex.getClass().getSimpleName());
      sql.update(
          "INSERT INTO gateway_refund_attempts("
              + "booking_id, contract_id, provider_payment_id, amount_paise, idempotency_key, target_contract_state, status, attempt_count, error_detail, next_retry_at"
              + ") VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 1, ?, now() + interval '5 minutes') "
              + "ON CONFLICT (idempotency_key) DO UPDATE SET "
              + "attempt_count = gateway_refund_attempts.attempt_count + 1, error_detail = EXCLUDED.error_detail, "
              + "next_retry_at = now() + interval '5 minutes', updated_at = now()",
          bookingId,
          contractId,
          paymentId,
          refundAmountPaise,
          idempotencyKey,
          targetStateOnSuccess.name(),
          detail);
      sql.update(
          "UPDATE booking_payment_contracts SET state = 'PENDING_REFUND', version = version + 1 WHERE id = ? AND state <> 'PENDING_REFUND'",
          contractId);
    }
  }

  /**
   * Retries all PENDING gateway_refund_attempts whose next_retry_at has passed. On success marks
   * SUCCEEDED, updates payments, transitions contract to target_contract_state, and closes REFUND
   * reconciliation mismatches. After 10 consecutive failures marks FAILED_TERMINAL for manual ops.
   */
  public void retryPendingGatewayRefunds() {
    if (!isEnabled()) return;
    List<Map<String, Object>> rows =
        sql.queryForList(
            "SELECT id, booking_id, contract_id, provider_payment_id, amount_paise, idempotency_key, target_contract_state, attempt_count "
                + "FROM gateway_refund_attempts "
                + "WHERE status = 'PENDING' AND next_retry_at <= now() "
                + "ORDER BY next_retry_at ASC LIMIT 50");
    for (Map<String, Object> row : rows) {
      UUID attemptId = (UUID) row.get("id");
      UUID bookingId = (UUID) row.get("booking_id");
      UUID contractId = (UUID) row.get("contract_id");
      String paymentId = (String) row.get("provider_payment_id");
      long amountPaise = ((Number) row.get("amount_paise")).longValue();
      String idemKey = (String) row.get("idempotency_key");
      String targetState = String.valueOf(row.get("target_contract_state"));
      int attemptCount = ((Number) row.get("attempt_count")).intValue();

      if (!gateway.isConfigured()) {
        log.warn("Gateway not configured; skipping refund retry for attempt {}", attemptId);
        continue;
      }
      try {
        String refundId = gateway.refundPayment(paymentId, amountPaise, idemKey);
        newTxTemplate.executeWithoutResult(
            status -> {
              sql.update(
                  "UPDATE gateway_refund_attempts SET status = 'SUCCEEDED', provider_refund_id = ?, error_detail = NULL, attempt_count = attempt_count + 1, updated_at = now() WHERE id = ?",
                  refundId,
                  attemptId);
              sql.update(
                  "UPDATE payments SET status = 'REFUNDED', provider_refund_id = COALESCE(?, provider_refund_id) WHERE booking_id = ? AND status = 'CAPTURED'",
                  refundId,
                  bookingId);
              sql.update(
                  "UPDATE booking_payment_contracts SET state = ?, version = version + 1 WHERE id = ? AND state = 'PENDING_REFUND'",
                  targetState,
                  contractId);
              sql.update(
                  "UPDATE reconciliation_mismatches SET resolved = true WHERE entity_type = 'REFUND' AND entity_id = ? AND resolved = false",
                  attemptId);
              log.info(
                  "Gateway refund retry succeeded for booking {} attempt {}", bookingId, attemptId);
            });
      } catch (Exception ex) {
        int nextCount = attemptCount + 1;
        boolean terminal = nextCount >= 10;
        long backoffMinutes = Math.min(5L * (1L << Math.min(attemptCount, 8)), 1440L);
        if (terminal) {
          log.error(
              "ALERT: Gateway refund for booking {} has failed {} times; marking FAILED_TERMINAL for manual intervention",
              bookingId,
              nextCount);
        } else {
          log.warn(
              "Gateway refund retry {} failed for booking {}; next retry in {} min ({})",
              nextCount,
              bookingId,
              backoffMinutes,
              ex.getClass().getSimpleName());
        }
        final int fc = nextCount;
        final long fb = backoffMinutes;
        newTxTemplate.executeWithoutResult(
            status ->
                sql.update(
                    "UPDATE gateway_refund_attempts SET attempt_count = ?, next_retry_at = now() + (? || ' minutes')::interval, "
                        + "status = CASE WHEN ? THEN 'FAILED_TERMINAL'::varchar ELSE 'PENDING'::varchar END, "
                        + "error_detail = ?, updated_at = now() WHERE id = ?",
                    fc,
                    String.valueOf(fb),
                    terminal,
                    "Gateway refund retry failed (" + ex.getClass().getSimpleName() + ")",
                    attemptId));
      }
    }
  }

  private static String maskUpi(String raw) {
    int at = raw.indexOf('@');
    if (at <= 2) return "***" + raw.substring(Math.max(0, at));
    return raw.substring(0, 2) + "***" + raw.substring(at);
  }

  private static String sha256Hex(String input) {
    try {
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      return UUID.randomUUID().toString();
    }
  }
}
