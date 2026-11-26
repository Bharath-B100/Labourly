import { apiJson } from './client';

export interface CrewMemberView {
  workerId: string;
  workerName: string;
  profilePhotoUrl: string | null;
  tradeName: string;
  tradeId: string;
  experienceYears: number;
  completedBookingsCount: number;
  lastWorkedAt: string;
  lastAgreedAmountInr: number;
  lastPricingBasis: string;
  lastDurationDays: number;
  lastCity: string | null;
  lastDistrict: string | null;
  lastStateCode: string | null;
  passportTier: string | null;
  verifiedDays: number | null;
  repeatDiscountEligible: boolean;
  availableNow: boolean;
  blockedDates: string[];
  lastBookingId: string;
}

export interface RehireResponse {
  requirementId: string;
  workerId: string;
  workerName: string;
  requirementTitle: string;
  startsAt: string;
  endsAt: string;
  prefilledAmountInr: number;
  pricingBasis: string;
  repeatDiscountEligible: boolean;
  repeatFeeBps: number;
  directInviteSent: boolean;
  message: string;
}

export interface RegularCustomerView {
  customerId: string;
  maskedCustomerName: string;
  cityLabel: string;
  completedBookingsCount: number;
  lastWorkedAt: string;
  lastAgreedAmountInr: number;
  lastPricingBasis: string;
  countsTowardSilverGoldPassport: boolean;
}

export async function getMyCrew(): Promise<CrewMemberView[]> {
  return apiJson<CrewMemberView[]>('/api/v1/customers/me/crew');
}

export async function rehireCrewWorker(payload: {
  workerId: string;
  startsAt: string;
  endsAt: string;
  workerCount?: number;
  proposedAmountInr?: number;
  pricingBasis?: string;
  title?: string;
}): Promise<RehireResponse> {
  return apiJson<RehireResponse>('/api/v1/customers/me/rehire', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getRegularCustomers(): Promise<RegularCustomerView[]> {
  return apiJson<RegularCustomerView[]>('/api/v1/workers/me/regular-customers');
}
