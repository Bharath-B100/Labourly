package in.nammacrew.chat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class ChatCallDTOs {

  public record IceServerView(List<String> urls, String username, String credential) {}

  public record CallSignalView(
      long id, UUID senderId, String signalType, String payload, Instant createdAt) {}

  public record CallSessionView(
      UUID id,
      UUID threadId,
      UUID bookingId,
      UUID callerId,
      UUID calleeId,
      String peerName,
      String requirementTitle,
      String callType,
      String status,
      String offerSdp,
      String answerSdp,
      Instant startedAt,
      Instant answeredAt,
      Instant endedAt,
      Integer durationSec,
      List<CallSignalView> signals) {}

  public record StartCallRequest(String callType, String offerSdp) {}

  public record AnswerCallRequest(String answerSdp) {}

  public record SignalRequest(String signalType, String payload) {}
}
