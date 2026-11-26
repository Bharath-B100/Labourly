import { apiJson } from './client';

export interface TeamMemberView {
  workerId: string;
  workerName: string;
  phoneMasked: string;
  status: 'INVITED' | 'ACTIVE' | 'DECLINED' | 'REMOVED';
  roleLabel: string;
  defaultSplitBps: number | null;
  passportTier?: string | null;
  availableNow: boolean;
  respondedAt?: string | null;
  invitedAt: string;
}

export interface TeamView {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  active: boolean;
  primaryTradeId?: string | null;
  primaryTradeName?: string | null;
  city?: string | null;
  district?: string | null;
  stateCode?: string | null;
  activeMemberCount: number;
  createdAt: string;
  members: TeamMemberView[];
}

export interface PendingTeamInviteView {
  teamId: string;
  teamName: string;
  leadWorkerId: string;
  leadWorkerName: string;
  roleLabel: string;
  proposedSplitBps?: number | null;
  city?: string | null;
  invitedAt: string;
}

export interface TeamOverviewResponse {
  isCrewLead: boolean;
  leadTeams: TeamView[];
  memberTeams: TeamView[];
  pendingInvites: PendingTeamInviteView[];
}

export interface CrewSplitLedgerItemView {
  id: string;
  bookingId: string;
  requirementTitle: string;
  teamName: string;
  leadWorkerId: string;
  leadWorkerName: string;
  splitBps: number;
  grossSharePaise: number;
  feeSharePaise: number;
  netSharePaise: number;
  workDate?: string | null;
  triggerType: string;
  status: string;
  createdAt: string;
}

export interface CrewBookingSplitMemberView {
  workerId: string;
  workerName: string;
  roleLabel: string;
  splitBps: number;
  plannedAmountPaise: number;
  releasedGrossPaise: number;
  releasedFeePaise: number;
  releasedNetPaise: number;
  verifiedDaysCount: number;
}

export interface BookingCrewBreakdownView {
  bookingId: string;
  teamId: string;
  teamName: string;
  leadWorkerId: string;
  leadWorkerName: string;
  totalGrossPaise: number;
  totalReleasedNetPaise: number;
  members: CrewBookingSplitMemberView[];
}

export interface MemberEarningsResponse {
  totalPlannedPaise: number;
  totalReleasedGrossPaise: number;
  totalFeeSharePaise: number;
  totalReleasedNetPaise: number;
  splits: CrewSplitLedgerItemView[];
}

export async function getMyTeams(): Promise<TeamOverviewResponse> {
  return apiJson<TeamOverviewResponse>('/api/v1/teams/me');
}

export async function createCrewTeam(payload: {
  name: string;
  primaryTradeId?: string;
  city?: string;
  district?: string;
  stateCode?: string;
}): Promise<TeamView> {
  return apiJson<TeamView>('/api/v1/teams', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function inviteCrewMember(
  teamId: string,
  payload: {
    phone?: string;
    workerId?: string;
    roleLabel?: string;
    defaultSplitBps?: number;
  },
): Promise<TeamView> {
  return apiJson<TeamView>(`/api/v1/teams/${teamId}/members`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function respondCrewInvite(
  teamId: string,
  decision: 'ACCEPT' | 'DECLINE',
): Promise<TeamOverviewResponse> {
  return apiJson<TeamOverviewResponse>(
    `/api/v1/teams/${teamId}/members/respond`,
    {
      method: 'POST',
      body: JSON.stringify({ decision }),
    },
  );
}

export async function removeCrewMember(
  teamId: string,
  workerId: string,
): Promise<TeamView> {
  return apiJson<TeamView>(`/api/v1/teams/${teamId}/members/${workerId}`, {
    method: 'DELETE',
  });
}

export async function updateCrewDefaultSplits(
  teamId: string,
  splits: { workerId: string; splitBps: number }[],
): Promise<TeamView> {
  return apiJson<TeamView>(`/api/v1/teams/${teamId}/splits`, {
    method: 'PUT',
    body: JSON.stringify({ splits }),
  });
}

export async function getMyCrewEarnings(): Promise<MemberEarningsResponse> {
  return apiJson<MemberEarningsResponse>('/api/v1/teams/my-earnings');
}

export async function getBookingCrewBreakdown(
  bookingId: string,
): Promise<BookingCrewBreakdownView> {
  return apiJson<BookingCrewBreakdownView>(
    `/api/v1/bookings/${bookingId}/crew`,
  );
}
