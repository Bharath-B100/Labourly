package in.nammacrew.payment;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

class PaymentMathTest {

  @Test
  void convertsRupeesToExactPaiseWithoutFloatingPointLoss() {
    assertEquals(100_000L, PaymentMath.rupeesToPaise(new BigDecimal("1000.00")));
    assertEquals(12_345L, PaymentMath.rupeesToPaise(new BigDecimal("123.45")));
    assertThrows(
        IllegalArgumentException.class, () -> PaymentMath.rupeesToPaise(new BigDecimal("0")));
    assertThrows(
        IllegalArgumentException.class, () -> PaymentMath.rupeesToPaise(new BigDecimal("-50.00")));
    assertThrows(
        IllegalArgumentException.class, () -> PaymentMath.rupeesToPaise(new BigDecimal("10.123")));
  }

  @Test
  void computesContractsForAllThreePricingBasesAndFeeTiers() {
    // FIXED_TOTAL Rs 2500 with 8% first-pair fee
    var fixedFirst =
        PaymentMath.computeContractTerms(
            250_000L, "FIXED_TOTAL", 3, 2, 800, 0, "DEDUCT_FROM_GROSS");
    assertEquals(250_000L, fixedFirst.grossPaise());
    assertEquals(250_000L, fixedFirst.customerPayablePaise());
    assertEquals(20_000L, fixedFirst.platformFeeTotalPaise());
    assertEquals(230_000L, fixedFirst.netWorkerTotalPaise());

    // PER_DAY Rs 800 for 4 days with 3% repeat-pair fee
    var perDayRepeat =
        PaymentMath.computeContractTerms(80_000L, "PER_DAY", 4, 1, 300, 0, "DEDUCT_FROM_GROSS");
    assertEquals(320_000L, perDayRepeat.grossPaise());
    assertEquals(9_600L, perDayRepeat.platformFeeTotalPaise());
    assertEquals(310_400L, perDayRepeat.netWorkerTotalPaise());

    // PER_WORKER_PER_DAY Rs 700 x 3 days x 2 workers = 4200, ADD_ON_CUSTOMER 8% fee
    var perWorkerAddOn =
        PaymentMath.computeContractTerms(
            70_000L, "PER_WORKER_PER_DAY", 3, 2, 800, 0, "ADD_ON_CUSTOMER");
    assertEquals(420_000L, perWorkerAddOn.grossPaise());
    assertEquals(33_600L, perWorkerAddOn.platformFeeTotalPaise());
    assertEquals(453_600L, perWorkerAddOn.customerPayablePaise());
    assertEquals(420_000L, perWorkerAddOn.netWorkerTotalPaise());
  }

  @Test
  void dailyAndHalfDayReleasesConserveExactPaiseAcrossRoundingRemainders() {
    // Rs 1000 across 3 days = 100_000 paise -> day1=33_333, day2=33_333, day3=33_334 (zero drift)
    long payable = 100_000L;
    long remHeld = payable;
    long remFee = 8_000L;

    var d1 = PaymentMath.computeDayRelease(payable, remHeld, remFee, 3, 0, 800, "PRESENT");
    assertEquals(33_333L, d1.grossPaise());
    remHeld -= d1.grossPaise();
    remFee -= d1.feePaise();

    var d2 = PaymentMath.computeDayRelease(payable, remHeld, remFee, 3, 1, 800, "PRESENT");
    assertEquals(33_333L, d2.grossPaise());
    remHeld -= d2.grossPaise();
    remFee -= d2.feePaise();

    var d3 = PaymentMath.computeDayRelease(payable, remHeld, remFee, 3, 2, 800, "PRESENT");
    assertEquals(33_334L, d3.grossPaise());
    assertEquals(remFee, d3.feePaise());
    assertEquals(0L, remHeld - d3.grossPaise());
    assertEquals(100_000L, d1.grossPaise() + d2.grossPaise() + d3.grossPaise());

    // Half-day and Absent
    var half = PaymentMath.computeDayRelease(100_000L, 100_000L, 8_000L, 2, 0, 800, "HALF_DAY");
    assertEquals(25_000L, half.grossPaise());
    var absent = PaymentMath.computeDayRelease(100_000L, 100_000L, 8_000L, 2, 0, 800, "ABSENT");
    assertEquals(0L, absent.grossPaise());
  }

  @Test
  void paymentStateMachineForbidsIllegalTransitions() {
    assertTrue(PaymentContractState.PENDING.canTransitionTo(PaymentContractState.HELD));
    assertTrue(PaymentContractState.PENDING.canTransitionTo(PaymentContractState.FAILED));
    assertTrue(PaymentContractState.HELD.canTransitionTo(PaymentContractState.PARTIALLY_RELEASED));
    assertTrue(PaymentContractState.HELD.canTransitionTo(PaymentContractState.DISPUTED));
    assertFalse(PaymentContractState.PENDING.canTransitionTo(PaymentContractState.RELEASED));
    assertFalse(PaymentContractState.FAILED.canTransitionTo(PaymentContractState.HELD));
    assertFalse(PaymentContractState.RELEASED.canTransitionTo(PaymentContractState.REFUNDED));
    assertFalse(PaymentContractState.REFUNDED.canTransitionTo(PaymentContractState.RELEASED));
  }

  @Test
  void cancellationSplitConservesRemainder() {
    var lateCancel = PaymentMath.computeCancellationSplit(100_000L, 7500, 2500);
    assertEquals(75_000L, lateCancel.customerRefundPaise());
    assertEquals(25_000L, lateCancel.workerCompensationPaise());
  }

  @Test
  void crewSplitsEnforce10000BpsAndConserveExactPaiseWithoutDrift() {
    var leadId = java.util.UUID.randomUUID();
    var h1Id = java.util.UUID.randomUUID();
    var h2Id = java.util.UUID.randomUUID();
    var specs =
        java.util.List.of(
            new PaymentMath.SplitSpec(leadId, 5000),
            new PaymentMath.SplitSpec(h1Id, 3000),
            new PaymentMath.SplitSpec(h2Id, 2000));
    PaymentMath.validateCrewSplits(specs);

    assertThrows(
        IllegalArgumentException.class,
        () ->
            PaymentMath.validateCrewSplits(
                java.util.List.of(
                    new PaymentMath.SplitSpec(leadId, 6000),
                    new PaymentMath.SplitSpec(h1Id, 3000))));

    // Odd total paise across 3 workers (3334 / 3333 / 3333)
    var unevenSpecs =
        java.util.List.of(
            new PaymentMath.SplitSpec(leadId, 3334),
            new PaymentMath.SplitSpec(h1Id, 3333),
            new PaymentMath.SplitSpec(h2Id, 3333));
    long oddTotal = 100_001L;
    var allocs = PaymentMath.allocateByBps(oddTotal, leadId, unevenSpecs);
    assertEquals(
        oddTotal, allocs.stream().mapToLong(PaymentMath.MemberAllocation::amountPaise).sum());

    // Multi-day per-member releases sum back identically to each member's planned allocation
    long h1Planned = allocs.get(1).amountPaise();
    long remHeld = oddTotal;
    long remFee = 8_000L;
    long h1Rel = 0L;
    for (int d = 0; d < 3; d++) {
      var share =
          PaymentMath.computeCrewMemberDayRelease(
              h1Planned, h1Rel, remHeld, remFee, 3, d, 800, "PRESENT");
      h1Rel += share.grossPaise();
      remHeld -= share.grossPaise();
      remFee -= share.feePaise();
    }
    assertEquals(h1Planned, h1Rel);

    var teamRel =
        PaymentMath.splitReleaseAcrossTeam(
            new PaymentMath.ReleaseShare(100_001L, 8_001L, 92_000L), leadId, unevenSpecs);
    assertEquals(
        100_001L, teamRel.stream().mapToLong(PaymentMath.CrewMemberReleaseShare::grossPaise).sum());
    assertEquals(
        92_000L, teamRel.stream().mapToLong(PaymentMath.CrewMemberReleaseShare::netPaise).sum());
    assertEquals(
        8_001L, teamRel.stream().mapToLong(PaymentMath.CrewMemberReleaseShare::feePaise).sum());
  }

  @Test
  void razorpayGatewayFailsClosedWhenUnconfiguredAndVerifiesHmac() throws Exception {
    var empty =
        new RazorpayGatewayService(
            "",
            "",
            "",
            false,
            new StaticListableBeanFactory()
                .getBeanProvider(com.fasterxml.jackson.databind.ObjectMapper.class));
    assertFalse(empty.isConfigured());
    assertThrows(
        in.nammacrew.auth.AuthFailure.class,
        () -> empty.createBookingOrderPaise(java.util.UUID.randomUUID(), 50_000L, null, 0L));

    var configured =
        new RazorpayGatewayService(
            "rzp_test_1",
            "secret_key_123",
            "wh_secret_456",
            true,
            new StaticListableBeanFactory()
                .getBeanProvider(com.fasterxml.jackson.databind.ObjectMapper.class));
    String orderSig = hmac("order_1|pay_1", "secret_key_123");
    assertTrue(configured.verifySignature("order_1", "pay_1", orderSig));
    assertFalse(configured.verifySignature("order_1", "pay_1", "deadbeef"));

    String body = "{\"event\":\"payment.captured\"}";
    assertTrue(configured.verifyWebhookSignature(body, hmac(body, "wh_secret_456")));
    assertFalse(configured.verifyWebhookSignature(body, "bad_sig"));
  }

  private static String hmac(String payload, String secret) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
  }
}
