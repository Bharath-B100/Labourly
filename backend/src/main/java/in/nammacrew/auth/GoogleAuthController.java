package in.nammacrew.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class GoogleAuthController {
  private final GoogleAuthService google;
  private final AuthRateLimiter rateLimiter;

  public GoogleAuthController(GoogleAuthService google) {
    this(google, new AuthRateLimiter());
  }

  @Autowired
  public GoogleAuthController(GoogleAuthService google, AuthRateLimiter rateLimiter) {
    this.google = google;
    this.rateLimiter = rateLimiter;
  }

  public record LoginRequest(
      @NotBlank @Size(max = 16384) String idToken,
      @NotBlank @Size(max = 2048) String challenge,
      @Size(max = 32) String phone,
      Boolean registerMode) {
    public LoginRequest(String idToken, String challenge) {
      this(idToken, challenge, null, null);
    }
  }

  @PostMapping("/auth/google/challenge")
  public JwtTokenProvider.GoogleChallenge challenge(HttpServletRequest httpRequest) {
    String ip = clientIp(httpRequest);
    rateLimiter.checkAndConsume(
        "google:challenge:ip:" + ip,
        120,
        300,
        "Too many sign-in attempts from this network. Please wait a few minutes.");
    return google.challenge();
  }

  @PostMapping("/auth/google")
  public AuthTokens login(
      @Valid @RequestBody LoginRequest request, HttpServletRequest httpRequest) {
    String ip = clientIp(httpRequest);
    rateLimiter.checkAndConsume(
        "google:login:ip:" + ip,
        60,
        300,
        "Too many Google sign-in attempts. Please wait a few minutes.");
    return google.login(
        request.idToken(),
        request.challenge(),
        request.phone(),
        Boolean.TRUE.equals(request.registerMode()));
  }

  @PostMapping("/users/me/google")
  @PreAuthorize("isAuthenticated()")
  @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
  public void link(
      Authentication auth,
      @RequestHeader("Authorization") String authorization,
      @Valid @RequestBody LoginRequest request) {
    if (authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
      throw new AuthFailure(401, "Missing bearer credential.");
    }
    google.link(
        UUID.fromString(auth.getName()),
        request.idToken(),
        request.challenge(),
        authorization.substring(7));
  }

  private static String clientIp(HttpServletRequest req) {
    String addr = req == null ? null : req.getRemoteAddr();
    return addr == null || addr.isBlank() ? "unknown" : addr;
  }
}
