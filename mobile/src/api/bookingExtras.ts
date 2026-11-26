import { apiJson } from './client';

export interface RescheduleRequestView {
  id: string;
  bookingId: string;
  requestedBy: string;
  requestedByName: string;
  proposedStartsAt: string;
  proposedEndsAt: string;
  reason?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  respondedAt?: string | null;
  createdAt: string;
  resultingBookingId?: string | null;
}

export interface AttendanceLogView {
  id: string;
  bookingId: string;
  workDate: string;
  status: 'PRESENT' | 'HALF_DAY' | 'ABSENT';
  markedBy: string;
  markedByName: string;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  note?: string | null;
  workerId?: string | null;
  workerName?: string | null;
}

export async function listRescheduleRequests(
  bookingId: string,
): Promise<RescheduleRequestView[]> {
  return apiJson<RescheduleRequestView[]>(
    `/api/v1/bookings/${bookingId}/reschedule`,
  );
}

export async function proposeBookingReschedule(
  bookingId: string,
  payload: {
    proposedStartsAt: string;
    proposedEndsAt: string;
    reason?: string;
  },
): Promise<RescheduleRequestView> {
  return apiJson<RescheduleRequestView>(
    `/api/v1/bookings/${bookingId}/reschedule`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function respondBookingReschedule(
  bookingId: string,
  requestId: string,
  decision: 'ACCEPTED' | 'REJECTED',
): Promise<RescheduleRequestView> {
  return apiJson<RescheduleRequestView>(
    `/api/v1/bookings/${bookingId}/reschedule/${requestId}/respond`,
    {
      method: 'POST',
      body: JSON.stringify({ decision }),
    },
  );
}

export async function listBookingAttendance(
  bookingId: string,
): Promise<AttendanceLogView[]> {
  return apiJson<AttendanceLogView[]>(
    `/api/v1/bookings/${bookingId}/attendance`,
  );
}

export async function markBookingAttendance(
  bookingId: string,
  payload: {
    workDate?: string;
    status: 'PRESENT' | 'HALF_DAY' | 'ABSENT';
    note?: string;
    workerId?: string;
  },
): Promise<AttendanceLogView[]> {
  return apiJson<AttendanceLogView[]>(
    `/api/v1/bookings/${bookingId}/attendance`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function confirmBookingAttendance(
  bookingId: string,
  logId: string,
): Promise<AttendanceLogView[]> {
  return apiJson<AttendanceLogView[]>(
    `/api/v1/bookings/${bookingId}/attendance/${logId}/confirm`,
    {
      method: 'POST',
    },
  );
}
