package in.nammacrew.chat;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Lightweight Server-Sent Events (SSE) hub delivering instant real-time chat messages and WebRTC
 * call signaling events to connected customer/worker clients with zero external broker overhead.
 */
@Service
public class ChatStreamService {

  private final Map<UUID, CopyOnWriteArrayList<SseEmitter>> emitters = new ConcurrentHashMap<>();

  public SseEmitter subscribe(UUID userId) {
    SseEmitter emitter = new SseEmitter(30L * 60L * 1000L); // 30 min stream
    emitters.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>()).add(emitter);

    Runnable cleanup = () -> remove(userId, emitter);
    emitter.onCompletion(cleanup);
    emitter.onTimeout(cleanup);
    emitter.onError(e -> cleanup.run());

    try {
      emitter.send(SseEmitter.event().name("connected").data(Map.of("status", "ok")));
    } catch (IOException ignored) {
      cleanup.run();
    }
    return emitter;
  }

  public void publishMessage(UUID recipientUserId, UUID threadId, ChatDTOs.MessageView message) {
    publishEvent(recipientUserId, "chat_message", Map.of("threadId", threadId, "message", message));
  }

  public void publishEvent(UUID recipientUserId, String eventName, Map<String, Object> payload) {
    var list = emitters.get(recipientUserId);
    if (list == null || list.isEmpty()) return;
    Map<String, Object> envelope = new HashMap<>(payload);
    envelope.put("eventType", eventName);
    for (SseEmitter emitter : list) {
      try {
        emitter.send(SseEmitter.event().name(eventName).data(envelope));
      } catch (Exception e) {
        remove(recipientUserId, emitter);
      }
    }
  }

  private void remove(UUID userId, SseEmitter emitter) {
    var list = emitters.get(userId);
    if (list != null) {
      list.remove(emitter);
      if (list.isEmpty()) {
        emitters.remove(userId);
      }
    }
  }
}
