import { apiJson } from './client';

export interface BadgeRuleView {
  tier: 'STARTER' | 'BRONZE' | 'SILVER' | 'GOLD' | string;
  rankOrder: number;
  minVerifiedDays: number;
  minCompletionRateBps: number;
  minRepeatCustomers: number;
  minAvgRating: number;
  requiresKycApproved: boolean;
  description: string;
}

export interface MaskedWorkHistoryItem {
  bookingId: string;
  tradeName: string;
  localityLabel: string;
  pricingBasis: string;
  durationDays: number;
  completedMonthYear: string;
  verifiedAttendance: boolean;
}

export interface WorkerPassportView {
  workerId: string;
  workerName: string;
  tradeName: string;
  experienceYears: number;
  city: string | null;
  district: string | null;
  stateCode: string | null;
  publicSlug: string;
  publicUrl: string;
  shareEnabled: boolean;
  showEarnings: boolean;
  showRatings: boolean;
  showDistrict: boolean;
  financialExportConsent: boolean;
  tier: 'STARTER' | 'BRONZE' | 'SILVER' | 'GOLD';
  tierRank: number;
  verifiedDays: number;
  completedBookings: number;
  cancelledByWorkerCount: number;
  repeatCustomerCount: number;
  onTimeStartRateBps: number;
  completionRateBps: number;
  verifiedEarningsPaise: number;
  avgRating: number | null;
  reviewCount: number;
  kycApproved: boolean;
  computedAt: string;
  qrMatrix: number[][];
  badgeRules: BadgeRuleView[];
  workHistory: MaskedWorkHistoryItem[];
}

export interface UpdatePassportPrivacyRequest {
  shareEnabled?: boolean;
  showEarnings?: boolean;
  showRatings?: boolean;
  showDistrict?: boolean;
  financialExportConsent?: boolean;
  publicSlug?: string;
}

export async function getMyPassport(): Promise<WorkerPassportView> {
  return apiJson<WorkerPassportView>('/api/v1/workers/me/passport');
}

export async function updatePassportPrivacy(
  payload: UpdatePassportPrivacyRequest,
): Promise<WorkerPassportView> {
  return apiJson<WorkerPassportView>('/api/v1/workers/me/passport/privacy', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}
