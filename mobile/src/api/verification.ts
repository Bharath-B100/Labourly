import { apiJson } from './client';

export interface WorkerVerificationView {
  id: string | null;
  status: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  verificationType?: string | null;
  createdAt?: string | null;
  reviewedAt?: string | null;
}

export async function getMyVerificationStatus(): Promise<WorkerVerificationView> {
  return apiJson<WorkerVerificationView>('/api/v1/workers/me/verification');
}

export async function requestMyVerificationReview(): Promise<WorkerVerificationView> {
  return apiJson<WorkerVerificationView>('/api/v1/workers/me/verification', {
    method: 'POST',
  });
}
