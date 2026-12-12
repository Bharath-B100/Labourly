package in.nammacrew.user;

import in.nammacrew.user.WorkerVerificationService.WorkerVerificationView;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/workers/me/verification")
@PreAuthorize("hasRole('WORKER')")
public class WorkerVerificationController {

  private final WorkerVerificationService verifications;

  public record SubmitVerificationRequest(
      @Size(max = 32) String verificationType,
      UUID documentMediaId,
      @Size(max = 250) String note) {}

  public WorkerVerificationController(WorkerVerificationService verifications) {
    this.verifications = verifications;
  }

  @GetMapping
  public WorkerVerificationView status(Authentication auth) {
    return verifications.getMyVerificationStatus(UUID.fromString(auth.getName()));
  }

  @PostMapping
  public WorkerVerificationView request(
      Authentication auth, @RequestBody(required = false) SubmitVerificationRequest body) {
    return verifications.requestReview(
        UUID.fromString(auth.getName()),
        body == null ? null : body.verificationType(),
        body == null ? null : body.documentMediaId(),
        body == null ? null : body.note());
  }
}
