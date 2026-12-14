package in.nammacrew.security;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/** Fail closed for explicitly selected production profiles; never prints secret values. */
@Component
@Profile("prod | production")
public class ProductionConfigurationGuard {
  public ProductionConfigurationGuard(Environment env) {
    if (env.acceptsProfiles(Profiles.of("dev", "test")))
      throw new IllegalStateException("Do not combine production and development/test profiles.");
    String db = required(env, "spring.datasource.url");
    if (!db.startsWith("jdbc:postgresql://") || !db.matches(".*[?&]sslmode=verify-full(?:&.*)?$"))
      throw new IllegalStateException(
          "Production PostgreSQL requires sslmode=verify-full and a trusted server certificate.");
    requireRemoteDatabase(db);
    required(env, "spring.datasource.username");
    String password = required(env, "spring.datasource.password");
    if (password.length() < 24
        || password.chars().distinct().count() < 10
        || password.equalsIgnoreCase("password")
        || password.equalsIgnoreCase("test"))
      throw new IllegalStateException(
          "Production database passwords must be at least 24 characters and sufficiently varied.");
    requireStrongJwtSecret(required(env, "jwt.secret"));
    requireRemoteMediaStorage(env);
    if (!required(env, "auth.google.client-id").endsWith(".apps.googleusercontent.com"))
      throw new IllegalStateException("An approved Google client ID is required.");
    requireSecureBrowserOrigins(env.getProperty("cors.allowed-origins", ""));
    if (Boolean.parseBoolean(env.getProperty("springdoc.api-docs.enabled", "false")))
      throw new IllegalStateException(
          "Public API documentation must remain disabled in production.");
  }

  private static void requireRemoteMediaStorage(Environment env) {
    String mode = env.getProperty("nammacrew.media.storage", "local").trim();
    if (!"s3".equalsIgnoreCase(mode)) {
      throw new IllegalStateException(
          "Production requires authenticated remote media storage; local container storage is not durable.");
    }
    String baseUrl = required(env, "nammacrew.media.s3-base-url");
    try {
      URI uri = URI.create(baseUrl);
      if (!"https".equalsIgnoreCase(uri.getScheme())
          || uri.getHost() == null
          || uri.getRawUserInfo() != null
          || uri.getRawQuery() != null
          || uri.getRawFragment() != null) {
        throw new IllegalStateException(
            "Production media storage must use an HTTPS object endpoint without embedded credentials.");
      }
    } catch (IllegalArgumentException ex) {
      throw new IllegalStateException("Production media storage endpoint is invalid.");
    }
    if (required(env, "nammacrew.media.s3-token").length() < 32) {
      throw new IllegalStateException(
          "Production media storage requires a securely generated access token.");
    }
  }

  private static void requireRemoteDatabase(String jdbcUrl) {
    try {
      String host = URI.create(jdbcUrl.substring("jdbc:".length())).getHost();
      if (host != null && host.startsWith("[") && host.endsWith("]")) {
        host = host.substring(1, host.length() - 1);
      }
      if (host == null
          || host.equalsIgnoreCase("localhost")
          || host.equals("127.0.0.1")
          || host.equals("0.0.0.0")
          || host.equals("::1")) {
        throw new IllegalStateException("Production PostgreSQL must use a remote database host.");
      }
    } catch (IllegalArgumentException ex) {
      throw new IllegalStateException("Production PostgreSQL URL is invalid.");
    }
  }

  private static void requireSecureBrowserOrigins(String configuredOrigins) {
    boolean hasInsecureOrigin =
        Arrays.stream(configuredOrigins.split(","))
            .map(String::trim)
            .filter(origin -> !origin.isEmpty())
            .anyMatch(
                origin -> {
                  try {
                    URI uri = URI.create(origin);
                    return !"https".equalsIgnoreCase(uri.getScheme())
                        || uri.getHost() == null
                        || uri.getRawUserInfo() != null
                        || uri.getRawQuery() != null
                        || uri.getRawFragment() != null
                        || (uri.getRawPath() != null && !uri.getRawPath().isEmpty());
                  } catch (IllegalArgumentException ex) {
                    return true;
                  }
                });
    if (configuredOrigins.contains("*") || hasInsecureOrigin) {
      throw new IllegalStateException(
          "Production browser origins must be explicit HTTPS origins without paths.");
    }
  }

  private static void requireStrongJwtSecret(String encodedSecret) {
    final byte[] secret;
    try {
      secret = Base64.getDecoder().decode(encodedSecret);
    } catch (IllegalArgumentException ex) {
      throw new IllegalStateException(
          "Production JWT secret must be Base64-encoded key material of at least 256 bits.");
    }
    long distinctBytes = new String(secret, StandardCharsets.ISO_8859_1).chars().distinct().count();
    if (secret.length < 32 || distinctBytes < 16) {
      throw new IllegalStateException(
          "Production JWT secret must contain at least 256 bits of non-repeating key material.");
    }
  }

  private static String required(Environment env, String name) {
    String value = env.getProperty(name);
    if (value == null || value.isBlank() || value.contains("${"))
      throw new IllegalStateException("Missing required production configuration: " + name);
    return value;
  }
}
