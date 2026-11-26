package in.nammacrew.booking;

import in.nammacrew.booking.BookingRescheduleService.ProposeReschedulePayload;
import in.nammacrew.booking.BookingRescheduleService.RescheduleRequestView;
import in.nammacrew.booking.BookingRescheduleService.RespondReschedulePayload;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/bookings/{bookingId}/reschedule")
@PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
public class BookingRescheduleController {

  private final BookingRescheduleService service;

  public BookingRescheduleController(BookingRescheduleService service) {
    this.service = service;
  }

  @GetMapping
  public List<RescheduleRequestView> list(Authentication auth, @PathVariable UUID bookingId) {
    return service.listForBooking(UUID.fromString(auth.getName()), bookingId);
  }

  @PostMapping
  public RescheduleRequestView propose(
      Authentication auth,
      @PathVariable UUID bookingId,
      @RequestBody ProposeReschedulePayload payload) {
    return service.propose(UUID.fromString(auth.getName()), bookingId, payload);
  }

  @PostMapping("/{requestId}/respond")
  public RescheduleRequestView respond(
      Authentication auth,
      @PathVariable UUID bookingId,
      @PathVariable UUID requestId,
      @RequestBody RespondReschedulePayload payload) {
    return service.respond(
        UUID.fromString(auth.getName()), bookingId, requestId, payload.decision());
  }
}
