package in.nammacrew.payment;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface PaymentDTOs {

  record QuotePaymentPreview(
      UUID quoteId,
      long quotedUnitPaise,
      String pricingBasis,
      int durationDays,
      int workerCount,
      long grossAmountPaise,
      long customerPayablePaise,
      int platformFeeBps,
      long platformFeePaise,
      long netWorkerPaise,
      boolean isRepeatPair,
      String feeMode,
      String cancellationPolicySummary,
      boolean gatewayConfigured) {}

  record CheckoutOrderResponse(
      UUID bookingId,
      UUID paymentId,
      String providerOrderId,
      long amountPaise,
      String currency,
      String razorpayKeyId,
      Instant paymentDueAt,
      QuotePaymentPreview breakdown) {}

  record VerifyPaymentRequest(
      String razorpayOrderId,
      String razorpayPaymentId,
      String razorpaySignature,
      String idempotencyKey) {}

  record LedgerEntryView(
      UUID id,
      UUID transactionId,
      String txType,
      String accountType,
      String entryType,
      long amountPaise,
      String note,
      Instant createdAt) {}

  record PayoutTransferView(
      UUID id,
      UUID workerId,
      UUID attendanceLogId,
      long grossPaise,
      long feePaise,
      long netWorkerPaise,
      String triggerType,
      String status,
      Instant releasedAt,
      Instant createdAt) {}

  record BookingPaymentView(
      UUID contractId,
      UUID bookingId,
      String state,
      String pricingBasis,
      int durationDays,
      int workerCount,
      long grossAmountPaise,
      long customerPayablePaise,
      int platformFeeBps,
      long platformFeeTotalPaise,
      long netWorkerTotalPaise,
      long fundedPaise,
      long releasedGrossPaise,
      long releasedFeePaise,
      long releasedWorkerPaise,
      long refundedPaise,
      long remainingHeldPaise,
      boolean isRepeatPair,
      String feeMode,
      Instant paymentDueAt,
      List<PayoutTransferView> transfers,
      List<LedgerEntryView> ledgerEntries) {}

  record SavePayoutAccountRequest(String upiHandle, String accountHolderName) {}

  record WorkerPayoutAccountView(
      UUID workerId,
      String provider,
      String upiHandleMasked,
      String accountHolderName,
      String accountStatus,
      boolean routeLinked) {}

  record WalletSummaryView(
      UUID userId,
      long heldEscrowPaise,
      long releasedNetPaise,
      long totalFeePaise,
      long refundedPaise,
      WorkerPayoutAccountView payoutAccount,
      List<BookingPaymentView> contracts,
      List<PayoutTransferView> recentTransfers) {}

  record AdminContractView(
      UUID contractId,
      UUID bookingId,
      String requirementTitle,
      String customerName,
      String workerName,
      String bookingStatus,
      String paymentState,
      long customerPayablePaise,
      long fundedPaise,
      long releasedWorkerPaise,
      long releasedFeePaise,
      long refundedPaise,
      int platformFeeBps,
      boolean isRepeatPair,
      Instant createdAt) {}

  record AdminPaymentActionRequest(String action, String reason, Long amountPaise) {}

  record AdminAuditLogView(
      UUID id,
      UUID contractId,
      UUID adminId,
      String action,
      String reason,
      long amountPaise,
      Instant createdAt) {}

  record ReconciliationMismatchView(
      UUID id,
      String entityType,
      UUID entityId,
      long expectedPaise,
      long observedPaise,
      String reason,
      boolean resolved,
      Instant createdAt) {}

  record ReconciliationRunView(
      UUID id,
      int checkedPayments,
      int checkedTransfers,
      int mismatchCount,
      String status,
      String notes,
      Instant createdAt,
      List<ReconciliationMismatchView> mismatches) {}
}
