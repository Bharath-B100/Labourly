package in.nammacrew.marketplace;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface QuotationDTOs {

  record MemberSplitInput(UUID workerId, int splitBps, String roleLabel) {}

  record QuoteMemberSplitView(UUID workerId, String workerName, int splitBps, String roleLabel) {}

  record SubmitQuoteRequest(
      BigDecimal amount,
      String pricingBasis,
      Instant startsAt,
      int durationDays,
      String workerNote,
      UUID teamId,
      List<MemberSplitInput> memberSplits) {
    public SubmitQuoteRequest(
        BigDecimal amount,
        String pricingBasis,
        Instant startsAt,
        int durationDays,
        String workerNote) {
      this(amount, pricingBasis, startsAt, durationDays, workerNote, null, null);
    }
  }

  record QuoteView(
      UUID id,
      UUID requirementId,
      UUID workerId,
      BigDecimal amount,
      String currency,
      String pricingBasis,
      Instant startsAt,
      int durationDays,
      String workerNote,
      String status,
      Instant createdAt,
      // Joined fields
      String workerName,
      String primaryTrade,
      String requirementTitle,
      UUID bookingId,
      String bookingStatus,
      UUID teamId,
      String teamName,
      List<QuoteMemberSplitView> memberSplits) {
    public QuoteView(
        UUID id,
        UUID requirementId,
        UUID workerId,
        BigDecimal amount,
        String currency,
        String pricingBasis,
        Instant startsAt,
        int durationDays,
        String workerNote,
        String status,
        Instant createdAt,
        String workerName,
        String primaryTrade,
        String requirementTitle,
        UUID bookingId,
        String bookingStatus) {
      this(
          id,
          requirementId,
          workerId,
          amount,
          currency,
          pricingBasis,
          startsAt,
          durationDays,
          workerNote,
          status,
          createdAt,
          workerName,
          primaryTrade,
          requirementTitle,
          bookingId,
          bookingStatus,
          null,
          null,
          List.of());
    }
  }
}
