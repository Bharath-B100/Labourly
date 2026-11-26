package in.nammacrew.dispute;

import in.nammacrew.payment.PaymentDTOs.BookingPaymentView;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface DisputeDTOs {

  record OpenDisputeRequest(String reasonCode, String description, List<UUID> mediaIds) {}

  record WorkerRespondDisputeRequest(
      String responseNote,
      boolean offerFreeRework,
      Instant reworkProposedAt,
      List<UUID> mediaIds) {}

  record AddEvidenceRequest(UUID mediaId, String note) {}

  record AdminResolveDisputeRequest(
      String resolutionType,
      long workerReleasePaise,
      long customerRefundPaise,
      String resolutionNote,
      boolean flagCustomerAbuse,
      boolean flagWorkerAbuse,
      String abuseNote) {}

  record EvidenceItemView(
      UUID id,
      UUID submittedBy,
      String submittedByName,
      String submittedByRole,
      UUID mediaId,
      String mediaUrl,
      String note,
      Instant createdAt) {}

  record DisputeView(
      UUID id,
      UUID bookingId,
      UUID contractId,
      UUID openedBy,
      String openerName,
      UUID respondentId,
      String respondentName,
      String reasonCode,
      String description,
      String status,
      String workerResponseNote,
      boolean reworkOffered,
      Instant reworkProposedAt,
      String resolutionType,
      String resolutionNote,
      long workerReleasePaise,
      long customerRefundPaise,
      Instant slaRespondBy,
      Instant slaResolveBy,
      boolean respondOverdue,
      boolean resolveOverdue,
      UUID resolvedBy,
      Instant resolvedAt,
      Instant createdAt,
      List<EvidenceItemView> evidence) {}

  record DisputeSummaryView(
      UUID id,
      UUID bookingId,
      String requirementTitle,
      String openerName,
      String respondentName,
      String reasonCode,
      String status,
      boolean reworkOffered,
      String resolutionType,
      long remainingHeldPaise,
      Instant slaRespondBy,
      Instant slaResolveBy,
      boolean respondOverdue,
      boolean resolveOverdue,
      Instant createdAt) {}

  record AttendanceSnapshotView(
      UUID id,
      String workDate,
      String status,
      String markedByName,
      Instant confirmedAt,
      String note) {}

  record ChatMessageSnapshotView(
      UUID id, UUID senderId, String senderName, String senderRole, String body, Instant sentAt) {}

  record AbuseFlagView(
      UUID id,
      UUID userId,
      String userName,
      String flagType,
      String note,
      boolean active,
      Instant createdAt) {}

  record AdminDisputeDossierView(
      DisputeView dispute,
      String requirementTitle,
      String city,
      String district,
      String bookingStatus,
      String pricingBasis,
      BigDecimal agreedAmountInr,
      Instant startsAt,
      Instant endsAt,
      BookingPaymentView payment,
      List<AttendanceSnapshotView> attendanceLogs,
      List<ChatMessageSnapshotView> chatTranscript,
      int customerDisputesLast90Days,
      int workerDisputesLast90Days,
      List<AbuseFlagView> abuseFlags) {}
}
