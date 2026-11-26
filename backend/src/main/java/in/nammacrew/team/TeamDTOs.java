package in.nammacrew.team;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface TeamDTOs {

  record CreateTeamRequest(
      String name, UUID primaryTradeId, String city, String district, String stateCode) {}

  record InviteMemberRequest(
      String phone, UUID workerId, String roleLabel, Integer defaultSplitBps) {}

  record RespondInviteRequest(String decision) {}

  record UpdateTeamSplitsRequest(List<MemberSplitEntry> splits) {}

  record MemberSplitEntry(UUID workerId, int splitBps) {}

  record TeamMemberView(
      UUID workerId,
      String workerName,
      String phoneMasked,
      String status,
      String roleLabel,
      Integer defaultSplitBps,
      String passportTier,
      boolean availableNow,
      Instant respondedAt,
      Instant invitedAt) {}

  record TeamView(
      UUID id,
      String name,
      UUID ownerId,
      String ownerName,
      boolean active,
      UUID primaryTradeId,
      String primaryTradeName,
      String city,
      String district,
      String stateCode,
      int activeMemberCount,
      Instant createdAt,
      List<TeamMemberView> members) {}

  record PendingTeamInviteView(
      UUID teamId,
      String teamName,
      UUID leadWorkerId,
      String leadWorkerName,
      String roleLabel,
      Integer proposedSplitBps,
      String city,
      Instant invitedAt) {}

  record TeamOverviewResponse(
      boolean isCrewLead,
      List<TeamView> leadTeams,
      List<TeamView> memberTeams,
      List<PendingTeamInviteView> pendingInvites) {}

  record CrewSplitLedgerItemView(
      UUID id,
      UUID bookingId,
      String requirementTitle,
      String teamName,
      UUID leadWorkerId,
      String leadWorkerName,
      int splitBps,
      long grossSharePaise,
      long feeSharePaise,
      long netSharePaise,
      String workDate,
      String triggerType,
      String status,
      Instant createdAt) {}

  record CrewBookingSplitMemberView(
      UUID workerId,
      String workerName,
      String roleLabel,
      int splitBps,
      long plannedAmountPaise,
      long releasedGrossPaise,
      long releasedFeePaise,
      long releasedNetPaise,
      int verifiedDaysCount) {}

  record BookingCrewBreakdownView(
      UUID bookingId,
      UUID teamId,
      String teamName,
      UUID leadWorkerId,
      String leadWorkerName,
      long totalGrossPaise,
      long totalReleasedNetPaise,
      List<CrewBookingSplitMemberView> members) {}

  record MemberEarningsResponse(
      long totalPlannedPaise,
      long totalReleasedGrossPaise,
      long totalFeeSharePaise,
      long totalReleasedNetPaise,
      List<CrewSplitLedgerItemView> splits) {}
}
