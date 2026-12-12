package in.nammacrew.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
  private static final long PHONE_CHECK_WINDOW_SEC = 300;
  private static final long LOGIN_FAIL_WINDOW_SEC = 900;
  private static final long REGISTER_WINDOW_SEC = 900;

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

  public record PhoneCheckRequest(@NotBlank @Size(max = 32) String phone) {}

  public record EmailRegisterRequest(
      @NotBlank @Size(max = 32) String phone,
      @NotBlank @Size(max = 255) String email,
      @NotBlank @Size(min = 8, max = 128) String password,
      @Size(max = 120) String fullName) {}

  public record EmailLoginRequest(
      @NotBlank @Size(max = 255) String email, @NotBlank @Size(max = 128) String password) {}

  @PostMapping("/check-phone")
  public AuthService.PhoneCheckResult checkPhone(
      @Valid @RequestBody PhoneCheckRequest request, HttpServletRequest httpRequest) {
    String ip = clientIp(httpRequest);
    rateLimiter.checkAndConsume(
        "phone:ip:" + ip,
        120,
        PHONE_CHECK_WINDOW_SEC,
        "Too many phone checks from this network. Please wait a few minutes.");
    String normalized = auth.normalizePhoneStrict(request.phone());
    rateLimiter.checkAndConsume(
        "phone:ip-num:" + ip + ":" + normalized,
        8,
        PHONE_CHECK_WINDOW_SEC,
        "Too many checks for this phone number. Please wait a few minutes.");
    rateLimiter.checkAndConsume(
        "phone:global:" + normalized,
        25,
        900,
        "Too many checks for this phone number. Please try again later.");
    return auth.checkPhone(normalized);
  }

  @PostMapping("/register/email")
  public AuthTokens registerWithEmail(
      @Valid @RequestBody EmailRegisterRequest request, HttpServletRequest httpRequest) {
    String ip = clientIp(httpRequest);
    String emailKey = request.email().strip().toLowerCase(Locale.ROOT);
    rateLimiter.checkAndConsume(
        "reg:ip:" + ip, 40, 300, "Too many registration attempts. Please wait a few minutes.");
    rateLimiter.checkAndConsume(
        "reg:email:" + emailKey,
        8,
        REGISTER_WINDOW_SEC,
        "Too many registration attempts for this email. Please try again later.");
    return auth.registerWithEmail(
        request.phone(), request.email(), request.password(), request.fullName());
  }

  @PostMapping("/login/email")
  public AuthTokens loginWithEmail(
      @Valid @RequestBody EmailLoginRequest request, HttpServletRequest httpRequest) {
    String ip = clientIp(httpRequest);
    rateLimiter.checkAndConsume(
        "login:ip:" + ip,
        60,
        300,
        "Too many login attempts from this network. Please wait a few minutes.");
    String failKey = "login:fail:" + request.email().strip().toLowerCase(Locale.ROOT);
    rateLimiter.ensureNotBlocked(
        failKey,
        6,
        LOGIN_FAIL_WINDOW_SEC,
        "Too many failed login attempts. Please wait 15 minutes before trying again.");
    try {
      AuthTokens tokens = auth.loginWithEmail(request.email(), request.password());
      rateLimiter.clear(failKey);
      return tokens;
    } catch (AuthFailure ex) {
      if (ex.status() == 401) {
        rateLimiter.recordFailure(failKey, LOGIN_FAIL_WINDOW_SEC);
      }
      throw ex;
    }
  }

  private static String clientIp(HttpServletRequest req) {
    String addr = req == null ? null : req.getRemoteAddr();
    return addr == null || addr.isBlank() ? "unknown" : addr;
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
