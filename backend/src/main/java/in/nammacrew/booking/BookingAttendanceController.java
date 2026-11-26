package in.nammacrew.booking;

import in.nammacrew.booking.BookingAttendanceService.AttendanceLogView;
import in.nammacrew.booking.BookingAttendanceService.MarkAttendancePayload;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/bookings/{bookingId}/attendance")
@PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'CREW_LEAD')")
public class BookingAttendanceController {

  private final BookingAttendanceService service;

  public BookingAttendanceController(BookingAttendanceService service) {
    this.service = service;
  }

  @GetMapping
  public List<AttendanceLogView> list(Authentication auth, @PathVariable UUID bookingId) {
    return service.listForBooking(UUID.fromString(auth.getName()), bookingId);
  }

  @PostMapping
  public List<AttendanceLogView> mark(
      Authentication auth,
      @PathVariable UUID bookingId,
      @RequestBody MarkAttendancePayload payload) {
    return service.markDay(UUID.fromString(auth.getName()), bookingId, payload);
  }

  @PostMapping("/{logId}/confirm")
  public List<AttendanceLogView> confirm(
      Authentication auth, @PathVariable UUID bookingId, @PathVariable UUID logId) {
    return service.confirmDay(UUID.fromString(auth.getName()), bookingId, logId);
  }
}
