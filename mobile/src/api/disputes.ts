import { apiJson } from './client';

export type DisputeReasonCode =
  | 'INCOMPLETE_WORK'
  | 'QUALITY_ISSUE'
  | 'NO_SHOW'
  | 'DAMAGE'
  | 'OVERCHARGE'
  | 'OTHER';

export interface EvidenceItemView {
  id: string;
  submittedBy: string;
  submittedByName: string;
  submittedByRole: string;
  mediaId: string | null;
  mediaUrl: string | null;
  note: string | null;
  createdAt: string;
}

export interface DisputeView {
  id: string;
  bookingId: string;
  contractId: string | null;
  openedBy: string;
  openerName: string;
  respondentId: string;
  respondentName: string;
  reasonCode: DisputeReasonCode;
  description: string;
  status: 'OPEN' | 'WORKER_RESPONDED' | 'UNDER_REVIEW' | 'RESOLVED';
  workerResponseNote: string | null;
  reworkOffered: boolean;
  reworkProposedAt: string | null;
  resolutionType:
    'FULL_RELEASE' | 'PARTIAL_SPLIT' | 'FULL_REFUND' | 'REWORK_AGREED' | null;
  resolutionNote: string | null;
  workerReleasePaise: number;
  customerRefundPaise: number;
  slaRespondBy: string;
  slaResolveBy: string;
  respondOverdue: boolean;
  resolveOverdue: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  evidence: EvidenceItemView[];
}

export async function getBookingDispute(
  bookingId: string,
): Promise<DisputeView | null> {
  try {
    return await apiJson<DisputeView>(`/api/v1/bookings/${bookingId}/dispute`);
  } catch (err: unknown) {
    if (err instanceof Error && /\b404\b/.test(err.message)) {
      return null;
    }
    throw err;
  }
}

export async function openBookingDispute(
  bookingId: string,
  payload: {
    reasonCode: DisputeReasonCode;
    description: string;
    mediaIds?: string[];
  },
): Promise<DisputeView> {
  return apiJson<DisputeView>(`/api/v1/bookings/${bookingId}/disputes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function respondToDispute(
  disputeId: string,
  payload: {
    responseNote: string;
    offerFreeRework: boolean;
    reworkProposedAt?: string;
    mediaIds?: string[];
  },
): Promise<DisputeView> {
  return apiJson<DisputeView>(`/api/v1/disputes/${disputeId}/respond`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
