package in.nammacrew.support;

import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class SupportController {
  private final SupportService service;
  private final AccountDeletionService deletions;

  public SupportController(SupportService service, AccountDeletionService deletions) {
    this.service = service;
    this.deletions = deletions;
  }

  public record NewRequest(String kind, String details) {}

  public record Review(String status, String note) {}

  public record DeleteAccountRequest(String confirmation) {}

  @PostMapping("/account/delete")
  public AccountDeletionService.DeletionResult deleteAccount(
      Authentication auth,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody DeleteAccountRequest request) {
    String token =
        authHeader != null && authHeader.regionMatches(true, 0, "Bearer ", 0, 7)
            ? authHeader.substring(7).trim()
            : "";
    return deletions.deleteAccount(
        UUID.fromString(auth.getName()), token, request == null ? null : request.confirmation());
  }

  @PostMapping("/support/requests")
  public SupportService.Request create(Authentication auth, @RequestBody NewRequest r) {
    return service.create(UUID.fromString(auth.getName()), r.kind(), r.details());
  }

  @GetMapping("/support/requests")
  public List<SupportService.Request> mine(Authentication auth) {
    return service.mine(UUID.fromString(auth.getName()));
  }

  @GetMapping("/admin/support/requests")
  public List<SupportService.Request> queue() {
    return service.queue();
  }

  @PatchMapping("/admin/support/requests/{id}")
  public void review(Authentication auth, @PathVariable UUID id, @RequestBody Review r) {
    service.review(UUID.fromString(auth.getName()), id, r.status(), r.note());
  }
}
