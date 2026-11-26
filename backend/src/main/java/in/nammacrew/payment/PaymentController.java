package in.nammacrew.payment;

import in.nammacrew.payment.PaymentDTOs.BookingPaymentView;
import in.nammacrew.payment.PaymentDTOs.CheckoutOrderResponse;
import in.nammacrew.payment.PaymentDTOs.QuotePaymentPreview;
import in.nammacrew.payment.PaymentDTOs.VerifyPaymentRequest;
import in.nammacrew.payment.PaymentDTOs.WalletSummaryView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/payments")
@Tag(name = "Wage Guarantee & Payments")
public class PaymentController {

  private final WageGuaranteeService service;

  public PaymentController(WageGuaranteeService service) {
    this.service = service;
  }

  @GetMapping("/quotes/{quoteId}/preview")
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "Preview transparent fee and wage breakdown for a submitted quotation")
  public QuotePaymentPreview previewQuote(Authentication auth, @PathVariable UUID quoteId) {
    return service.previewForQuote(UUID.fromString(auth.getName()), quoteId);
  }

  @GetMapping("/bookings/{bookingId}")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
  @Operation(summary = "Inspect escrow payment state, payout transfers, and ledger entries")
  public BookingPaymentView getBookingPayment(Authentication auth, @PathVariable UUID bookingId) {
    return service.getBookingPayment(UUID.fromString(auth.getName()), bookingId);
  }

  @PostMapping("/bookings/{bookingId}/checkout")
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "Create Razorpay UPI/Route order for Wage Guarantee booking confirmation")
  public CheckoutOrderResponse initiateCheckout(Authentication auth, @PathVariable UUID bookingId) {
    return service.initiateCheckout(UUID.fromString(auth.getName()), bookingId);
  }

  @PostMapping("/bookings/{bookingId}/verify")
  @PreAuthorize("hasRole('CUSTOMER')")
  @Operation(summary = "Verify Razorpay signature, hold funds in escrow, and confirm booking")
  public BookingPaymentView verifyPayment(
      Authentication auth, @PathVariable UUID bookingId, @RequestBody VerifyPaymentRequest req) {
    return service.verifyPayment(UUID.fromString(auth.getName()), bookingId, req);
  }

  @GetMapping("/wallet/me")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER')")
  @Operation(summary = "Fetch real held escrow, released wages, fees paid, and payout transfers")
  public WalletSummaryView myWallet(Authentication auth) {
    return service.getWalletSummary(UUID.fromString(auth.getName()));
  }
}
