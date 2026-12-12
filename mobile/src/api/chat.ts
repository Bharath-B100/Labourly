import { apiJson } from './client';

export interface ChatThreadSummary {
  threadId: string;
  bookingId: string;
  otherUserName: string;
  otherUserId: string;
  role: 'CUSTOMER' | 'WORKER';
  requirementTitle: string;
  lastMessage?: string | null;
  lastMessageAt: string;
  unreadCount: number;
  workerType?: string | null;
  teamName?: string | null;
  teamSize?: number | null;
  tradeName?: string | null;
}

export type ChatMessageType = 'TEXT' | 'VOICE_NOTE' | 'IMAGE' | 'CALL_LOG';

export interface ChatMessageView {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  sentAt: string;
  readByMe: boolean;
  readAt?: string | null;
  messageType?: ChatMessageType;
  mediaUrl?: string | null;
  mediaDurationSec?: number | null;
  callType?: 'VOICE' | 'VIDEO' | null;
  callStatus?: 'COMPLETED' | 'MISSED' | 'DECLINED' | 'CANCELLED' | null;
}

export interface ChatThreadDetail {
  threadId: string;
  bookingId: string;
  requirementTitle: string;
  otherUserName: string;
  myRole: string;
  workerType?: string | null;
  teamName?: string | null;
  teamSize?: number | null;
  tradeName?: string | null;
  messages: ChatMessageView[];
}

export interface SendChatMessageOptions {
  messageType?: 'TEXT' | 'VOICE_NOTE' | 'IMAGE';
  mediaUrl?: string;
  mediaDurationSec?: number;
}

export async function getChatThreads(): Promise<ChatThreadSummary[]> {
  return apiJson<ChatThreadSummary[]>('/api/v1/chat/threads');
}

export async function openChatForBooking(
  bookingId: string,
): Promise<ChatThreadDetail> {
  return apiJson<ChatThreadDetail>(
    `/api/v1/chat/threads/booking/${bookingId}`,
    {
      method: 'POST',
    },
  );
}

export async function getChatThread(
  threadId: string,
): Promise<ChatThreadDetail> {
  return apiJson<ChatThreadDetail>(`/api/v1/chat/threads/${threadId}`);
}

export async function sendChatMessage(
  threadId: string,
  body: string,
  clientMessageId?: string,
  options?: SendChatMessageOptions,
): Promise<ChatMessageView> {
  const payload: Record<string, unknown> = { body, clientMessageId };
  if (options?.messageType && options.messageType !== 'TEXT') {
    payload.messageType = options.messageType;
  }
  if (options?.mediaUrl) {
    payload.mediaUrl = options.mediaUrl;
  }
  if (typeof options?.mediaDurationSec === 'number') {
    payload.mediaDurationSec = options.mediaDurationSec;
  }
  return apiJson<ChatMessageView>(`/api/v1/chat/threads/${threadId}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
