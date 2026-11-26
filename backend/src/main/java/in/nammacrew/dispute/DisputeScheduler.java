package in.nammacrew.dispute;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Periodically checks overdue worker-response and admin-resolution dispute SLAs. */
@Component
public class DisputeScheduler {

  private final DisputeService disputes;

  public DisputeScheduler(DisputeService disputes) {
    this.disputes = disputes;
  }

  @Scheduled(fixedDelayString = "${labourly.scheduler.dispute-sla-ms:300000}")
  public void scanOverdueSlas() {
    if (!disputes.isEnabled()) {
      return;
    }
    disputes.runSlaMonitorSweep();
  }
}
