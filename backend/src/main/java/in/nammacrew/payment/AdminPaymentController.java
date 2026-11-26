package in.nammacrew.payment;

import in.nammacrew.payment.PaymentDTOs.AdminAuditLogView;
import in.nammacrew.payment.PaymentDTOs.AdminContractView;
import in.nammacrew.payment.PaymentDTOs.AdminPaymentActionRequest;
import in.nammacrew.payment.PaymentDTOs.ReconciliationRunView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin Payment Oversight & Reconciliation")
public class AdminPaymentController {

  private final WageGuaranteeService service;

  public AdminPaymentController(WageGuaranteeService service) {
    this.service = service;
  }

  @GetMapping("/payments")
  @Operation(summary = "List booking wage-guarantee contracts and ledger balances")
  public List<AdminContractView> listContracts() {
    return service.listAdminContracts();
  }

  @GetMapping("/payments/audit")
  @Operation(summary = "List immutable admin manual payment actions")
  public List<AdminAuditLogView> listAuditLogs() {
    return service.listAdminAuditLogs();
  }

  @PostMapping("/payments/{contractId}/action")
  @Operation(summary = "Execute HOLD, RELEASE, or REFUND manually with mandatory reason")
  public AdminContractView act(
      Authentication auth,
      @PathVariable UUID contractId,
      @RequestBody AdminPaymentActionRequest req) {
    return service.adminAction(UUID.fromString(auth.getName()), contractId, req);
  }

  @GetMapping("/reconciliation")
  @Operation(summary = "List daily ledger vs gateway reconciliation runs and mismatches")
  public List<ReconciliationRunView> listReconciliation() {
    return service.listReconciliationRuns();
  }

  @PostMapping("/reconciliation/run")
  @Operation(summary = "Trigger manual ledger vs Razorpay reconciliation run")
  public ReconciliationRunView runReconciliation(Authentication auth) {
    return service.runReconciliation(UUID.fromString(auth.getName()));
  }
}
