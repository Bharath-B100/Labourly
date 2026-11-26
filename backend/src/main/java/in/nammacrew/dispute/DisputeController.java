package in.nammacrew.dispute;

import in.nammacrew.dispute.DisputeDTOs.AddEvidenceRequest;
import in.nammacrew.dispute.DisputeDTOs.DisputeView;
import in.nammacrew.dispute.DisputeDTOs.OpenDisputeRequest;
import in.nammacrew.dispute.DisputeDTOs.WorkerRespondDisputeRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Disputes & Rework Guarantee")
public class DisputeController {

  private final DisputeService service;

  public DisputeController(DisputeService service) {
    this.service = service;
  }

  @PostMapping("/bookings/{bookingId}/disputes")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "Open a work issue or rework dispute and freeze held escrow")
  public DisputeView openDispute(
      Authentication auth, @PathVariable UUID bookingId, @RequestBody OpenDisputeRequest req) {
    return service.openDispute(UUID.fromString(auth.getName()), bookingId, req);
  }

  @GetMapping("/bookings/{bookingId}/dispute")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'ADMIN')")
  @Operation(summary = "Fetch dispute details for a booking")
  public DisputeView getByBooking(Authentication auth, @PathVariable UUID bookingId) {
    return service.getDisputeByBookingId(UUID.fromString(auth.getName()), bookingId);
  }

  @GetMapping("/disputes/{disputeId}")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'ADMIN')")
  @Operation(summary = "Fetch dispute details and evidence timeline by ID")
  public DisputeView getById(Authentication auth, @PathVariable UUID disputeId) {
    return service.getDisputeById(UUID.fromString(auth.getName()), disputeId);
  }

  @PostMapping("/disputes/{disputeId}/respond")
  @PreAuthorize("hasRole('WORKER')")
  @Operation(summary = "Submit worker counter-evidence or offer free rework")
  public DisputeView respond(
      Authentication auth,
      @PathVariable UUID disputeId,
      @RequestBody WorkerRespondDisputeRequest req) {
    return service.respondToDispute(UUID.fromString(auth.getName()), disputeId, req);
  }

  @PostMapping("/disputes/{disputeId}/evidence")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
  @Operation(summary = "Attach additional photo evidence or notes to an active dispute")
  public DisputeView addEvidence(
      Authentication auth, @PathVariable UUID disputeId, @RequestBody AddEvidenceRequest req) {
    return service.addEvidence(UUID.fromString(auth.getName()), disputeId, req);
  }
}
