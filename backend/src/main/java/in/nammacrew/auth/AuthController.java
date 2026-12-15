package in.nammacrew.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
  private final AuthService auth;

  public AuthController(AuthService auth) {
    this.auth = auth;
  }

  public record RefreshRequest(@NotBlank @Size(max = 200) String refreshToken) {}

  @PostMapping({"/check-phone", "/register/email", "/login/email"})
  public ResponseEntity<Map<String, String>> legacySignInUnavailable() {
    return ResponseEntity.status(HttpStatus.GONE)
        .body(
            Map.of(
                "message",
                "Use Google sign-in. Phone and email/password sign-in are unavailable."));
  }

  @PostMapping("/refresh")
  public AuthTokens refresh(@Valid @RequestBody RefreshRequest request) {
    return auth.refreshToken(request.refreshToken());
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(@Valid @RequestBody RefreshRequest request) {
    auth.logout(request.refreshToken());
    return ResponseEntity.noContent().build();
  }
}
