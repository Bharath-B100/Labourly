// Uses VITE_API_URL in production builds; falls back to Vite dev proxy locally & in tests
export const apiUrl = import.meta.env.PROD
  ? ((import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ??
    '')
  : '';

// ── Types mirroring the Spring Boot DTOs ─────────────────────────────────────

export interface HealthStatus {
  status: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface WorkerCard {
  id: string;
  name: string;
  profilePhotoUrl?: string;
  workerType: string;
  trade: string;
  skills: string[];
  experienceYears: number;
  teamSize?: number;
  availability: string;
  district: string;
  city: string;
  state: string;
  verificationStatus: string;
  averageRating?: number | null;
  reviewCount?: number;
}

export interface RequirementView {
  id: string;
  title: string;
  description: string;
  trade: string;
  skills: string[];
  workerCount: number;
  startsAt: string;
  endsAt: string;
  city: string;
  district: string;
  state: string;
  status: string;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
}

export interface Trade {
  id: string;
  code: string;
  name: string;
  skills: { id: string; name: string }[];
}

export interface OverviewStats {
  totalUsers: number;
  totalWorkers: number;
  totalCustomers: number;
  openRequirements: number;
  activeBookings: number;
  completedBookings: number;
  totalReviews: number;
  pendingVerifications: number;
}

export interface VerificationQueueItem {
  id: string;
  workerId: string;
  workerName: string;
  tradeName: string;
  city: string;
  status: string;
  verificationType: string;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface AdminUserView {
  id: string;
  displayName: string;
  phone: string;
  status: string;
  onboardingState: string;
  roles: string;
  createdAt: string;
}

// Admin bearer tokens stay in memory so injected scripts cannot read them from Web Storage.
// A page reload intentionally requires the administrator to sign in again.
let accessToken: string | null = null;

export function getToken(): string | null {
  return accessToken;
}
export function setToken(token: string | null) {
  accessToken = token?.trim() || null;
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${apiUrl}${path}`, { signal, headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${path}`);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

async function post<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${apiUrl}${path}`, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ── Auth calls ────────────────────────────────────────────────────────────────
export interface GoogleChallenge {
  challenge: string;
  nonce: string;
}

export const requestGoogleChallenge = () =>
  post<GoogleChallenge>('/api/v1/auth/google/challenge', {});

export const verifyGoogleLogin = (idToken: string, challenge: string) =>
  post<AuthTokens>('/api/v1/auth/google', { idToken, challenge });

export async function verifyAdminSession(accessToken: string): Promise<void> {
  const token = accessToken.trim();
  if (!token) throw new Error('Enter an administrator access token.');
  const res = await fetch(`${apiUrl}/api/v1/admin/overview`, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `An authorized administrator account is required (${res.status}).`,
    );
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
}

// ── Data calls ────────────────────────────────────────────────────────────────
export const fetchHealth = (signal?: AbortSignal) =>
  get<HealthStatus>('/actuator/health', signal);

export const fetchTrades = (signal?: AbortSignal) =>
  get<{ trades: Trade[] }>('/api/v1/onboarding/catalogue', signal).then(
    (d) => d.trades,
  );

export const fetchWorkers = (
  params: {
    page?: number;
    size?: number;
    cityId?: string;
    tradeId?: string;
    lat?: number;
    lng?: number;
    radiusKm?: number;
  } = {},
  signal?: AbortSignal,
) => {
  const q = new URLSearchParams();
  if (params.page !== undefined) q.set('page', String(params.page));
  if (params.size !== undefined) q.set('size', String(params.size));
  if (params.cityId) q.set('cityId', params.cityId);
  if (params.tradeId) q.set('tradeId', params.tradeId);
  if (params.lat !== undefined) q.set('lat', String(params.lat));
  if (params.lng !== undefined) q.set('lng', String(params.lng));
  if (params.radiusKm !== undefined) q.set('radiusKm', String(params.radiusKm));
  return get<Paginated<WorkerCard>>(
    `/api/v1/marketplace/workers?${q.toString()}`,
    signal,
  );
};

export const fetchOpportunities = (
  params: { page?: number; size?: number } = {},
  signal?: AbortSignal,
) => {
  const q = new URLSearchParams({
    page: String(params.page ?? 0),
    size: String(params.size ?? 50),
  });
  return get<Paginated<RequirementView>>(
    `/api/v1/marketplace/opportunities?${q.toString()}`,
    signal,
  );
};

// ── Admin Operations API ──────────────────────────────────────────────────────
export const fetchAdminOverview = (signal?: AbortSignal) =>
  get<OverviewStats>('/api/v1/admin/overview', signal);

export const fetchAdminVerifications = (signal?: AbortSignal) =>
  get<VerificationQueueItem[]>('/api/v1/admin/verifications', signal);

export const decideAdminVerification = (
  id: string,
  status: 'APPROVED' | 'REJECTED',
) =>
  post<void>(`/api/v1/admin/verifications/${encodeURIComponent(id)}/decision`, {
    status,
  });

export const fetchAdminUsers = (signal?: AbortSignal) =>
  get<AdminUserView[]>('/api/v1/admin/users', signal);

export const updateAdminUserStatus = (
  id: string,
  status: 'ACTIVE' | 'SUSPENDED',
) =>
  post<void>(`/api/v1/admin/users/${encodeURIComponent(id)}/status`, {
    status,
  });

// ── Admin Wage Guarantee & Reconciliation API ────────────────────────────────
export interface AdminContractView {
  contractId: string;
  bookingId: string;
  requirementTitle: string;
  customerName: string;
  workerName: string;
  bookingStatus: string;
  paymentState: string;
  customerPayablePaise: number;
  fundedPaise: number;
  releasedWorkerPaise: number;
  releasedFeePaise: number;
  refundedPaise: number;
  platformFeeBps: number;
  isRepeatPair: boolean;
  createdAt: string;
}

export interface AdminAuditLogView {
  id: string;
  contractId: string;
  adminId: string;
  action: 'HOLD' | 'RELEASE' | 'REFUND';
  reason: string;
  amountPaise: number;
  createdAt: string;
}

export interface ReconciliationMismatchView {
  id: string;
  entityType: string;
  entityId: string;
  expectedPaise: number;
  observedPaise: number;
  reason: string;
  resolved: boolean;
  createdAt: string;
}

export interface ReconciliationRunView {
  id: string;
  checkedPayments: number;
  checkedTransfers: number;
  mismatchCount: number;
  status: string;
  notes?: string | null;
  createdAt: string;
  mismatches: ReconciliationMismatchView[];
}

export const fetchAdminPayments = (signal?: AbortSignal) =>
  get<AdminContractView[]>('/api/v1/admin/payments', signal);

export const fetchAdminPaymentAudit = (signal?: AbortSignal) =>
  get<AdminAuditLogView[]>('/api/v1/admin/payments/audit', signal);

export const postAdminPaymentAction = (
  contractId: string,
  action: 'HOLD' | 'RELEASE' | 'REFUND',
  reason: string,
  amountPaise?: number,
) =>
  post<AdminContractView>(
    `/api/v1/admin/payments/${encodeURIComponent(contractId)}/action`,
    {
      action,
      reason,
      amountPaise,
    },
  );

export const fetchAdminReconciliation = (signal?: AbortSignal) =>
  get<ReconciliationRunView[]>('/api/v1/admin/reconciliation', signal);

export const runAdminReconciliation = () =>
  post<ReconciliationRunView>('/api/v1/admin/reconciliation/run', {});

// ── Admin Disputes & Rework Guarantee API ────────────────────────────────────
export interface AdminDisputeSummaryView {
  id: string;
  bookingId: string;
  requirementTitle: string;
  openerName: string;
  respondentName: string;
  reasonCode: string;
  status: 'OPEN' | 'WORKER_RESPONDED' | 'UNDER_REVIEW' | 'RESOLVED';
  reworkOffered: boolean;
  resolutionType: string | null;
  remainingHeldPaise: number;
  slaRespondBy: string;
  slaResolveBy: string;
  respondOverdue: boolean;
  resolveOverdue: boolean;
  createdAt: string;
}

export interface AdminDisputeEvidenceItem {
  id: string;
  submittedBy: string;
  submittedByName: string;
  submittedByRole: string;
  mediaId: string | null;
  mediaUrl: string | null;
  note: string | null;
  createdAt: string;
}

export interface AdminDisputeDossierView {
  dispute: {
    id: string;
    bookingId: string;
    contractId: string | null;
    openedBy: string;
    openerName: string;
    respondentId: string;
    respondentName: string;
    reasonCode: string;
    description: string;
    status: 'OPEN' | 'WORKER_RESPONDED' | 'UNDER_REVIEW' | 'RESOLVED';
    workerResponseNote: string | null;
    reworkOffered: boolean;
    reworkProposedAt: string | null;
    resolutionType: string | null;
    resolutionNote: string | null;
    workerReleasePaise: number;
    customerRefundPaise: number;
    slaRespondBy: string;
    slaResolveBy: string;
    respondOverdue: boolean;
    resolveOverdue: boolean;
    createdAt: string;
    evidence: AdminDisputeEvidenceItem[];
  };
  requirementTitle: string;
  city: string | null;
  district: string | null;
  bookingStatus: string;
  pricingBasis: string;
  agreedAmountInr: number;
  startsAt: string;
  endsAt: string;
  payment: {
    state: string;
    customerPayablePaise: number;
    fundedPaise: number;
    releasedWorkerPaise: number;
    releasedFeePaise: number;
    refundedPaise: number;
    remainingHeldPaise: number;
    ledgerEntries: {
      id: string;
      txType: string;
      accountType: string;
      entryType: string;
      amountPaise: number;
      note: string | null;
      createdAt: string;
    }[];
  } | null;
  attendanceLogs: {
    id: string;
    workDate: string;
    status: string;
    markedByName: string;
    confirmedAt: string | null;
    note: string | null;
  }[];
  chatTranscript: {
    id: string;
    senderId: string;
    senderName: string;
    senderRole: string;
    body: string;
    sentAt: string;
  }[];
  customerDisputesLast90Days: number;
  workerDisputesLast90Days: number;
  abuseFlags: {
    id: string;
    userId: string;
    userName: string;
    flagType: string;
    note: string;
    active: boolean;
    createdAt: string;
  }[];
}

export const fetchAdminDisputes = (signal?: AbortSignal) =>
  get<AdminDisputeSummaryView[]>('/api/v1/admin/disputes', signal);

export const fetchAdminDisputeDossier = (
  disputeId: string,
  signal?: AbortSignal,
) =>
  get<AdminDisputeDossierView>(
    `/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/dossier`,
    signal,
  );

export const markDisputeUnderReview = (disputeId: string) =>
  post<AdminDisputeDossierView>(
    `/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/under-review`,
    {},
  );

export const resolveAdminDispute = (
  disputeId: string,
  payload: {
    resolutionType:
      'FULL_RELEASE' | 'PARTIAL_SPLIT' | 'FULL_REFUND' | 'REWORK_AGREED';
    workerReleasePaise: number;
    customerRefundPaise: number;
    resolutionNote: string;
    flagCustomerAbuse: boolean;
    flagWorkerAbuse: boolean;
    abuseNote?: string;
  },
) =>
  post<AdminDisputeDossierView>(
    `/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/resolve`,
    payload,
  );
