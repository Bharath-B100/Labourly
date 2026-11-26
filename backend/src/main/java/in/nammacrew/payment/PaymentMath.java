package in.nammacrew.payment;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Deterministic integer-paise monetary arithmetic. All values remain exact BIGINT paise (1 INR =
 * 100 paise) with zero floating-point operations.
 */
public final class PaymentMath {

  public record ContractAmounts(
      long quotedUnitPaise,
      long grossPaise,
      long customerPayablePaise,
      long platformFeeTotalPaise,
      long netWorkerTotalPaise) {}

  public record ReleaseShare(long grossPaise, long feePaise, long netWorkerPaise) {}

  public record CancellationSplit(long customerRefundPaise, long workerCompensationPaise) {}

  public record SplitSpec(UUID workerId, int splitBps) {}

  public record MemberAllocation(UUID workerId, int splitBps, long amountPaise) {}

  public record CrewMemberReleaseShare(
      UUID workerId, int splitBps, long grossPaise, long feePaise, long netPaise) {}

  private PaymentMath() {}

  public static long rupeesToPaise(BigDecimal amount) {
    if (amount == null || amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 2) {
      throw new IllegalArgumentException(
          "Amount must be strictly positive with at most 2 decimal places.");
    }
    return amount.movePointRight(2).longValueExact();
  }

  public static long computeGrossPaise(
      long unitPaise, String pricingBasis, int durationDays, int workerCount) {
    if (unitPaise <= 0 || durationDays <= 0 || workerCount <= 0) {
      throw new IllegalArgumentException(
          "Unit paise, duration days, and worker count must be > 0.");
    }
    return switch (pricingBasis) {
      case "FIXED_TOTAL" -> unitPaise;
      case "PER_DAY" -> Math.multiplyExact(unitPaise, (long) durationDays);
      case "PER_WORKER_PER_DAY" ->
          Math.multiplyExact(
              Math.multiplyExact(unitPaise, (long) durationDays), (long) workerCount);
      default -> throw new IllegalArgumentException("Unsupported pricing basis: " + pricingBasis);
    };
  }

  public static long applyBpsHalfUp(long basePaise, int bps) {
    if (basePaise < 0 || bps < 0 || bps > 10_000) {
      throw new IllegalArgumentException("Invalid base paise or basis points.");
    }
    long multiplied = Math.multiplyExact(basePaise, (long) bps);
    return Math.addExact(multiplied, 5_000L) / 10_000L;
  }

  public static ContractAmounts computeContractTerms(
      long unitPaise,
      String pricingBasis,
      int durationDays,
      int workerCount,
      int feeBps,
      int gstOnFeeBps,
      String feeMode) {
    long gross = computeGrossPaise(unitPaise, pricingBasis, durationDays, workerCount);
    long baseFee = applyBpsHalfUp(gross, feeBps);
    long gst = gstOnFeeBps > 0 ? applyBpsHalfUp(baseFee, gstOnFeeBps) : 0L;
    long totalFee = Math.addExact(baseFee, gst);
    if ("ADD_ON_CUSTOMER".equals(feeMode)) {
      long customerPayable = Math.addExact(gross, totalFee);
      return new ContractAmounts(unitPaise, gross, customerPayable, totalFee, gross);
    }
    if (!"DEDUCT_FROM_GROSS".equals(feeMode)) {
      throw new IllegalArgumentException("Unsupported fee mode: " + feeMode);
    }
    long netWorker = Math.subtractExact(gross, totalFee);
    return new ContractAmounts(unitPaise, gross, gross, totalFee, netWorker);
  }

  public static ReleaseShare computeDayRelease(
      long customerPayablePaise,
      long remainingUnreleasedPaise,
      long remainingFeePaise,
      int durationDays,
      int alreadySettledDays,
      int platformFeeBps,
      String attendanceStatus) {
    if (remainingUnreleasedPaise <= 0) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    if ("ABSENT".equalsIgnoreCase(attendanceStatus)) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    long dayUnit = customerPayablePaise / durationDays;
    long targetGross;
    if ("HALF_DAY".equalsIgnoreCase(attendanceStatus)) {
      targetGross = Math.min(remainingUnreleasedPaise, dayUnit / 2L);
    } else if ("PRESENT".equalsIgnoreCase(attendanceStatus)) {
      if (alreadySettledDays + 1 >= durationDays) {
        targetGross = remainingUnreleasedPaise;
      } else {
        targetGross = Math.min(remainingUnreleasedPaise, dayUnit);
      }
    } else {
      throw new IllegalArgumentException("Invalid attendance status: " + attendanceStatus);
    }
    if (targetGross <= 0) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    long feePaise =
        targetGross == remainingUnreleasedPaise
            ? Math.min(targetGross, remainingFeePaise)
            : Math.min(remainingFeePaise, applyBpsHalfUp(targetGross, platformFeeBps));
    long netWorker = Math.subtractExact(targetGross, feePaise);
    return new ReleaseShare(targetGross, feePaise, netWorker);
  }

  public static ReleaseShare computeFinalRelease(
      long remainingUnreleasedPaise, long remainingFeePaise) {
    if (remainingUnreleasedPaise <= 0) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    long fee = Math.min(remainingUnreleasedPaise, Math.max(0L, remainingFeePaise));
    long net = Math.subtractExact(remainingUnreleasedPaise, fee);
    return new ReleaseShare(remainingUnreleasedPaise, fee, net);
  }

  public static CancellationSplit computeCancellationSplit(
      long remainingUnreleasedPaise, int refundBps, int workerCompBps) {
    if (remainingUnreleasedPaise <= 0) {
      return new CancellationSplit(0L, 0L);
    }
    if (refundBps + workerCompBps > 10_000) {
      throw new IllegalArgumentException("Cancellation split exceeds 10000 bps.");
    }
    long comp = applyBpsHalfUp(remainingUnreleasedPaise, workerCompBps);
    long refund =
        refundBps == 10_000 && workerCompBps == 0
            ? remainingUnreleasedPaise
            : Math.min(
                remainingUnreleasedPaise - comp,
                applyBpsHalfUp(remainingUnreleasedPaise, refundBps));
    return new CancellationSplit(refund, comp);
  }

  public static void validateCrewSplits(List<SplitSpec> specs) {
    if (specs == null || specs.size() < 2) {
      throw new IllegalArgumentException("A crew split requires at least 2 active team members.");
    }
    Set<UUID> seen = new HashSet<>();
    int totalBps = 0;
    for (SplitSpec spec : specs) {
      if (spec == null || spec.workerId() == null) {
        throw new IllegalArgumentException("Every split member must specify a valid workerId.");
      }
      if (!seen.add(spec.workerId())) {
        throw new IllegalArgumentException("Duplicate worker in crew split configuration.");
      }
      if (spec.splitBps() < 1 || spec.splitBps() > 9_999) {
        throw new IllegalArgumentException(
            "Each crew member split must be between 1 and 9999 bps.");
      }
      totalBps += spec.splitBps();
    }
    if (totalBps != 10_000) {
      throw new IllegalArgumentException(
          "Crew member splits must sum exactly to 10000 bps (100%). Current total: " + totalBps);
    }
  }

  /**
   * Allocates an exact integer-paise total across crew members proportional to basis points,
   * assigning any sub-paisa rounding remainder deterministically to the Crew Lead (or first entry).
   */
  public static List<MemberAllocation> allocateByBps(
      long totalPaise, UUID leadWorkerId, List<SplitSpec> specs) {
    if (totalPaise < 0 || specs == null || specs.isEmpty()) {
      throw new IllegalArgumentException("Total paise must be >= 0 with non-empty splits.");
    }
    int sumBps = 0;
    for (SplitSpec s : specs) {
      if (s.splitBps() < 1 || s.splitBps() > 10_000) {
        throw new IllegalArgumentException("Split bps must be between 1 and 10000.");
      }
      sumBps += s.splitBps();
    }
    if (sumBps != 10_000) {
      throw new IllegalArgumentException("Splits must sum to 10000 bps (found " + sumBps + ").");
    }

    long[] shares = new long[specs.size()];
    long allocated = 0L;
    int leadIdx = 0;
    for (int i = 0; i < specs.size(); i++) {
      SplitSpec spec = specs.get(i);
      if (leadWorkerId != null && leadWorkerId.equals(spec.workerId())) {
        leadIdx = i;
      }
      shares[i] = Math.multiplyExact(totalPaise, (long) spec.splitBps()) / 10_000L;
      allocated = Math.addExact(allocated, shares[i]);
    }
    long remainder = Math.subtractExact(totalPaise, allocated);
    shares[leadIdx] = Math.addExact(shares[leadIdx], remainder);

    List<MemberAllocation> result = new ArrayList<>(specs.size());
    for (int i = 0; i < specs.size(); i++) {
      SplitSpec spec = specs.get(i);
      result.add(new MemberAllocation(spec.workerId(), spec.splitBps(), shares[i]));
    }
    return result;
  }

  /**
   * Computes a single crew member's attendance release share so summing all members across all days
   * equals the exact contract payable amount without rounding drift or premature escrow depletion.
   */
  public static ReleaseShare computeCrewMemberDayRelease(
      long memberPlannedGrossPaise,
      long memberReleasedGrossPaise,
      long remainingContractHeldPaise,
      long remainingContractFeePaise,
      int durationDays,
      int memberSettledDays,
      int platformFeeBps,
      String attendanceStatus) {
    if (remainingContractHeldPaise <= 0 || memberPlannedGrossPaise <= 0 || durationDays <= 0) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    if ("ABSENT".equalsIgnoreCase(attendanceStatus)) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    long workerRemaining =
        Math.min(
            remainingContractHeldPaise,
            Math.max(0L, Math.subtractExact(memberPlannedGrossPaise, memberReleasedGrossPaise)));
    if (workerRemaining <= 0) {
      return new ReleaseShare(0L, 0L, 0L);
    }

    long dayUnit = memberPlannedGrossPaise / durationDays;
    long targetGross;
    if ("HALF_DAY".equalsIgnoreCase(attendanceStatus)) {
      long half = dayUnit / 2L;
      targetGross =
          half > 0 ? Math.min(workerRemaining, half) : Math.min(workerRemaining, workerRemaining);
    } else if ("PRESENT".equalsIgnoreCase(attendanceStatus)) {
      if (memberSettledDays + 1 >= durationDays) {
        targetGross = workerRemaining;
      } else {
        targetGross = dayUnit > 0 ? Math.min(workerRemaining, dayUnit) : workerRemaining;
      }
    } else {
      throw new IllegalArgumentException("Invalid attendance status: " + attendanceStatus);
    }

    if (targetGross <= 0) {
      return new ReleaseShare(0L, 0L, 0L);
    }
    long feePaise =
        targetGross == remainingContractHeldPaise
            ? Math.min(targetGross, remainingContractFeePaise)
            : Math.min(remainingContractFeePaise, applyBpsHalfUp(targetGross, platformFeeBps));
    long netWorker = Math.subtractExact(targetGross, feePaise);
    return new ReleaseShare(targetGross, feePaise, netWorker);
  }

  /**
   * Splits a whole-team release proportionally so every member has fee + net == gross and column
   * sums match the contract release exactly.
   */
  public static List<CrewMemberReleaseShare> splitReleaseAcrossTeam(
      ReleaseShare totalRelease, UUID leadWorkerId, List<SplitSpec> specs) {
    if (totalRelease == null || totalRelease.grossPaise() <= 0) {
      return List.of();
    }
    List<MemberAllocation> netAllocs =
        allocateByBps(totalRelease.netWorkerPaise(), leadWorkerId, specs);
    List<MemberAllocation> feeAllocs = allocateByBps(totalRelease.feePaise(), leadWorkerId, specs);
    List<CrewMemberReleaseShare> lines = new ArrayList<>(specs.size());
    for (int i = 0; i < specs.size(); i++) {
      long net = netAllocs.get(i).amountPaise();
      long fee = feeAllocs.get(i).amountPaise();
      lines.add(
          new CrewMemberReleaseShare(
              specs.get(i).workerId(), specs.get(i).splitBps(), Math.addExact(net, fee), fee, net));
    }
    return lines;
  }
}
