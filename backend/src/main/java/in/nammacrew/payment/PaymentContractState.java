package in.nammacrew.payment;

import java.util.Map;
import java.util.Set;

/**
 * Payment contract lifecycle state machine. Every state transition must preserve the double-entry
 * escrow balance invariant and forbid illegal state jumps.
 */
public enum PaymentContractState {
  PENDING,
  HELD,
  PARTIALLY_RELEASED,
  RELEASED,
  DISPUTED,
  /**
   * Ledger has been posted (refunded_paise is updated) but the gateway call failed or was deferred.
   * The reconciliation scheduler retries the gateway refund and transitions this to REFUNDED once
   * it succeeds, or leaves it as PENDING_REFUND for the next retry cycle.
   */
  PENDING_REFUND,
  REFUNDED,
  FAILED;

  private static final Map<PaymentContractState, Set<PaymentContractState>> ALLOWED_TRANSITIONS =
      Map.of(
          PENDING, Set.of(HELD, FAILED, REFUNDED, PENDING_REFUND),
          HELD, Set.of(PARTIALLY_RELEASED, RELEASED, DISPUTED, REFUNDED, PENDING_REFUND),
          PARTIALLY_RELEASED,
              Set.of(PARTIALLY_RELEASED, RELEASED, DISPUTED, REFUNDED, PENDING_REFUND),
          DISPUTED, Set.of(HELD, PARTIALLY_RELEASED, RELEASED, REFUNDED, PENDING_REFUND),
          PENDING_REFUND, Set.of(REFUNDED, PARTIALLY_RELEASED, HELD, PENDING_REFUND),
          RELEASED, Set.of(),
          REFUNDED, Set.of(),
          FAILED, Set.of());

  public boolean canTransitionTo(PaymentContractState next) {
    return next != null && ALLOWED_TRANSITIONS.getOrDefault(this, Set.of()).contains(next);
  }
}
