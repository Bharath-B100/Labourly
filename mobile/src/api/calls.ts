import { apiJson } from './client';

export interface IceServerConfig {
  urls: string[];
  username?: string | null;
  credential?: string | null;
}

export type CallType = 'VOICE' | 'VIDEO';
export type CallStatus =
  'RINGING' | 'ACTIVE' | 'ENDED' | 'MISSED' | 'DECLINED' | 'CANCELLED';

export interface CallSignalView {
  id: number;
  senderId: string;
  signalType:
    'OFFER' | 'ANSWER' | 'ICE_CANDIDATE' | 'HANGUP' | 'DECLINE' | 'MUTE_STATE';
  payload: string;
  createdAt: string;
}

export interface CallSessionView {
  id: string;
  threadId: string;
  bookingId: string;
  callerId: string;
  calleeId: string;
  peerName: string;
  requirementTitle: string;
  callType: CallType;
  status: CallStatus;
  offerSdp?: string | null;
  answerSdp?: string | null;
  startedAt: string;
  answeredAt?: string | null;
  endedAt?: string | null;
  durationSec?: number | null;
  signals: CallSignalView[];
}

export async function getCallIceServers(): Promise<IceServerConfig[]> {
  return apiJson<IceServerConfig[]>('/api/v1/chat/calls/ice-servers');
}

export async function getIncomingCall(): Promise<CallSessionView | null> {
  const res = await apiJson<CallSessionView | undefined>(
    '/api/v1/chat/calls/incoming',
  );
  return res ?? null;
}

export async function startCallSession(
  threadId: string,
  callType: CallType,
  offerSdp: string,
): Promise<CallSessionView> {
  return apiJson<CallSessionView>(`/api/v1/chat/threads/${threadId}/calls`, {
    method: 'POST',
    body: JSON.stringify({ callType, offerSdp }),
  });
}

export async function getCallSessionState(
  callId: string,
  afterSignalId = 0,
): Promise<CallSessionView> {
  return apiJson<CallSessionView>(
    `/api/v1/chat/calls/${callId}?afterSignalId=${afterSignalId}`,
  );
}

export async function answerCallSession(
  callId: string,
  answerSdp: string,
): Promise<CallSessionView> {
  return apiJson<CallSessionView>(`/api/v1/chat/calls/${callId}/answer`, {
    method: 'POST',
    body: JSON.stringify({ answerSdp }),
  });
}

export async function sendCallSignal(
  callId: string,
  signalType: 'ICE_CANDIDATE' | 'HANGUP' | 'MUTE_STATE',
  payload: string,
): Promise<CallSignalView> {
  return apiJson<CallSignalView>(`/api/v1/chat/calls/${callId}/signals`, {
    method: 'POST',
    body: JSON.stringify({ signalType, payload }),
  });
}

export async function declineCallSession(
  callId: string,
): Promise<CallSessionView> {
  return apiJson<CallSessionView>(`/api/v1/chat/calls/${callId}/decline`, {
    method: 'POST',
  });
}

export async function endCallSession(callId: string): Promise<CallSessionView> {
  return apiJson<CallSessionView>(`/api/v1/chat/calls/${callId}/end`, {
    method: 'POST',
  });
}
