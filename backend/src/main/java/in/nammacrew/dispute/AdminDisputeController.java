package in.nammacrew.dispute;

import in.nammacrew.dispute.DisputeDTOs.AdminDisputeDossierView;
import in.nammacrew.dispute.DisputeDTOs.AdminResolveDisputeRequest;
import in.nammacrew.dispute.DisputeDTOs.DisputeSummaryView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/disputes")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin Dispute Resolution Console")
public class AdminDisputeController {

  private final DisputeService service;

  public AdminDisputeController(DisputeService service) {
    this.service = service;
  }

  @GetMapping
  @Operation(summary = "List all customer-worker disputes with SLA indicators")
  public List<DisputeSummaryView> listDisputes() {
    return service.listAdminDisputes();
  }

  @GetMapping("/{disputeId}/dossier")
  @Operation(summary = "Fetch unified dispute dossier with chat, attendance, photos, and ledger")
  public AdminDisputeDossierView getDossier(@PathVariable UUID disputeId) {
    return service.getAdminDossier(disputeId);
  }

  @PostMapping("/{disputeId}/under-review")
  @Operation(summary = "Move dispute to UNDER_REVIEW during admin investigation")
  public AdminDisputeDossierView markUnderReview(
      Authentication auth, @PathVariable UUID disputeId) {
    return service.markUnderReview(UUID.fromString(auth.getName()), disputeId);
  }

  @PostMapping("/{disputeId}/resolve")
  @Operation(
      summary = "Resolve dispute with FULL_RELEASE, PARTIAL_SPLIT, FULL_REFUND, or REWORK_AGREED")
  public AdminDisputeDossierView resolve(
      Authentication auth,
      @PathVariable UUID disputeId,
      @RequestBody AdminResolveDisputeRequest req) {
    return service.resolveDispute(UUID.fromString(auth.getName()), disputeId, req);
  }
}
