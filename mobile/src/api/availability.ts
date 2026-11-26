import { apiJson } from './client';

export interface BusyDateSlot {
  id: string;
  date: string; // YYYY-MM-DD
  available: boolean;
}

export async function getMyBlockedDates(): Promise<BusyDateSlot[]> {
  return apiJson<BusyDateSlot[]>('/api/v1/workers/me/availability');
}

export async function setMyDateAvailability(
  dateIso: string,
  available: boolean,
): Promise<BusyDateSlot[]> {
  return apiJson<BusyDateSlot[]>(
    `/api/v1/workers/me/availability/${encodeURIComponent(dateIso)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ available }),
    },
  );
}
