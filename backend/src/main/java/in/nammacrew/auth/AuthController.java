package in.nammacrew.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
  private final AuthService auth;
  private final AuthRateLimiter rateLimiter;

  public AuthController(AuthService auth) {
    this(auth, new AuthRateLimiter());
  }

  @Autowired
  public AuthController(AuthService auth, AuthRateLimiter rateLimiter) {
    this.auth = auth;
    this.rateLimiter = rateLimiter;
  }

  public record RefreshRequest(@NotBlank @Size(max = 200) String refreshToken) {}

  @PostMapping({"/check-phone", "/register/email", "/login/email"})
  public ResponseEntity<Map<String, String>> legacySignInUnavailable(HttpServletRequest request) {
    rateLimiter.checkAndConsume(
        "auth:legacy:ip:" + clientIp(request),
        60,
        300,
        "Too many authentication requests. Please wait a few minutes.");
    return ResponseEntity.status(HttpStatus.GONE)
        .body(
            Map.of(
                "message",
                "Use Google sign-in. Phone and email/password sign-in are unavailable."));
  }

  @PostMapping("/refresh")
  public AuthTokens refresh(
      @Valid @RequestBody RefreshRequest request, HttpServletRequest httpRequest) {
    rateLimiter.checkAndConsume(
        "auth:refresh:ip:" + clientIp(httpRequest),
        120,
        300,
        "Too many session refresh requests. Please wait a few minutes.");
    return auth.refreshToken(request.refreshToken());
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(
      @Valid @RequestBody RefreshRequest request, HttpServletRequest httpRequest) {
    rateLimiter.checkAndConsume(
        "auth:logout:ip:" + clientIp(httpRequest),
        120,
        300,
        "Too many sign-out requests. Please wait a few minutes.");
    auth.logout(request.refreshToken());
    return ResponseEntity.noContent().build();
  }

  private static String clientIp(HttpServletRequest req) {
    String addr = req == null ? null : req.getRemoteAddr();
    return addr == null || addr.isBlank() ? "unknown" : addr;
  }
}
