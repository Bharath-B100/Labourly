package in.nammacrew.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import in.nammacrew.user.User;
import in.nammacrew.user.UserRepository;
import io.jsonwebtoken.Claims;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

class GoogleLinkSessionRevocationTest {
  @Test
  void googleLoginRevokesLegacySessionsWhenRetiringPasswordHash() {
    GoogleTokenVerifier verifier = mock(GoogleTokenVerifier.class);
    JwtTokenProvider jwt = mock(JwtTokenProvider.class);
    JdbcTemplate sql = mock(JdbcTemplate.class);
    UserRepository users = mock(UserRepository.class);
    AuthService auth = mock(AuthService.class);
    PlatformTransactionManager tx = mock(PlatformTransactionManager.class);
    when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());

    UUID challengeId = UUID.randomUUID();
    Claims claims = mock(Claims.class);
    when(claims.getId()).thenReturn(challengeId.toString());
    when(claims.getExpiration()).thenReturn(Date.from(Instant.now().plusSeconds(300)));
    when(claims.get("nonce", String.class)).thenReturn("nonce-1");
    when(jwt.verifyGoogleChallenge("chal")).thenReturn(claims);
    when(verifier.verify("idtok", "nonce-1"))
        .thenReturn(new GoogleTokenVerifier.Identity("g-sub-1", "Worker", "worker@gmail.com"));

    User legacy = new User(null);
    UUID userId = UUID.randomUUID();
    ReflectionTestUtils.setField(legacy, "id", userId);
    legacy.setEmail("worker@gmail.com");
    legacy.setPasswordHash("legacy-bcrypt-hash");

    when(sql.update(startsWith("INSERT INTO google_login_redemptions"), any(), any(), any()))
        .thenReturn(1);
    when(sql.queryForList(contains("FROM external_identities"), eq(UUID.class), eq("g-sub-1")))
        .thenReturn(List.of());
    when(users.findByEmailIgnoreCase("worker@gmail.com")).thenReturn(Optional.of(legacy));
    when(sql.queryForList(contains("FROM external_identities"), eq(String.class), eq(userId)))
        .thenReturn(List.of());
    when(users.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
    when(auth.createProviderSession(legacy)).thenReturn(new AuthTokens("acc", "ref"));

    new GoogleAuthService(verifier, jwt, sql, users, auth, tx).login("idtok", "chal");

    assertNull(legacy.getPasswordHash());
    assertEquals("GOOGLE", legacy.getAuthProvider());
    verify(sql).update(contains("UPDATE auth_sessions SET revoked = true"), eq(userId));
    verify(sql).update(contains("UPDATE refresh_tokens SET revoked = true"), eq(userId));
  }
}
