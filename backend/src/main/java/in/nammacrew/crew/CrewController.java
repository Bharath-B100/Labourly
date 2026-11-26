package in.nammacrew.crew;

import in.nammacrew.crew.CrewDTOs.CrewMemberView;
import in.nammacrew.crew.CrewDTOs.NudgePreferenceRequest;
import in.nammacrew.crew.CrewDTOs.NudgePreferenceView;
import in.nammacrew.crew.CrewDTOs.RegularCustomerView;
import in.nammacrew.crew.CrewDTOs.RehireRequest;
import in.nammacrew.crew.CrewDTOs.RehireResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "My Crew & 1-Tap Repeat Hiring")
public class CrewController {

  private final CrewService service;

  public CrewController(CrewService service) {
    this.service = service;
  }

  @GetMapping("/customers/me/crew")
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "List past completed workers for customer with 3% repeat-pair eligibility")
  public List<CrewMemberView> myCrew(Authentication auth) {
    return service.getMyCrew(UUID.fromString(auth.getName()));
  }

  @PostMapping("/customers/me/rehire")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(
      summary =
          "One-tap rehire: pre-fills requirement, validates schedule/coverage, invites worker")
  public RehireResponse rehire(Authentication auth, @RequestBody RehireRequest req) {
    return service.rehireWorker(UUID.fromString(auth.getName()), req);
  }

  @PostMapping("/customers/me/rehire-nudges/{nudgeId}/dismiss")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "Dismiss a 90-day rehire reminder nudge")
  public void dismissNudge(Authentication auth, @PathVariable UUID nudgeId) {
    service.dismissNudge(UUID.fromString(auth.getName()), nudgeId);
  }

  @PutMapping("/customers/me/rehire-nudges/preferences")
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "Opt out or opt back into 90-day My Crew rehire reminders")
  public NudgePreferenceView setNudgeOptOut(
      Authentication auth, @RequestBody NudgePreferenceRequest req) {
    return service.setNudgeOptOut(UUID.fromString(auth.getName()), req != null && req.optOut());
  }

  @GetMapping("/workers/me/regular-customers")
  @PreAuthorize("hasRole('WORKER')")
  @Operation(summary = "List worker's repeat/regular customers (phone & PII masked)")
  public List<RegularCustomerView> regularCustomers(Authentication auth) {
    return service.getRegularCustomers(UUID.fromString(auth.getName()));
  }
}
