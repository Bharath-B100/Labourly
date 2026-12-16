package in.nammacrew.chat;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "chat_messages")
public class ChatMessage {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "thread_id", nullable = false)
  private UUID threadId;

  @Column(name = "sender_id", nullable = false)
  private UUID senderId;

  @Column(name = "body", nullable = false)
  private String body;

  @Column(name = "client_message_id", length = 80)
  private String clientMessageId;

  @Column(name = "message_type", nullable = false, length = 24)
  private String messageType = "TEXT";

  @Column(name = "media_url", length = 512)
  private String mediaUrl;

  @Column(name = "media_duration_sec")
  private Integer mediaDurationSec;

  @Column(name = "call_type", length = 16)
  private String callType;

  @Column(name = "call_status", length = 24)
  private String callStatus;

  @Column(name = "sent_at", nullable = false, updatable = false)
  private Instant sentAt = Instant.now();

  @Column(name = "read_at")
  private Instant readAt;

  public UUID getId() {
    return id;
  }

  public UUID getThreadId() {
    return threadId;
  }

  public UUID getSenderId() {
    return senderId;
  }

  public String getBody() {
    return body;
  }

  public String getClientMessageId() {
    return clientMessageId;
  }

  public String getMessageType() {
    return messageType;
  }

  public String getMediaUrl() {
    return mediaUrl;
  }

  public Integer getMediaDurationSec() {
    return mediaDurationSec;
  }

  public String getCallType() {
    return callType;
  }

  public String getCallStatus() {
    return callStatus;
  }

  public Instant getSentAt() {
    return sentAt;
  }

  public Instant getReadAt() {
    return readAt;
  }

  public void setThreadId(UUID threadId) {
    this.threadId = threadId;
  }

  public void setSenderId(UUID senderId) {
    this.senderId = senderId;
  }

  public void setBody(String body) {
    this.body = body;
  }

  public void setClientMessageId(String value) {
    clientMessageId = value;
  }

  public void setMessageType(String messageType) {
    this.messageType = messageType;
  }

  public void setMediaUrl(String mediaUrl) {
    this.mediaUrl = mediaUrl;
  }

  public void setMediaDurationSec(Integer mediaDurationSec) {
    this.mediaDurationSec = mediaDurationSec;
  }

  public void setCallType(String callType) {
    this.callType = callType;
  }

  public void setCallStatus(String callStatus) {
    this.callStatus = callStatus;
  }

  public void setReadAt(Instant readAt) {
    this.readAt = readAt;
  }
}
