package in.nammacrew.payment;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Scheduled jobs for Phase 1 Wage Guarantee: 24h attendance auto-release, abandoned checkout
 * cleanup, and daily gateway vs ledger reconciliation. Inactive unless wageGuaranteeEnabled=true.
 */
@Component
public class WageGuaranteeScheduler {

  private final WageGuaranteeService wageGuarantee;

  public WageGuaranteeScheduler(WageGuaranteeService wageGuarantee) {
    this.wageGuarantee = wageGuarantee;
  }

  @Scheduled(fixedDelayString = "${labourly.scheduler.auto-release-ms:300000}")
  public void autoReleaseAttendance() {
    if (!wageGuarantee.isEnabled()) return;
    wageGuarantee.runAutoReleaseSweep();
  }

  @Scheduled(fixedDelayString = "${labourly.scheduler.checkout-expiry-ms:300000}")
  public void expireAbandonedCheckouts() {
    if (!wageGuarantee.isEnabled()) return;
    wageGuarantee.expireAbandonedCheckouts();
  }

  @Scheduled(cron = "${labourly.scheduler.reconciliation-cron:0 30 2 * * *}")
  public void dailyReconciliation() {
    if (!wageGuarantee.isEnabled()) return;
    wageGuarantee.runReconciliation(null);
  }

  /** Retries gateway refund calls that failed transiently (PENDING_REFUND contracts). */
  @Scheduled(fixedDelayString = "${labourly.scheduler.refund-retry-ms:600000}")
  public void retryPendingGatewayRefunds() {
    if (!wageGuarantee.isEnabled()) return;
    wageGuarantee.retryPendingGatewayRefunds();
  }
}
