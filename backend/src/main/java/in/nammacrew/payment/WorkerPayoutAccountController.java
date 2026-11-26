package in.nammacrew.payment;

import in.nammacrew.payment.PaymentDTOs.SavePayoutAccountRequest;
import in.nammacrew.payment.PaymentDTOs.WorkerPayoutAccountView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/workers/me/payout-account")
@PreAuthorize("hasRole('WORKER')")
@Tag(name = "Worker Payout Account")
public class WorkerPayoutAccountController {

  private final WageGuaranteeService service;

  public WorkerPayoutAccountController(WageGuaranteeService service) {
    this.service = service;
  }

  @GetMapping
  @Operation(summary = "Get worker masked UPI payout destination")
  public WorkerPayoutAccountView getMyAccount(Authentication auth) {
    return service.getWorkerPayoutAccount(UUID.fromString(auth.getName()));
  }

  @PutMapping
  @Operation(summary = "Save masked UPI handle for Razorpay Route wage payouts")
  public WorkerPayoutAccountView saveMyAccount(
      Authentication auth, @RequestBody SavePayoutAccountRequest req) {
    return service.saveWorkerPayoutAccount(UUID.fromString(auth.getName()), req);
  }
}
