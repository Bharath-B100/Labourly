import { environment } from '../api/client';

/**
 * Opens a Server-Sent Events subscription to GET /api/v1/chat/stream when supported
 * by the runtime (web/modern RN fetch streams), invoking onMessage on each real-time event.
 * Falls back cleanly to polling when EventSource is not present.
 */
export function subscribeChatStream(
  accessToken: string,
  onEvent: (payload: { threadId: string; message: unknown }) => void,
): () => void {
  const controller = new AbortController();
  let stopped = false;

  void (async () => {
    try {
      const res = await fetch(`${environment.apiUrl}/api/v1/chat/stream`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });
      const reader = res.body?.getReader?.();
      if (!reader) return;
      const decoder = new TextDecoder();
      let buffer = '';
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const chunk of parts) {
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
          if (dataLine) {
            try {
              const parsed = JSON.parse(dataLine.slice(5).trim()) as {
                threadId?: string;
                message?: unknown;
              };
              if (parsed.threadId && parsed.message) {
                onEvent({
                  threadId: parsed.threadId,
                  message: parsed.message,
                });
              }
            } catch {
              // ignore heartbeat/connected frames
            }
          }
        }
      }
    } catch {
      // silent fallback to existing polling
    }
  })();

  return () => {
    stopped = true;
    controller.abort();
  };
}
