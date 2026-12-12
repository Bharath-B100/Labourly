package in.nammacrew.chat;

import in.nammacrew.booking.BookingDTOs;
import in.nammacrew.booking.BookingQueryService;
import in.nammacrew.user.UserRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional
public class ChatService {

  private static final Pattern OWNED_MEDIA_PATTERN =
      Pattern.compile(
          "^/api/v1/media/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$");
  private static final Set<String> USER_SEND_TYPES = Set.of("TEXT", "VOICE_NOTE", "IMAGE");

  private final ChatThreadRepository threads;
  private final ChatMessageRepository messages;
  private final BookingQueryService bookingQuery;
  private final UserRepository users;
  private final JdbcTemplate sql;
  private final ChatStreamService stream;

  public ChatService(
      ChatThreadRepository threads,
      ChatMessageRepository messages,
      BookingQueryService bookingQuery,
      UserRepository users,
      JdbcTemplate sql) {
    this(threads, messages, bookingQuery, users, sql, new ChatStreamService());
  }

  @Autowired
  public ChatService(
      ChatThreadRepository threads,
      ChatMessageRepository messages,
      BookingQueryService bookingQuery,
      UserRepository users,
      JdbcTemplate sql,
      ChatStreamService stream) {
    this.threads = threads;
    this.messages = messages;
    this.bookingQuery = bookingQuery;
    this.users = users;
    this.sql = sql;
    this.stream = stream;
  }

  private record WorkerTeamInfo(
      String workerType, String teamName, Integer teamSize, String tradeName) {}

  private WorkerTeamInfo getWorkerTeamInfo(UUID workerId) {
    try {
      return sql.queryForObject(
          "SELECT wp.worker_type, wp.team_name, wp.team_size, lc.name AS trade_name "
              + "FROM worker_profiles wp "
              + "LEFT JOIN labour_categories lc ON wp.primary_trade_id = lc.id "
              + "WHERE wp.user_id = ?",
          (rs, rowNum) ->
              new WorkerTeamInfo(
                  rs.getString("worker_type"),
                  rs.getString("team_name"),
                  rs.getObject("team_size") != null ? rs.getInt("team_size") : null,
                  rs.getString("trade_name")),
          workerId);
    } catch (Exception e) {
      return new WorkerTeamInfo("INDIVIDUAL", null, null, null);
    }
  }

  /** Resolves a participant's privacy-safe display name without ever leaking phone numbers. */
  public String resolvePeerDisplayName(ChatThread thread, UUID targetUserId) {
    boolean targetIsWorker = thread.getWorkerId().equals(targetUserId);
    String fallback = targetIsWorker ? "Assigned Worker" : "Customer";
    String name =
        users
            .findById(targetUserId)
            .map(
                u ->
                    (u.getDisplayName() != null && !u.getDisplayName().isBlank())
                        ? u.getDisplayName()
                        : fallback)
            .orElse(fallback);
    if (targetIsWorker) {
      var teamInfo = getWorkerTeamInfo(thread.getWorkerId());
      if ("TEAM".equalsIgnoreCase(teamInfo.workerType())
          && teamInfo.teamName() != null
          && !teamInfo.teamName().isBlank()) {
        return teamInfo.teamName();
      }
    }
    return name;
  }

  /** Get or create a chat thread for a booking */
  public ChatThread getOrCreateThread(UUID bookingId, UUID callerId) {
    var booking =
        bookingQuery
            .getBookingForUser(bookingId, callerId)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Booking not found"));
    sql.queryForList("SELECT id FROM bookings WHERE id = ? FOR UPDATE", bookingId);
    return threads
        .findByBookingId(bookingId)
        .orElseGet(
            () -> {
              var thread = new ChatThread();
              thread.setBookingId(bookingId);
              thread.setCustomerId(booking.customerId());
              thread.setWorkerId(booking.workerId());
              return threads.save(thread);
            });
  }

  /** List all threads for the calling user */
  @Transactional(readOnly = true)
  public List<ChatDTOs.ThreadSummary> listThreads(UUID callerId) {
    var userThreads = threads.findAllByParticipant(callerId);
    var result = new ArrayList<ChatDTOs.ThreadSummary>();

    for (var thread : userThreads) {
      boolean iAmCustomer = thread.getCustomerId().equals(callerId);
      UUID otherId = iAmCustomer ? thread.getWorkerId() : thread.getCustomerId();
      var teamInfo = getWorkerTeamInfo(thread.getWorkerId());
      String otherName = resolvePeerDisplayName(thread, otherId);

      var msgs = messages.findByThreadIdOrderBySentAtAsc(thread.getId());
      String lastBody = msgs.isEmpty() ? null : formatSummaryPreview(msgs.get(msgs.size() - 1));
      Instant lastAt =
          msgs.isEmpty() ? thread.getCreatedAt() : msgs.get(msgs.size() - 1).getSentAt();

      long unread = messages.countByThreadIdAndSenderIdNotAndReadAtIsNull(thread.getId(), callerId);

      String reqTitle =
          bookingQuery
              .getBookingForUser(thread.getBookingId(), callerId)
              .map(BookingDTOs.BookingView::requirementTitle)
              .orElse("Booking");

      result.add(
          new ChatDTOs.ThreadSummary(
              thread.getId(),
              thread.getBookingId(),
              otherName,
              otherId,
              iAmCustomer ? "CUSTOMER" : "WORKER",
              reqTitle,
              lastBody,
              lastAt,
              unread,
              teamInfo.workerType(),
              teamInfo.teamName(),
              teamInfo.teamSize(),
              teamInfo.tradeName()));
    }
    return result;
  }

  private static String formatSummaryPreview(ChatMessage msg) {
    String type = msg.getMessageType() == null ? "TEXT" : msg.getMessageType();
    return switch (type) {
      case "VOICE_NOTE" -> {
        Integer sec = msg.getMediaDurationSec();
        if (sec != null && sec > 0) {
          int mins = sec / 60;
          int rem = sec % 60;
          yield String.format("Voice note (%d:%02d)", mins, rem);
        }
        yield "Voice note";
      }
      case "IMAGE" ->
          msg.getBody() != null && !msg.getBody().equals("Photo") ? msg.getBody() : "Photo";
      default -> msg.getBody();
    };
  }

  /** Get messages in a thread */
  @Transactional
  public ChatDTOs.ThreadDetail getThreadMessages(UUID threadId, UUID callerId) {
    var thread =
        threads
            .findById(threadId)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Thread not found"));

    boolean isParticipant =
        thread.getCustomerId().equals(callerId) || thread.getWorkerId().equals(callerId);
    if (!isParticipant)
      throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a participant");

    boolean iAmCustomer = thread.getCustomerId().equals(callerId);
    UUID otherId = iAmCustomer ? thread.getWorkerId() : thread.getCustomerId();
    var teamInfo = getWorkerTeamInfo(thread.getWorkerId());
    String otherName = resolvePeerDisplayName(thread, otherId);

    String reqTitle =
        bookingQuery
            .getBookingForUser(thread.getBookingId(), callerId)
            .map(BookingDTOs.BookingView::requirementTitle)
            .orElse("Booking");

    var allMessages = messages.findByThreadIdOrderBySentAtAsc(threadId);
    for (var msg : allMessages) {
      if (!msg.getSenderId().equals(callerId) && msg.getReadAt() == null) {
        msg.setReadAt(Instant.now());
        messages.save(msg);
      }
    }

    var userNames = new HashMap<UUID, String>();
    userNames.put(
        callerId,
        users
            .findById(callerId)
            .map(
                u ->
                    (u.getDisplayName() != null && !u.getDisplayName().isBlank())
                        ? u.getDisplayName()
                        : "Me")
            .orElse("Me"));
    userNames.put(otherId, otherName);

    var messageViews =
        allMessages.stream()
            .map(
                m ->
                    toMessageView(
                        m, callerId, userNames.getOrDefault(m.getSenderId(), "Labourly User")))
            .toList();

    return new ChatDTOs.ThreadDetail(
        threadId,
        thread.getBookingId(),
        reqTitle,
        otherName,
        iAmCustomer ? "CUSTOMER" : "WORKER",
        teamInfo.workerType(),
        teamInfo.teamName(),
        teamInfo.teamSize(),
        teamInfo.tradeName(),
        messageViews);
  }

  /** Send a text message */
  @Transactional
  public ChatDTOs.MessageView sendMessage(UUID threadId, UUID senderId, String body) {
    return sendMessage(threadId, senderId, body, null, null, null, null);
  }

  /** Send a message with optional idempotency key */
  @Transactional
  public ChatDTOs.MessageView sendMessage(
      UUID threadId, UUID senderId, String body, String clientMessageId) {
    return sendMessage(threadId, senderId, body, clientMessageId, null, null, null);
  }

  /** Send a text, voice note, or image message */
  @Transactional
  public ChatDTOs.MessageView sendMessage(
      UUID threadId,
      UUID senderId,
      String body,
      String clientMessageId,
      String messageType,
      String mediaUrl,
      Integer mediaDurationSec) {
    var thread =
        threads
            .findById(threadId)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Thread not found"));

    boolean isParticipant =
        thread.getCustomerId().equals(senderId) || thread.getWorkerId().equals(senderId);
    if (!isParticipant)
      throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a participant");

    String resolvedType =
        (messageType == null || messageType.isBlank())
            ? "TEXT"
            : messageType.trim().toUpperCase(Locale.ROOT);
    if (!USER_SEND_TYPES.contains(resolvedType)) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported message type.");
    }

    String cleanMediaUrl = mediaUrl == null ? null : mediaUrl.trim();
    Integer cleanDuration = mediaDurationSec;
    String normalizedBody = body == null ? "" : body.trim();

    if ("VOICE_NOTE".equals(resolvedType)) {
      validateOwnedMediaUrl(cleanMediaUrl, senderId, "VOICE_NOTE", threadId);
      if (cleanDuration == null || cleanDuration < 1 || cleanDuration > 600) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "Voice note duration must be between 1 and 600 seconds.");
      }
      if (normalizedBody.isEmpty()) {
        int mins = cleanDuration / 60;
        int secs = cleanDuration % 60;
        normalizedBody = String.format("Voice note (%d:%02d)", mins, secs);
      }
    } else if ("IMAGE".equals(resolvedType)) {
      validateOwnedMediaUrl(cleanMediaUrl, senderId, "CHAT_IMAGE", threadId);
      cleanDuration = null;
      if (normalizedBody.isEmpty()) {
        normalizedBody = "Photo";
      }
    } else {
      cleanMediaUrl = null;
      cleanDuration = null;
    }

    if (normalizedBody.isEmpty() || normalizedBody.length() > 2000)
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Message body must be 1–2000 characters");

    if (clientMessageId != null && !clientMessageId.matches("[A-Za-z0-9_-]{16,80}"))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid message retry identifier");

    sql.queryForList("SELECT id FROM chat_threads WHERE id=? FOR UPDATE", threadId);
    String senderName =
        users
            .findById(senderId)
            .map(
                u ->
                    (u.getDisplayName() != null && !u.getDisplayName().isBlank())
                        ? u.getDisplayName()
                        : "Me")
            .orElse("Me");

    if (clientMessageId != null) {
      var existing =
          sql.queryForList(
              "SELECT id,body,sent_at,read_at,message_type,media_url,media_duration_sec,call_type,call_status "
                  + "FROM chat_messages WHERE thread_id=? AND sender_id=? AND client_message_id=?",
              threadId,
              senderId,
              clientMessageId);
      if (!existing.isEmpty()) {
        var row = existing.getFirst();
        if (!normalizedBody.equals(row.get("body")))
          throw new ResponseStatusException(
              HttpStatus.CONFLICT, "Retry identifier already belongs to different message content");
        Timestamp readTs = (Timestamp) row.get("read_at");
        return new ChatDTOs.MessageView(
            (UUID) row.get("id"),
            senderId,
            senderName,
            (String) row.get("body"),
            ((Timestamp) row.get("sent_at")).toInstant(),
            true,
            readTs != null ? readTs.toInstant() : null,
            row.get("message_type") != null ? (String) row.get("message_type") : "TEXT",
            (String) row.get("media_url"),
            row.get("media_duration_sec") != null
                ? ((Number) row.get("media_duration_sec")).intValue()
                : null,
            (String) row.get("call_type"),
            (String) row.get("call_status"));
      }
    }
    if (Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM chat_thread_blocks WHERE thread_id=?)",
            Boolean.class,
            threadId)))
      throw new ResponseStatusException(
          HttpStatus.CONFLICT,
          "Messaging is blocked in this conversation. Contact support for booking issues.");

    var msg = new ChatMessage();
    msg.setThreadId(threadId);
    msg.setSenderId(senderId);
    msg.setBody(normalizedBody);
    msg.setClientMessageId(clientMessageId);
    msg.setMessageType(resolvedType);
    msg.setMediaUrl(cleanMediaUrl);
    msg.setMediaDurationSec(cleanDuration);
    msg = messages.save(msg);

    var view = toMessageView(msg, senderId, senderName);
    UUID recipientId =
        thread.getCustomerId().equals(senderId) ? thread.getWorkerId() : thread.getCustomerId();
    stream.publishMessage(recipientId, threadId, view);
    return view;
  }

  /** Appends an authentic server-generated call receipt to the conversation feed. */
  @Transactional
  public ChatDTOs.MessageView appendServerCallLog(
      ChatThread thread,
      UUID actorId,
      String callType,
      String callStatus,
      Integer durationSec,
      String summaryBody) {
    String actorName = resolvePeerDisplayName(thread, actorId);
    var msg = new ChatMessage();
    msg.setThreadId(thread.getId());
    msg.setSenderId(actorId);
    msg.setBody(summaryBody);
    msg.setMessageType("CALL_LOG");
    msg.setCallType(callType);
    msg.setCallStatus(callStatus);
    msg.setMediaDurationSec(durationSec);
    msg = messages.save(msg);

    var view = toMessageView(msg, actorId, actorName);
    stream.publishMessage(thread.getCustomerId(), thread.getId(), view);
    stream.publishMessage(thread.getWorkerId(), thread.getId(), view);
    return view;
  }

  private void validateOwnedMediaUrl(
      String mediaUrl, UUID senderId, String expectedEntityType, UUID threadId) {
    if (mediaUrl == null || mediaUrl.isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded media URL is required.");
    }
    var matcher = OWNED_MEDIA_PATTERN.matcher(mediaUrl);
    if (!matcher.matches()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Media attachment must reference an uploaded /api/v1/media asset.");
    }
    UUID assetId = UUID.fromString(matcher.group(1));
    Boolean owned =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM media_assets WHERE id = ? AND owner_id = ? "
                + "AND entity_type = ? AND (entity_id IS NULL OR entity_id = ?))",
            Boolean.class,
            assetId,
            senderId,
            expectedEntityType,
            threadId);
    if (!Boolean.TRUE.equals(owned)) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Media attachment was not found for this conversation.");
    }
  }

  private static ChatDTOs.MessageView toMessageView(
      ChatMessage msg, UUID viewerId, String senderName) {
    return new ChatDTOs.MessageView(
        msg.getId(),
        msg.getSenderId(),
        senderName,
        msg.getBody(),
        msg.getSentAt(),
        msg.getSenderId().equals(viewerId) || msg.getReadAt() != null,
        msg.getReadAt(),
        msg.getMessageType() != null ? msg.getMessageType() : "TEXT",
        msg.getMediaUrl(),
        msg.getMediaDurationSec(),
        msg.getCallType(),
        msg.getCallStatus());
  }
}
