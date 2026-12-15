package in.nammacrew.shared;

import in.nammacrew.auth.AuthFailure;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;

/**
 * Shared hardened defaults for outbound HTTP integrations: never follow redirects (prevents secret
 * header forwarding / redirect SSRF), bound response sizes in memory, validate HTTPS webhook URLs,
 * and restrict interpolated path identifiers.
 */
public final class ExternalHttp {

  private ExternalHttp() {}

  public static HttpClient client(Duration connectTimeout) {
    return HttpClient.newBuilder()
        .connectTimeout(connectTimeout)
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
  }

  public static String readBoundedString(HttpResponse<InputStream> response, int maxBytes)
      throws IOException {
    try (InputStream body = response.body()) {
      byte[] bytes = body.readNBytes(maxBytes + 1);
      if (bytes.length > maxBytes) {
        throw new IllegalStateException("External provider response exceeded size limit.");
      }
      return new String(bytes, StandardCharsets.UTF_8);
    }
  }

  public static URI validateHttpsWebhookUri(String rawUrl, String label) {
    if (rawUrl == null || rawUrl.isBlank()) {
      throw new AuthFailure(503, label + " URL is missing.");
    }
    final URI uri;
    try {
      uri = URI.create(rawUrl.trim());
    } catch (IllegalArgumentException ex) {
      throw new AuthFailure(503, label + " URL is invalid.");
    }
    String host = uri.getHost();
    if (!"https".equalsIgnoreCase(uri.getScheme())
        || host == null
        || host.isBlank()
        || uri.getRawUserInfo() != null
        || uri.getRawQuery() != null
        || uri.getRawFragment() != null) {
      throw new AuthFailure(503, label + " must use a secure HTTPS endpoint.");
    }
    if (isForbiddenWebhookHost(host)) {
      throw new AuthFailure(503, label + " host is not permitted.");
    }
    return uri;
  }

  public static String requireSafePathSegment(String value, String regex, String label) {
    String trimmed = value == null ? "" : value.trim();
    if (!trimmed.matches(regex)) {
      throw new IllegalArgumentException("Invalid " + label + ".");
    }
    return trimmed;
  }

  private static boolean isForbiddenWebhookHost(String rawHost) {
    String host = rawHost.toLowerCase(Locale.ROOT);
    if (host.startsWith("[") && host.endsWith("]")) {
      host = host.substring(1, host.length() - 1);
    }
    if (host.equals("localhost")
        || host.endsWith(".localhost")
        || host.endsWith(".local")
        || host.endsWith(".internal")
        || host.equals("::1")
        || host.equals("::")
        || host.startsWith("0:")
        || host.startsWith("fe80:")
        || host.startsWith("fc")
        || host.startsWith("fd")
        || host.startsWith("::ffff:")) {
      return isDisallowedIpv6OrLocal(host);
    }
    String[] parts = host.split("\\.");
    if (parts.length == 4) {
      try {
        int a = Integer.parseInt(parts[0]);
        int b = Integer.parseInt(parts[1]);
        int c = Integer.parseInt(parts[2]);
        int d = Integer.parseInt(parts[3]);
        if (a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255) {
          return true;
        }
        return a == 0
            || a == 10
            || a == 127
            || (a == 100 && b >= 64 && b <= 127)
            || (a == 169 && b == 254)
            || (a == 172 && b >= 16 && b <= 31)
            || (a == 192 && b == 168);
      } catch (NumberFormatException ignored) {
        return false;
      }
    }
    return false;
  }

  private static boolean isDisallowedIpv6OrLocal(String host) {
    if (host.equals("localhost")
        || host.endsWith(".localhost")
        || host.endsWith(".local")
        || host.endsWith(".internal")
        || host.equals("::1")
        || host.equals("::")
        || host.startsWith("0:")
        || host.startsWith("fe80:")) {
      return true;
    }
    if (host.startsWith("::ffff:")) {
      return isForbiddenWebhookHost(host.substring("::ffff:".length()));
    }
    // RFC 4193 unique-local IPv6 range fc00::/7 only when literal IPv6 contains ':'
    return host.contains(":") && (host.startsWith("fc") || host.startsWith("fd"));
  }
}
