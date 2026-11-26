package in.nammacrew.crew;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Scans idle 90-day customer-worker pairs and dispatches deduplicated My Crew rehire nudges. */
@Component
public class CrewNudgeScheduler {

  private final CrewService crewService;

  public CrewNudgeScheduler(CrewService crewService) {
    this.crewService = crewService;
  }

  @Scheduled(cron = "${labourly.scheduler.rehire-nudge-cron:0 0 10 * * *}")
  public void sendNinetyDayNudges() {
    if (!crewService.isEnabled()) {
      return;
    }
    crewService.runIdle90DayNudgeSweep();
  }
}
