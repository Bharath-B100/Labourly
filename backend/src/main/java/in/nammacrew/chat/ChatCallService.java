package in.nammacrew.chat;

import in.nammacrew.booking.BookingDTOs;
import in.nammacrew.booking.BookingQueryService;
import in.nammacrew.notification.PushNotificationService;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Backend WebRTC signaling and lifecycle service for private in-app voice & video calls inside an
 * active booking chat thread, strictly preserving zero phone-number sharing.
 */
@Service
@Transactional
public class ChatCallService {

  private static final Duration RING_TIMEOUT = Duration.ofSeconds(60);
  private static final int MAX_SIGNALS_PER_CALL = 200;
  private static final Set<String> VALID_CALL_TYPES = Set.of("VOICE", "VIDEO");
  private static final Set<String> VALID_SIGNAL_TYPES =
      Set.of("ICE_CANDIDATE", "HANGUP", "MUTE_STATE");

  private final ChatThreadRepository threads;
  private final BookingQueryService bookingQuery;
  private final JdbcTemplate sql;
  private final ChatStreamService stream;
  private final ChatService chatService;
  private final PushNotificationService pushNotifications;
  private final List<String> stunUrls;
  private final String turnUrl;
  private final String turnUsername;
  private final String turnCredential;

  @Autowired
  public ChatCallService(
      ChatThreadRepository threads,
      BookingQueryService bookingQuery,
      JdbcTemplate sql,
      ChatStreamService stream,
      ChatService chatService,
      PushNotificationService pushNotifications,
      @Value("${webrtc.stun-urls:stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302}")
          String stunUrlsCsv,
      @Value("${webrtc.turn-url:}") String turnUrl,
      @Value("${webrtc.turn-username:}") String turnUsername,
      @Value("${webrtc.turn-credential:}") String turnCredential) {
    this.threads = threads;
    this.bookingQuery = bookingQuery;
    this.sql = sql;
    this.stream = stream;
    this.chatService = chatService;
    this.pushNotifications = pushNotifications;
    this.stunUrls =
        Arrays.stream((stunUrlsCsv == null ? "" : stunUrlsCsv).split(","))
            .map(String::trim)
            .filter(s -> !s.isEmpty())
            .toList();
    this.turnUrl = turnUrl == null ? "" : turnUrl.trim();
    this.turnUsername = turnUsername == null ? "" : turnUsername.trim();
    this.turnCredential = turnCredential == null ? "" : turnCredential.trim();
  }

  public List<ChatCallDTOs.IceServerView> getIceServers() {
    var servers = new ArrayList<ChatCallDTOs.IceServerView>();
    if (!stunUrls.isEmpty()) {
      servers.add(new ChatCallDTOs.IceServerView(stunUrls, null, null));
    }
    if (!turnUrl.isEmpty()) {
      List<String> turnUrls =
          Arrays.stream(turnUrl.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
      if (!turnUrls.isEmpty()) {
        servers.add(
            new ChatCallDTOs.IceServerView(
                turnUrls,
                turnUsername.isEmpty() ? null : turnUsername,
                turnCredential.isEmpty() ? null : turnCredential));
      }
    }
    return servers;
  }

  public ChatCallDTOs.CallSessionView startCall(
      UUID threadId, UUID callerId, String callType, String offerSdp) {
    var thread = requireThreadParticipant(threadId, callerId);
    String normalizedType = callType == null ? "" : callType.trim().toUpperCase(Locale.ROOT);
    if (!VALID_CALL_TYPES.contains(normalizedType)) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Call type must be VOICE or VIDEO.");
    }
    if (offerSdp == null || offerSdp.isBlank() || offerSdp.length() > 64_000) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Valid WebRTC offer SDP is required.");
    }

    sql.queryForList("SELECT id FROM chat_threads WHERE id = ? FOR UPDATE", threadId);
    ensureThreadNotBlocked(threadId);

    expireStaleRingingCallsForThread(thread);

    Boolean busy =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM chat_call_sessions WHERE thread_id = ? AND status IN ('RINGING', 'ACTIVE'))",
            Boolean.class,
            threadId);
    if (Boolean.TRUE.equals(busy)) {
      throw new ResponseStatusException(
          HttpStatus.CONFLICT, "A call is already active or ringing in this conversation.");
    }

    UUID calleeId =
        thread.getCustomerId().equals(callerId) ? thread.getWorkerId() : thread.getCustomerId();
    UUID callId = UUID.randomUUID();
    Instant now = Instant.now();

    sql.update(
        "INSERT INTO chat_call_sessions "
            + "(id, thread_id, booking_id, caller_id, callee_id, call_type, status, offer_sdp, started_at) "
            + "VALUES (?, ?, ?, ?, ?, ?, 'RINGING', ?, ?)",
        callId,
        threadId,
        thread.getBookingId(),
        callerId,
        calleeId,
        normalizedType,
        offerSdp,
        Timestamp.from(now));

    sql.update(
        "INSERT INTO chat_call_signals(call_id, sender_id, signal_type, payload) VALUES (?, ?, 'OFFER', ?)",
        callId,
        callerId,
        offerSdp);

    ChatCallDTOs.CallSessionView callerView = buildSessionView(callId, callerId, 0L);
    ChatCallDTOs.CallSessionView calleeView = buildSessionView(callId, calleeId, 0L);

    stream.publishEvent(calleeId, "call_invite", Map.of("call", calleeView));
    if (pushNotifications != null) {
      String label = "VIDEO".equals(normalizedType) ? "Incoming video call" : "Incoming voice call";
      pushNotifications.dispatchAsync(
          calleeId, label, calleeView.peerName(), "INCOMING_CALL", callId);
    }
    return callerView;
  }

  public Optional<ChatCallDTOs.CallSessionView> getIncomingCall(UUID userId) {
    expireStaleRingingCallsForUser(userId);
    var ids =
        sql.queryForList(
            "SELECT id FROM chat_call_sessions WHERE callee_id = ? AND status = 'RINGING' ORDER BY started_at DESC LIMIT 1",
            UUID.class,
            userId);
    if (ids.isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(buildSessionView(ids.getFirst(), userId, 0L));
  }

  public ChatCallDTOs.CallSessionView getCallState(UUID callId, UUID userId, long afterSignalId) {
    var session = loadAndLockCall(callId, userId, false);
    if ("RINGING".equals(session.status())) {
      Instant expiresAt = session.startedAt().plus(RING_TIMEOUT);
      if (Instant.now().isAfter(expiresAt)) {
        markCallEndedLocked(session, "MISSED", session.callerId());
      }
    }
    return buildSessionView(callId, userId, Math.max(0L, afterSignalId));
  }

  public ChatCallDTOs.CallSessionView answerCall(UUID callId, UUID calleeId, String answerSdp) {
    if (answerSdp == null || answerSdp.isBlank() || answerSdp.length() > 64_000) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Valid WebRTC answer SDP is required.");
    }
    var session = loadAndLockCall(callId, calleeId, true);
    ensureThreadNotBlocked(session.threadId());
    if (!session.calleeId().equals(calleeId)) {
      throw new ResponseStatusException(
          HttpStatus.FORBIDDEN, "Only the call recipient can answer this call.");
    }
    if (!"RINGING".equals(session.status())) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, "This call is no longer ringing.");
    }

    Instant now = Instant.now();
    sql.update(
        "UPDATE chat_call_sessions SET status = 'ACTIVE', answer_sdp = ?, answered_at = ? WHERE id = ?",
        answerSdp,
        Timestamp.from(now),
        callId);
    sql.update(
        "INSERT INTO chat_call_signals(call_id, sender_id, signal_type, payload) VALUES (?, ?, 'ANSWER', ?)",
        callId,
        calleeId,
        answerSdp);

    ChatCallDTOs.CallSessionView callerView = buildSessionView(callId, session.callerId(), 0L);
    ChatCallDTOs.CallSessionView calleeView = buildSessionView(callId, calleeId, 0L);
    stream.publishEvent(session.callerId(), "call_answered", Map.of("call", callerView));
    return calleeView;
  }

  public ChatCallDTOs.CallSignalView addSignal(
      UUID callId, UUID senderId, String signalType, String payload) {
    var session = loadAndLockCall(callId, senderId, false);
    ensureThreadNotBlocked(session.threadId());
    if (!Set.of("RINGING", "ACTIVE").contains(session.status())) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot signal on an ended call.");
    }
    String normalized = signalType == null ? "" : signalType.trim().toUpperCase(Locale.ROOT);
    if (!VALID_SIGNAL_TYPES.contains(normalized)) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported signal type.");
    }
    if (payload == null || payload.isBlank() || payload.length() > 16_000) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid signaling payload.");
    }
    Integer existingSignals =
        sql.queryForObject(
            "SELECT COUNT(*) FROM chat_call_signals WHERE call_id = ?", Integer.class, callId);
    if (existingSignals != null && existingSignals >= MAX_SIGNALS_PER_CALL) {
      throw new ResponseStatusException(
          HttpStatus.TOO_MANY_REQUESTS,
          "Signaling limit reached for this call. Please redial if the connection drops.");
    }

    var inserted =
        sql.queryForMap(
            "INSERT INTO chat_call_signals(call_id, sender_id, signal_type, payload) "
                + "VALUES (?, ?, ?, ?) RETURNING id, created_at",
            callId,
            senderId,
            normalized,
            payload);
    long signalId = ((Number) inserted.get("id")).longValue();
    Instant createdAt = ((Timestamp) inserted.get("created_at")).toInstant();
    var view = new ChatCallDTOs.CallSignalView(signalId, senderId, normalized, payload, createdAt);

    UUID recipientId =
        session.callerId().equals(senderId) ? session.calleeId() : session.callerId();
    stream.publishEvent(recipientId, "call_signal", Map.of("callId", callId, "signal", view));
    return view;
  }

  public ChatCallDTOs.CallSessionView declineCall(UUID callId, UUID userId) {
    var session = loadAndLockCall(callId, userId, true);
    if (!session.calleeId().equals(userId)) {
      throw new ResponseStatusException(
          HttpStatus.FORBIDDEN, "Only the recipient can decline a ringing call.");
    }
    if ("RINGING".equals(session.status())) {
      markCallEndedLocked(session, "DECLINED", userId);
    }
    return buildSessionView(callId, userId, 0L);
  }

  public ChatCallDTOs.CallSessionView endCall(UUID callId, UUID userId) {
    var session = loadAndLockCall(callId, userId, true);
    if ("RINGING".equals(session.status())) {
      String outcome = session.callerId().equals(userId) ? "CANCELLED" : "DECLINED";
      markCallEndedLocked(session, outcome, userId);
    } else if ("ACTIVE".equals(session.status())) {
      markCallEndedLocked(session, "ENDED", userId);
    }
    return buildSessionView(callId, userId, 0L);
  }

  private void markCallEndedLocked(CallRow session, String targetStatus, UUID actorId) {
    Instant endedAt = Instant.now();
    Integer durationSec = null;
    if ("ENDED".equals(targetStatus) && session.answeredAt() != null) {
      durationSec =
          (int) Math.max(0L, Duration.between(session.answeredAt(), endedAt).getSeconds());
    }

    sql.update(
        "UPDATE chat_call_sessions SET status = ?, ended_at = ?, duration_sec = ? WHERE id = ?",
        targetStatus,
        Timestamp.from(endedAt),
        durationSec,
        session.id());

    String signal = "DECLINED".equals(targetStatus) ? "DECLINE" : "HANGUP";
    sql.update(
        "INSERT INTO chat_call_signals(call_id, sender_id, signal_type, payload) VALUES (?, ?, ?, ?)",
        session.id(),
        actorId,
        signal,
        targetStatus);

    String logStatus = "ENDED".equals(targetStatus) ? "COMPLETED" : targetStatus;
    var thread = threads.findById(session.threadId()).orElse(null);
    if (thread != null) {
      String summary = formatCallSummary(session.callType(), logStatus, durationSec);
      chatService.appendServerCallLog(
          thread, session.callerId(), session.callType(), logStatus, durationSec, summary);
    }

    stream.publishEvent(
        session.callerId(),
        "call_ended",
        Map.of("call", buildSessionView(session.id(), session.callerId(), 0L)));
    stream.publishEvent(
        session.calleeId(),
        "call_ended",
        Map.of("call", buildSessionView(session.id(), session.calleeId(), 0L)));
  }

  private static String formatCallSummary(String callType, String logStatus, Integer durationSec) {
    boolean isVideo = "VIDEO".equalsIgnoreCase(callType);
    String kindLabel = isVideo ? "Video call" : "Voice call";
    return switch (logStatus) {
      case "COMPLETED" -> {
        int total = durationSec == null ? 0 : Math.max(0, durationSec);
        int mins = total / 60;
        int secs = total % 60;
        String durText = mins > 0 ? String.format("%dm %02ds", mins, secs) : secs + "s";
        yield kindLabel + " ended · " + durText;
      }
      case "DECLINED" -> kindLabel + " declined";
      case "CANCELLED" -> kindLabel + " cancelled";
      case "MISSED" -> "Missed " + kindLabel.toLowerCase(Locale.ROOT);
      default -> kindLabel;
    };
  }

  private void expireStaleRingingCallsForThread(ChatThread thread) {
    Instant cutoff = Instant.now().minus(RING_TIMEOUT);
    var staleIds =
        sql.queryForList(
            "SELECT id FROM chat_call_sessions WHERE thread_id = ? AND status = 'RINGING' AND started_at < ?",
            UUID.class,
            thread.getId(),
            Timestamp.from(cutoff));
    for (UUID id : staleIds) {
      var session = loadAndLockCallUnchecked(id);
      if (session != null && "RINGING".equals(session.status())) {
        markCallEndedLocked(session, "MISSED", session.callerId());
      }
    }
  }

  private void expireStaleRingingCallsForUser(UUID userId) {
    Instant cutoff = Instant.now().minus(RING_TIMEOUT);
    var staleIds =
        sql.queryForList(
            "SELECT id FROM chat_call_sessions WHERE (caller_id = ? OR callee_id = ?) AND status = 'RINGING' AND started_at < ?",
            UUID.class,
            userId,
            userId,
            Timestamp.from(cutoff));
    for (UUID id : staleIds) {
      var session = loadAndLockCallUnchecked(id);
      if (session != null && "RINGING".equals(session.status())) {
        markCallEndedLocked(session, "MISSED", session.callerId());
      }
    }
  }

  private ChatThread requireThreadParticipant(UUID threadId, UUID callerId) {
    var thread =
        threads
            .findById(threadId)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Thread not found"));
    if (!thread.getCustomerId().equals(callerId) && !thread.getWorkerId().equals(callerId)) {
      throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a participant");
    }
    return thread;
  }

  private record CallRow(
      UUID id,
      UUID threadId,
      UUID bookingId,
      UUID callerId,
      UUID calleeId,
      String callType,
      String status,
      String offerSdp,
      String answerSdp,
      Instant startedAt,
      Instant answeredAt,
      Instant endedAt,
      Integer durationSec) {}

  private CallRow loadAndLockCall(UUID callId, UUID viewerId, boolean lock) {
    String sqlQuery =
        "SELECT id, thread_id, booking_id, caller_id, callee_id, call_type, status, offer_sdp, answer_sdp, started_at, answered_at, ended_at, duration_sec "
            + "FROM chat_call_sessions WHERE id = ?"
            + (lock ? " FOR UPDATE" : "");
    var rows = sql.query(sqlQuery, (rs, n) -> mapCallRow(rs), callId);
    if (rows.isEmpty()) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Call session not found");
    }
    var row = rows.getFirst();
    if (!row.callerId().equals(viewerId) && !row.calleeId().equals(viewerId)) {
      throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a call participant");
    }
    return row;
  }

  private CallRow loadAndLockCallUnchecked(UUID callId) {
    var rows =
        sql.query(
            "SELECT id, thread_id, booking_id, caller_id, callee_id, call_type, status, offer_sdp, answer_sdp, started_at, answered_at, ended_at, duration_sec "
                + "FROM chat_call_sessions WHERE id = ? FOR UPDATE",
            (rs, n) -> mapCallRow(rs),
            callId);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  private static CallRow mapCallRow(java.sql.ResultSet rs) throws java.sql.SQLException {
    Timestamp startedTs = rs.getTimestamp("started_at");
    Timestamp answeredTs = rs.getTimestamp("answered_at");
    Timestamp endedTs = rs.getTimestamp("ended_at");
    return new CallRow(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("thread_id")),
        UUID.fromString(rs.getString("booking_id")),
        UUID.fromString(rs.getString("caller_id")),
        UUID.fromString(rs.getString("callee_id")),
        rs.getString("call_type"),
        rs.getString("status"),
        rs.getString("offer_sdp"),
        rs.getString("answer_sdp"),
        startedTs != null ? startedTs.toInstant() : Instant.now(),
        answeredTs != null ? answeredTs.toInstant() : null,
        endedTs != null ? endedTs.toInstant() : null,
        rs.getObject("duration_sec") != null ? rs.getInt("duration_sec") : null);
  }

  private ChatCallDTOs.CallSessionView buildSessionView(
      UUID callId, UUID viewerId, long afterSignalId) {
    var row = loadAndLockCall(callId, viewerId, false);
    UUID peerId = row.callerId().equals(viewerId) ? row.calleeId() : row.callerId();
    var thread = threads.findById(row.threadId()).orElse(null);
    String peerName =
        thread != null ? chatService.resolvePeerDisplayName(thread, peerId) : "Labourly User";
    String reqTitle =
        bookingQuery
            .getBookingForUser(row.bookingId(), viewerId)
            .map(BookingDTOs.BookingView::requirementTitle)
            .orElse("Booking");

    var signals =
        sql.query(
            "SELECT id, sender_id, signal_type, payload, created_at "
                + "FROM chat_call_signals WHERE call_id = ? AND id > ? ORDER BY id ASC",
            (rs, n) ->
                new ChatCallDTOs.CallSignalView(
                    rs.getLong("id"),
                    UUID.fromString(rs.getString("sender_id")),
                    rs.getString("signal_type"),
                    rs.getString("payload"),
                    rs.getTimestamp("created_at").toInstant()),
            callId,
            afterSignalId);

    return new ChatCallDTOs.CallSessionView(
        row.id(),
        row.threadId(),
        row.bookingId(),
        row.callerId(),
        row.calleeId(),
        peerName,
        reqTitle,
        row.callType(),
        row.status(),
        row.offerSdp(),
        row.answerSdp(),
        row.startedAt(),
        row.answeredAt(),
        row.endedAt(),
        row.durationSec(),
        signals);
  }

  private void ensureThreadNotBlocked(UUID threadId) {
    Boolean blocked =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM chat_thread_blocks WHERE thread_id = ?)",
            Boolean.class,
            threadId);
    if (Boolean.TRUE.equals(blocked)) {
      throw new ResponseStatusException(
          HttpStatus.CONFLICT, "Calls are disabled because messaging is blocked.");
    }
  }
}
