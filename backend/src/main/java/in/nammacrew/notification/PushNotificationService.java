package in.nammacrew.notification;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.shared.ExternalHttp;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PushNotificationService {

  private static final Logger log = LoggerFactory.getLogger(PushNotificationService.class);
  private static final Set<String> ALLOWED_PLATFORMS = Set.of("ANDROID", "IOS", "WEB");
  private static final URI EXPO_PUSH_URI = URI.create("https://exp.host/--/api/v2/push/send");

  private final JdbcTemplate sql;
  private final ObjectMapper mapper;
  private final boolean expoPushEnabled;
  private final HttpClient http;

  public PushNotificationService(
      JdbcTemplate sql,
      ObjectMapper mapper,
      @Value("${push.expo.enabled:false}") boolean expoPushEnabled) {
    this.sql = sql;
    this.mapper = mapper;
    this.expoPushEnabled = expoPushEnabled;
    this.http = ExternalHttp.client(Duration.ofSeconds(5));
  }

  @Transactional
  public void registerToken(UUID userId, String token, String platform) {
    if (token == null || token.trim().length() < 10 || token.trim().length() > 255) {
      throw new IllegalArgumentException("Valid push token is required.");
    }
    String normalizedPlatform = platform == null ? "ANDROID" : platform.trim().toUpperCase();
    if (!ALLOWED_PLATFORMS.contains(normalizedPlatform)) {
      throw new IllegalArgumentException("Platform must be ANDROID, IOS, or WEB.");
    }
    sql.update(
        "INSERT INTO user_push_tokens(user_id, token, platform) VALUES (?, ?, ?) "
            + "ON CONFLICT (user_id, token) DO UPDATE SET platform = EXCLUDED.platform, updated_at = now()",
        userId,
        token.trim(),
        normalizedPlatform);
  }

  @Transactional
  public void unregisterToken(UUID userId, String token) {
    if (token == null || token.isBlank()) return;
    sql.update(
        "DELETE FROM user_push_tokens WHERE user_id = ? AND token = ?", userId, token.trim());
  }

  public void dispatchAsync(UUID userId, String title, String body, String type, UUID referenceId) {
    if (!expoPushEnabled) {
      return;
    }
    List<String> tokens =
        sql.queryForList(
            "SELECT token FROM user_push_tokens WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5",
            String.class,
            userId);
    if (tokens.isEmpty()) {
      return;
    }

    CompletableFuture.runAsync(
        () -> {
          for (String token : tokens) {
            if (!token.startsWith("ExponentPushToken[") && !token.startsWith("ExpoPushToken[")) {
              continue;
            }
            try {
              String payload =
                  mapper.writeValueAsString(
                      Map.of(
                          "to", token,
                          "sound", "default",
                          "title", title,
                          "body", body,
                          "data",
                              Map.of(
                                  "type", type != null ? type : "GENERAL",
                                  "referenceId",
                                      referenceId != null ? referenceId.toString() : "")));
              HttpRequest req =
                  HttpRequest.newBuilder(EXPO_PUSH_URI)
                      .timeout(Duration.ofSeconds(6))
                      .header("Content-Type", "application/json")
                      .header("Accept", "application/json")
                      .POST(HttpRequest.BodyPublishers.ofString(payload))
                      .build();
              HttpResponse<Void> res = http.send(req, HttpResponse.BodyHandlers.discarding());
              if (res.statusCode() >= 400) {
                log.warn("Expo push returned HTTP {} for user {}", res.statusCode(), userId);
              }
            } catch (Exception e) {
              // Transport errors can include request details; never log provider payloads or
              // tokens.
              log.debug(
                  "Best-effort push failed for user {} ({})", userId, e.getClass().getSimpleName());
            }
          }
        });
  }
}
