package in.nammacrew.chat;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/chat")
@PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
public class ChatCallController {

  private final ChatCallService calls;

  public ChatCallController(ChatCallService calls) {
    this.calls = calls;
  }

  @GetMapping("/calls/ice-servers")
  public List<ChatCallDTOs.IceServerView> iceServers() {
    return calls.getIceServers();
  }

  @GetMapping("/calls/incoming")
  public ResponseEntity<ChatCallDTOs.CallSessionView> incoming(Authentication auth) {
    Optional<ChatCallDTOs.CallSessionView> call =
        calls.getIncomingCall(UUID.fromString(auth.getName()));
    return call.map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
  }

  @PostMapping("/threads/{threadId}/calls")
  @ResponseStatus(HttpStatus.CREATED)
  public ChatCallDTOs.CallSessionView startCall(
      Authentication auth,
      @PathVariable UUID threadId,
      @RequestBody ChatCallDTOs.StartCallRequest request) {
    return calls.startCall(
        threadId, UUID.fromString(auth.getName()), request.callType(), request.offerSdp());
  }

  @GetMapping("/calls/{callId}")
  public ChatCallDTOs.CallSessionView getCall(
      Authentication auth,
      @PathVariable UUID callId,
      @RequestParam(defaultValue = "0") long afterSignalId) {
    return calls.getCallState(callId, UUID.fromString(auth.getName()), afterSignalId);
  }

  @PostMapping("/calls/{callId}/answer")
  public ChatCallDTOs.CallSessionView answerCall(
      Authentication auth,
      @PathVariable UUID callId,
      @RequestBody ChatCallDTOs.AnswerCallRequest request) {
    return calls.answerCall(callId, UUID.fromString(auth.getName()), request.answerSdp());
  }

  @PostMapping("/calls/{callId}/signals")
  @ResponseStatus(HttpStatus.CREATED)
  public ChatCallDTOs.CallSignalView addSignal(
      Authentication auth,
      @PathVariable UUID callId,
      @RequestBody ChatCallDTOs.SignalRequest request) {
    return calls.addSignal(
        callId, UUID.fromString(auth.getName()), request.signalType(), request.payload());
  }

  @PostMapping("/calls/{callId}/decline")
  public ChatCallDTOs.CallSessionView declineCall(Authentication auth, @PathVariable UUID callId) {
    return calls.declineCall(callId, UUID.fromString(auth.getName()));
  }

  @PostMapping("/calls/{callId}/end")
  public ChatCallDTOs.CallSessionView endCall(Authentication auth, @PathVariable UUID callId) {
    return calls.endCall(callId, UUID.fromString(auth.getName()));
  }
}
