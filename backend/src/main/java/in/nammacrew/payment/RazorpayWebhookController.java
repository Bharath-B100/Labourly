package in.nammacrew.payment;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/webhooks/razorpay")
@Tag(name = "Payment Gateway Webhooks")
public class RazorpayWebhookController {

  private final WageGuaranteeService service;

  public RazorpayWebhookController(WageGuaranteeService service) {
    this.service = service;
  }

  @PostMapping
  @Operation(summary = "Idempotent HMAC-SHA256 verified Razorpay webhook receiver")
  public Map<String, String> receive(
      @RequestBody String rawBody,
      @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature,
      @RequestHeader(value = "X-Razorpay-Event-Id", required = false) String eventId) {
    service.processWebhook(rawBody, signature, eventId);
    return Map.of("status", "ok");
  }
}
