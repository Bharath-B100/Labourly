package in.nammacrew.user;

import in.nammacrew.user.WorkerAvailabilityService.BusyDateSlot;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/workers/me/availability")
public class WorkerAvailabilityController {

  private final WorkerAvailabilityService service;

  public WorkerAvailabilityController(WorkerAvailabilityService service) {
    this.service = service;
  }

  public record ToggleDateRequest(boolean available) {}

  @GetMapping
  @PreAuthorize("hasRole('WORKER')")
  public List<BusyDateSlot> getBlockedDates(Authentication auth) {
    return service.getUpcomingBlockedDates(UUID.fromString(auth.getName()));
  }

  @PutMapping("/{date}")
  @PreAuthorize("hasRole('WORKER')")
  public List<BusyDateSlot> toggleDate(
      Authentication auth, @PathVariable String date, @RequestBody ToggleDateRequest body) {
    return service.setDateAvailability(UUID.fromString(auth.getName()), date, body.available());
  }
}
