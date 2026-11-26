package in.nammacrew.admin;

import in.nammacrew.admin.AdminDTOs.AdminUserView;
import in.nammacrew.admin.AdminDTOs.OverviewStats;
import in.nammacrew.admin.AdminDTOs.UserStatusRequest;
import in.nammacrew.admin.AdminDTOs.VerificationDecisionRequest;
import in.nammacrew.admin.AdminDTOs.VerificationQueueItem;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

  private final AdminService admin;

  public AdminController(AdminService admin) {
    this.admin = admin;
  }

  @GetMapping("/overview")
  public OverviewStats overview() {
    return admin.getOverview();
  }

  @GetMapping("/verifications")
  public List<VerificationQueueItem> verifications() {
    return admin.listVerifications();
  }

  @PostMapping("/verifications/{id}/decision")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void decideVerification(
      Authentication auth, @PathVariable UUID id, @RequestBody VerificationDecisionRequest req) {
    admin.decideVerification(UUID.fromString(auth.getName()), id, req.status());
  }

  @GetMapping("/users")
  public List<AdminUserView> users() {
    return admin.listUsers();
  }

  @PostMapping("/users/{id}/status")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void updateUserStatus(@PathVariable UUID id, @RequestBody UserStatusRequest req) {
    admin.updateUserStatus(id, req.status());
  }
}
