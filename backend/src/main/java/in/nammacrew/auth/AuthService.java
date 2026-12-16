package in.nammacrew.auth;

import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
  private final RefreshTokenRepository tokenRepository;
  private final AuthSessionRepository sessions;
  private final UserRepository users;
  private final JwtTokenProvider jwt;
  private final JdbcTemplate sql;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  public AuthService(
      OtpChallengeRepository ignoredOtpRepository,
      RefreshTokenRepository tokenRepository,
      AuthSessionRepository sessions,
      UserRepository users,
      JwtTokenProvider jwt,
      OtpProvider ignoredOtpProvider,
      PasswordEncoder ignoredEncoder,
      JdbcTemplate sql,
      Clock clock) {
    this.tokenRepository = tokenRepository;
    this.sessions = sessions;
    this.users = users;
    this.jwt = jwt;
    this.sql = sql;
    this.clock = clock;
  }

  public record PhoneCheckResult(boolean exists, String phone, String message) {}

  String normalizePhoneStrict(String raw) {
    String compact = raw == null ? "" : raw.replaceAll("[\\s()-]", "");
    String phone = compact.matches("[6-9][0-9]{9}") ? "+91" + compact : compact;
    if (!phone.matches("\\+[1-9][0-9]{7,14}"))
      throw new AuthFailure(400, "Enter a valid phone number, including country code.");
    return phone;
  }

  @Transactional(readOnly = true)
  public PhoneCheckResult checkPhone(String rawPhone) {
    throw legacySignInDisabled();
  }

  @Transactional
  public AuthTokens registerWithEmail(
      String rawPhone, String rawEmail, String password, String fullName) {
    throw legacySignInDisabled();
  }

  @Transactional
  public AuthTokens loginWithEmail(String rawEmail, String password) {
    throw legacySignInDisabled();
  }

  private AuthFailure legacySignInDisabled() {
    return new AuthFailure(
        410, "Use Google sign-in. Phone and email/password sign-in are unavailable.");
  }

  private java.time.Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  @Transactional
  public void requestOtp(String phone) {
    throw legacySignInDisabled();
  }

  @Transactional(noRollbackFor = AuthFailure.class)
  public AuthTokens verifyOtp(String phone, String code) {
    throw legacySignInDisabled();
  }

  @Transactional(noRollbackFor = AuthFailure.class)
  public AuthTokens refreshToken(String raw) {
    var token = token(raw);
    var session =
        sessions
            .lockById(token.getSession().getId())
            .orElseThrow(() -> new AuthFailure(401, "Session unavailable."));
    // Refresh the token state after acquiring the family lock (another transaction may have rotated
    // it).
    boolean revoked =
        Boolean.TRUE.equals(
            sql.queryForObject(
                "SELECT revoked FROM refresh_tokens WHERE id=?", Boolean.class, token.getId()));
    if (revoked) {
      session.revoke();
      throw new AuthFailure(401, "Refresh token reuse detected. Sign in again.");
    }
    if (session.isRevoked()
        || !session.getExpiresAt().isAfter(now())
        || !token.getExpiresAt().isAfter(now())
        || isDisabled(session.getUser()))
      throw new AuthFailure(401, "Session expired or revoked. Sign in again.");
    token.setRevoked(true);
    return tokens(session);
  }

  @Transactional
  public void logout(String raw) {
    if (raw == null || raw.length() > 200) return;
    tokenRepository
        .findByTokenHash(hashToken(raw))
        .ifPresent(t -> sessions.lockById(t.getSession().getId()).ifPresent(AuthSession::revoke));
  }

  // Called only after a trusted provider identity has been verified and resolved.
  @Transactional
  AuthTokens createProviderSession(User user) {
    if (isDisabled(user)) throw new AuthFailure(403, "This account is unavailable.");
    return tokens(sessions.save(new AuthSession(user, now(), now().plus(30, ChronoUnit.DAYS))));
  }

  void requireRecentSession(UUID userId, String accessToken) {
    requireRecentSession(userId, accessToken, "Sign in again before linking Google.");
  }

  private void requireRecentSession(UUID userId, String accessToken, String message) {
    var c = jwt.validateAndParseToken(accessToken);
    if (c == null
        || !userId.toString().equals(c.getSubject())
        || !Boolean.TRUE.equals(
            sql.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM auth_sessions WHERE id=? AND user_id=? AND NOT revoked AND expires_at>now() AND created_at>now()-interval '5 minutes')",
                Boolean.class,
                UUID.fromString(c.get("sid", String.class)),
                userId))) throw new AuthFailure(401, message);
  }

  // Called inside the linking transaction, after provider I/O. Shares logout's
  // session lock so revocation and identity attachment have a defined order.
  void lockRecentSession(UUID userId, String accessToken) {
    lockRecentSession(userId, accessToken, "Sign in again before linking Google.");
  }

  // Shares logout's session lock so session revocation and sensitive account
  // actions (such as Google linking or self-service account deletion) are serialized.
  public void lockRecentSession(UUID userId, String accessToken, String message) {
    var claims = jwt.validateAndParseToken(accessToken);
    if (claims == null) throw new AuthFailure(401, message);
    sessions
        .lockById(UUID.fromString(claims.get("sid", String.class)))
        .orElseThrow(() -> new AuthFailure(401, message));
    requireRecentSession(userId, accessToken, message);
    var statuses =
        sql.queryForList("SELECT status FROM users WHERE id=? FOR UPDATE", String.class, userId);
    if (statuses.isEmpty()
        || "SUSPENDED".equals(statuses.getFirst())
        || "DEACTIVATED".equals(statuses.getFirst()))
      throw new AuthFailure(403, "This account is unavailable.");
  }

  private RefreshToken token(String raw) {
    if (raw == null || !raw.matches("[A-Za-z0-9_-]{43}"))
      throw new AuthFailure(401, "Invalid session credential.");
    return tokenRepository
        .findByTokenHash(hashToken(raw))
        .orElseThrow(() -> new AuthFailure(401, "Invalid session credential."));
  }

  private AuthTokens tokens(AuthSession session) {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    tokenRepository.save(new RefreshToken(session, hashToken(raw), now()));
    return new AuthTokens(jwt.generateAccessToken(session.getUser(), session.getId()), raw);
  }

  @Transactional(readOnly = true)
  public Authentication authenticate(String token) {
    var claims = jwt.validateAndParseToken(token);
    if (claims == null) return null;
    var session = sessions.findById(UUID.fromString(claims.get("sid", String.class))).orElse(null);
    if (session == null || session.isRevoked() || !session.getExpiresAt().isAfter(now()))
      return null;
    var user = session.getUser();
    if (!user.getId().toString().equals(claims.getSubject()) || isDisabled(user)) return null;
    var authorities =
        user.getRoles().stream()
            .map(r -> new SimpleGrantedAuthority("ROLE_" + r.getCode()))
            .toList();
    return new UsernamePasswordAuthenticationToken(user.getId().toString(), null, authorities);
  }

  private boolean isDisabled(User user) {
    return "SUSPENDED".equals(user.getStatus()) || "DEACTIVATED".equals(user.getStatus());
  }

  static String hashToken(String token) {
    try {
      return Base64.getUrlEncoder()
          .withoutPadding()
          .encodeToString(
              MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException("SHA-256 unavailable", ex);
    }
  }
}
