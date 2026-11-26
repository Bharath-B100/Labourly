package in.nammacrew.dispute;

import static org.junit.jupiter.api.Assertions.*;

import in.nammacrew.payment.PaymentContractState;
import org.junit.jupiter.api.Test;

class DisputeStateTest {

  @Test
  void enforcesValidAndIllegalDisputeStateTransitions() {
    assertTrue(DisputeState.OPEN.canTransitionTo(DisputeState.WORKER_RESPONDED));
    assertTrue(DisputeState.OPEN.canTransitionTo(DisputeState.UNDER_REVIEW));
    assertTrue(DisputeState.OPEN.canTransitionTo(DisputeState.RESOLVED));
    assertTrue(DisputeState.WORKER_RESPONDED.canTransitionTo(DisputeState.UNDER_REVIEW));
    assertTrue(DisputeState.UNDER_REVIEW.canTransitionTo(DisputeState.RESOLVED));

    assertFalse(DisputeState.WORKER_RESPONDED.canTransitionTo(DisputeState.OPEN));
    assertFalse(DisputeState.UNDER_REVIEW.canTransitionTo(DisputeState.WORKER_RESPONDED));
    assertFalse(DisputeState.RESOLVED.canTransitionTo(DisputeState.OPEN));
    assertFalse(DisputeState.RESOLVED.canTransitionTo(DisputeState.UNDER_REVIEW));
  }

  @Test
  void allowsReworkResumeFromDisputedToHeldWhileKeepingIllegalJumpsBlocked() {
    assertTrue(PaymentContractState.DISPUTED.canTransitionTo(PaymentContractState.HELD));
    assertTrue(
        PaymentContractState.DISPUTED.canTransitionTo(PaymentContractState.PARTIALLY_RELEASED));
    assertTrue(PaymentContractState.DISPUTED.canTransitionTo(PaymentContractState.RELEASED));
    assertTrue(PaymentContractState.DISPUTED.canTransitionTo(PaymentContractState.REFUNDED));
    assertFalse(PaymentContractState.FAILED.canTransitionTo(PaymentContractState.DISPUTED));
    assertFalse(PaymentContractState.RELEASED.canTransitionTo(PaymentContractState.DISPUTED));
  }
}
