package in.nammacrew.dispute;

import java.util.Map;
import java.util.Set;

/** Dispute lifecycle states guarded identically in PostgreSQL V25 triggers. */
public enum DisputeState {
  OPEN,
  WORKER_RESPONDED,
  UNDER_REVIEW,
  RESOLVED;

  private static final Map<DisputeState, Set<DisputeState>> ALLOWED =
      Map.of(
          OPEN, Set.of(WORKER_RESPONDED, UNDER_REVIEW, RESOLVED),
          WORKER_RESPONDED, Set.of(UNDER_REVIEW, RESOLVED),
          UNDER_REVIEW, Set.of(RESOLVED),
          RESOLVED, Set.of());

  public boolean canTransitionTo(DisputeState next) {
    return next != null && ALLOWED.getOrDefault(this, Set.of()).contains(next);
  }
}
