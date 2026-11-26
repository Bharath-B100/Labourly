package in.nammacrew.passport;

import in.nammacrew.passport.PassportDTOs.FinancialAttestationPayload;
import in.nammacrew.passport.PassportDTOs.PublicPassportView;
import in.nammacrew.passport.PassportDTOs.UpdatePassportPrivacyRequest;
import in.nammacrew.passport.PassportDTOs.WorkerPassportView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Work Passport & Verified Credentials")
public class PassportController {

  private final PassportService service;
  private final FinancialPartnerExportProvider exportProvider;

  public PassportController(
      PassportService service, FinancialPartnerExportProvider exportProvider) {
    this.service = service;
    this.exportProvider = exportProvider;
  }

  @GetMapping("/workers/me/passport")
  @PreAuthorize("hasRole('WORKER')")
  @Operation(summary = "Recompute and fetch the signed-in worker's Verified Work Passport")
  public WorkerPassportView getMyPassport(Authentication auth) {
    return service.getMyPassport(UUID.fromString(auth.getName()));
  }

  @PatchMapping("/workers/me/passport/privacy")
  @PreAuthorize("hasRole('WORKER')")
  @Operation(summary = "Update public sharing and field visibility privacy toggles")
  public WorkerPassportView updatePrivacy(
      Authentication auth, @RequestBody UpdatePassportPrivacyRequest req) {
    return service.updatePrivacy(UUID.fromString(auth.getName()), req);
  }

  @GetMapping("/workers/me/passport/financial-export")
  @PreAuthorize("hasRole('WORKER')")
  @Operation(summary = "Export consent-gated financial attestation (503 when disabled)")
  public FinancialAttestationPayload exportFinancial(Authentication auth) {
    WorkerPassportView view = service.getMyPassport(UUID.fromString(auth.getName()));
    return exportProvider.exportAttestation(view);
  }

  @GetMapping("/passport/public/{slug}")
  @Operation(summary = "Public read-only masked Work Passport view respecting privacy toggles")
  public PublicPassportView getPublicPassport(@PathVariable String slug) {
    return service.getPublicPassportBySlug(slug);
  }

  @GetMapping(value = "/passport/public/{slug}/pdf", produces = MediaType.TEXT_HTML_VALUE)
  @Operation(summary = "Printable Work Passport certificate with embedded verification QR code")
  public String getPrintableCertificate(@PathVariable String slug) {
    return service.renderPrintableCertificateHtml(slug);
  }
}
