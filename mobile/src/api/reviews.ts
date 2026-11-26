import { apiJson } from './client';

export interface ReviewView {
  id: string;
  bookingId: string;
  reviewerId: string;
  reviewerName: string;
  revieweeId: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
}

export interface WorkerRatingSummary {
  workerId: string;
  averageRating: number | null;
  reviewCount: number;
  recentReviews: ReviewView[];
}

export async function submitBookingReview(
  bookingId: string,
  payload: { rating: number; comment?: string },
): Promise<ReviewView> {
  return apiJson<ReviewView>(`/api/v1/bookings/${bookingId}/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getMyBookingReview(
  bookingId: string,
): Promise<ReviewView | null> {
  try {
    const res = await apiJson<ReviewView | null>(
      `/api/v1/bookings/${bookingId}/review`,
    );
    return res ?? null;
  } catch {
    return null;
  }
}

export async function getWorkerRatingSummary(
  workerId: string,
): Promise<WorkerRatingSummary> {
  return apiJson<WorkerRatingSummary>(`/api/v1/workers/${workerId}/reviews`);
}
