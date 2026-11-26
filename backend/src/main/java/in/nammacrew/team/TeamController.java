package in.nammacrew.team;

import in.nammacrew.team.TeamDTOs.*;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class TeamController {

  private final TeamService teams;

  public TeamController(TeamService teams) {
    this.teams = teams;
  }

  @GetMapping("/teams/me")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  public TeamOverviewResponse getMyTeams(Authentication auth) {
    return teams.getMyOverview(UUID.fromString(auth.getName()));
  }

  @PostMapping("/teams")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  @ResponseStatus(HttpStatus.CREATED)
  public TeamView createTeam(Authentication auth, @RequestBody CreateTeamRequest req) {
    return teams.createTeam(UUID.fromString(auth.getName()), req);
  }

  @PostMapping("/teams/{teamId}/members")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  @ResponseStatus(HttpStatus.CREATED)
  public TeamView inviteMember(
      Authentication auth, @PathVariable UUID teamId, @RequestBody InviteMemberRequest req) {
    return teams.inviteMember(UUID.fromString(auth.getName()), teamId, req);
  }

  @PostMapping("/teams/{teamId}/members/respond")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  public TeamOverviewResponse respondToInvite(
      Authentication auth, @PathVariable UUID teamId, @RequestBody RespondInviteRequest req) {
    return teams.respondToInvite(
        UUID.fromString(auth.getName()), teamId, req == null ? null : req.decision());
  }

  @DeleteMapping("/teams/{teamId}/members/{workerId}")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  public TeamView removeMember(
      Authentication auth, @PathVariable UUID teamId, @PathVariable UUID workerId) {
    return teams.removeMember(UUID.fromString(auth.getName()), teamId, workerId);
  }

  @PutMapping("/teams/{teamId}/splits")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  public TeamView updateDefaultSplits(
      Authentication auth, @PathVariable UUID teamId, @RequestBody UpdateTeamSplitsRequest req) {
    return teams.updateDefaultSplits(UUID.fromString(auth.getName()), teamId, req);
  }

  @GetMapping("/teams/my-earnings")
  @PreAuthorize("hasAnyRole('WORKER', 'CREW_LEAD')")
  public MemberEarningsResponse getMyCrewEarnings(Authentication auth) {
    return teams.getMyCrewEarnings(UUID.fromString(auth.getName()));
  }

  @GetMapping("/bookings/{bookingId}/crew")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'CREW_LEAD')")
  public BookingCrewBreakdownView getBookingCrewBreakdown(
      Authentication auth, @PathVariable UUID bookingId) {
    return teams.getBookingCrewBreakdown(UUID.fromString(auth.getName()), bookingId);
  }
}
