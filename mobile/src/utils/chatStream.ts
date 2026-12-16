import { apiFetch, environment } from '../api/client';
import { readCredentials } from '../auth/credentials';
import type { ChatMessageView } from '../api/chat';
import type { CallSessionView, CallSignalView } from '../api/calls';

export type ChatStreamEvent =
  | {
      eventType: 'chat_message';
      threadId: string;
      message: ChatMessageView;
    }
  | {
      eventType: 'call_invite';
      call: CallSessionView;
    }
  | {
      eventType: 'call_answered';
      call: CallSessionView;
    }
  | {
      eventType: 'call_signal';
      callId: string;
      signal: CallSignalView;
    }
  | {
      eventType: 'call_ended';
      call: CallSessionView;
    };

/**
 * Opens a Server-Sent Events subscription to GET /api/v1/chat/stream when supported
 * by the runtime (web / modern fetch streams), auto-reconnecting cleanly and falling
 * back safely to interval polling when streaming is unavailable.
 */
export function subscribeChatStream(
  accessToken: string,
  onEvent: (payload: ChatStreamEvent) => void,
  onStatusChange?: (connected: boolean) => void,
): () => void {
  let controller: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const connect = async () => {
    if (stopped) return;
    const latest = await readCredentials().catch(() => null);
    const activeToken = latest?.accessToken || accessToken;
    if (!activeToken || stopped) return;
    controller = new AbortController();
    try {
      const res = await fetch(`${environment.apiUrl}/api/v1/chat/stream`, {
        headers: {
          Authorization: `Bearer ${activeToken}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });
      if (res.status === 401) {
        onStatusChange?.(false);
        await apiFetch('/api/v1/users/me', { method: 'GET' }, 15_000).catch(
          () => undefined,
        );
        return;
      }
      if (res.status === 403) {
        stopped = true;
        onStatusChange?.(false);
        return;
      }
      if (!res.ok) {
        onStatusChange?.(false);
        return;
      }
      const reader = res.body?.getReader?.();
      if (!reader) {
        onStatusChange?.(false);
        return;
      }
      onStatusChange?.(true);
      const decoder = new TextDecoder();
      let buffer = '';
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const chunk of parts) {
          const eventLine = chunk
            .split('\n')
            .find((l) => l.startsWith('event:'))
            ?.slice(6)
            .trim();
          const dataLines = chunk
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          if (dataLines.length === 0) continue;
          const rawData = dataLines.join('\n');
          try {
            const parsed = JSON.parse(rawData) as Record<string, unknown>;
            const kind =
              (typeof parsed.eventType === 'string' && parsed.eventType) ||
              eventLine ||
              (parsed.threadId && parsed.message ? 'chat_message' : '');
            if (
              kind === 'chat_message' &&
              typeof parsed.threadId === 'string' &&
              parsed.message
            ) {
              onEvent({
                eventType: 'chat_message',
                threadId: parsed.threadId,
                message: parsed.message as ChatMessageView,
              });
            } else if (
              (kind === 'call_invite' ||
                kind === 'call_answered' ||
                kind === 'call_ended') &&
              parsed.call
            ) {
              onEvent({
                eventType: kind,
                call: parsed.call as CallSessionView,
              });
            } else if (
              kind === 'call_signal' &&
              typeof parsed.callId === 'string' &&
              parsed.signal
            ) {
              onEvent({
                eventType: 'call_signal',
                callId: parsed.callId,
                signal: parsed.signal as CallSignalView,
              });
            }
          } catch {
            // ignore keepalive / connected frames
          }
        }
      }
    } catch {
      // silent fallback to polling
    } finally {
      onStatusChange?.(false);
      if (!stopped) {
        reconnectTimer = setTimeout(() => {
          void connect();
        }, 3000);
      }
    }
  };

  void connect();

  return () => {
    stopped = true;
    onStatusChange?.(false);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    controller?.abort();
  };
}
