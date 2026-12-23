package in.nammacrew.media;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.shared.ExternalHttp;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Pluggable media storage backend supporting local disk storage (default) and S3 / Cloudflare R2
 * presigned/object endpoints when MEDIA_STORAGE=s3 is configured.
 */
@Component
public class MediaStorage {

  private static final int MAX_OBJECT_BYTES = 5 * 1024 * 1024;
  private static final String OBJECT_KEY_PATTERN =
      "[0-9a-fA-F-]{36}\\.(?:jpg|png|webp|m4a|mp3|webm|ogg|wav)";

  private final String mode;
  private final Path localRoot;
  private final String s3BaseUrl;
  private final String s3BearerToken;
  private final HttpClient http;

  @Autowired
  public MediaStorage(
      @Value("${nammacrew.media.storage:local}") String mode,
      @Value("${nammacrew.media.upload-dir:uploads}") String uploadDir,
      @Value("${nammacrew.media.s3-base-url:}") String s3BaseUrl,
      @Value("${nammacrew.media.s3-token:}") String s3BearerToken) {
    this(mode, uploadDir, s3BaseUrl, s3BearerToken, ExternalHttp.client(Duration.ofSeconds(6)));
  }

  MediaStorage(
      String mode, String uploadDir, String s3BaseUrl, String s3BearerToken, HttpClient http) {
    this.mode = mode == null ? "local" : mode.trim().toLowerCase();
    this.localRoot = Path.of(uploadDir).toAbsolutePath().normalize();
    this.s3BaseUrl = s3BaseUrl == null ? "" : s3BaseUrl.trim().replaceAll("/+$", "");
    this.s3BearerToken = s3BearerToken == null ? "" : s3BearerToken.trim();
    if (!"local".equals(this.mode) && !"s3".equals(this.mode)) {
      throw new IllegalArgumentException("Media storage mode must be local or s3.");
    }
    if ("s3".equals(this.mode)) {
      validateObjectEndpoint(this.s3BaseUrl);
    }
    this.http = http;
  }

  public String save(String objectKey, byte[] bytes, String contentType) {
    validateObjectKey(objectKey);
    if (bytes == null || bytes.length > MAX_OBJECT_BYTES) {
      throw new IllegalArgumentException("Media files must be 5 MB or smaller.");
    }
    if ("s3".equals(mode)) {
      String url = s3BaseUrl + "/" + objectKey;
      boolean supabase = isSupabaseObjectEndpoint(s3BaseUrl);
      try {
        HttpRequest.Builder req =
            HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", contentType);
        if (supabase) {
          req.header("x-upsert", "true").POST(HttpRequest.BodyPublishers.ofByteArray(bytes));
        } else {
          req.PUT(HttpRequest.BodyPublishers.ofByteArray(bytes));
        }
        applyAuthHeaders(req, supabase);
        HttpResponse<Void> res = http.send(req.build(), HttpResponse.BodyHandlers.discarding());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
          throw new ResponseStatusException(
              HttpStatus.BAD_GATEWAY,
              "Media storage rejected the upload (HTTP "
                  + res.statusCode()
                  + "). Please try again later.");
        }
        return "s3:" + objectKey;
      } catch (ResponseStatusException e) {
        throw e;
      } catch (Exception e) {
        throw new ResponseStatusException(
            HttpStatus.BAD_GATEWAY,
            "Could not save photo to media storage. Please try again later.",
            e);
      }
    }

    Path target = localRoot.resolve(objectKey).normalize();
    if (!target.startsWith(localRoot)) {
      throw new AuthFailure(400, "Invalid upload path.");
    }
    try {
      Files.createDirectories(localRoot);
      Files.write(target, bytes);
      return target.toString();
    } catch (IOException e) {
      throw new ResponseStatusException(
          HttpStatus.INTERNAL_SERVER_ERROR, "Server could not save the uploaded file to disk.", e);
    }
  }

  public byte[] load(String storagePath) {
    if (storagePath != null && storagePath.startsWith("s3:")) {
      if (!"s3".equals(mode)) {
        throw new IllegalStateException("Remote media storage is not configured.");
      }
      String objectKey = storagePath.substring(3);
      validateObjectKey(objectKey);
      boolean supabase = isSupabaseObjectEndpoint(s3BaseUrl);
      String url = resolveDownloadUrl(s3BaseUrl, objectKey, supabase);
      try {
        HttpRequest.Builder req =
            HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).GET();
        applyAuthHeaders(req, supabase);
        HttpResponse<InputStream> res =
            http.send(req.build(), HttpResponse.BodyHandlers.ofInputStream());
        try (InputStream body = res.body()) {
          if (res.statusCode() == 404) {
            throw new AuthFailure(404, "Media file not found.");
          }
          if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException(
                "Object storage fetch returned HTTP " + res.statusCode());
          }
          return readBounded(body);
        }
      } catch (AuthFailure e) {
        throw e;
      } catch (Exception e) {
        throw new IllegalStateException("Could not load media from S3/R2 storage.", e);
      }
    }

    try {
      if (storagePath == null) {
        throw new AuthFailure(404, "Media file not found.");
      }
      Path path = Path.of(storagePath).toAbsolutePath().normalize();
      if (!path.startsWith(localRoot) || !Files.exists(path)) {
        throw new AuthFailure(404, "Media file not found.");
      }
      Path realRoot = localRoot.toRealPath();
      Path realPath = path.toRealPath();
      if (!realPath.startsWith(realRoot)) {
        throw new AuthFailure(404, "Media file not found.");
      }
      try (InputStream body = Files.newInputStream(path)) {
        return readBounded(body);
      }
    } catch (IOException e) {
      throw new IllegalStateException("Could not read media file.", e);
    }
  }

  public void delete(String storagePath) {
    if (storagePath == null || storagePath.isBlank()) {
      return;
    }
    if (storagePath.startsWith("s3:")) {
      if (!"s3".equals(mode)) {
        return;
      }
      String objectKey = storagePath.substring(3);
      validateObjectKey(objectKey);
      boolean supabase = isSupabaseObjectEndpoint(s3BaseUrl);
      String url = s3BaseUrl + "/" + objectKey;
      try {
        HttpRequest.Builder req =
            HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10)).DELETE();
        applyAuthHeaders(req, supabase);
        HttpResponse<Void> res = http.send(req.build(), HttpResponse.BodyHandlers.discarding());
        if (res.statusCode() != 404 && (res.statusCode() < 200 || res.statusCode() >= 300)) {
          throw new IllegalStateException(
              "Object storage delete returned HTTP " + res.statusCode());
        }
      } catch (IllegalStateException e) {
        throw e;
      } catch (Exception e) {
        throw new IllegalStateException("Could not delete media from S3/R2 storage.", e);
      }
      return;
    }

    try {
      Path path = Path.of(storagePath).toAbsolutePath().normalize();
      if (!path.startsWith(localRoot) || !Files.exists(path)) {
        return;
      }
      if (!path.toRealPath().startsWith(localRoot.toRealPath())) {
        return;
      }
      Files.deleteIfExists(path);
    } catch (IOException e) {
      throw new IllegalStateException("Could not delete local media file.", e);
    }
  }

  private static byte[] readBounded(InputStream body) throws IOException {
    byte[] bytes = body.readNBytes(MAX_OBJECT_BYTES + 1);
    if (bytes.length > MAX_OBJECT_BYTES) {
      throw new IllegalStateException("Stored media exceeds the 5 MB limit.");
    }
    return bytes;
  }

  private static void validateObjectEndpoint(String baseUrl) {
    if (baseUrl.isBlank()) {
      throw new IllegalStateException("Remote media storage endpoint is required in s3 mode.");
    }
    try {
      URI uri = URI.create(baseUrl);
      if (uri.getHost() == null
          || !("http".equalsIgnoreCase(uri.getScheme())
              || "https".equalsIgnoreCase(uri.getScheme()))
          || uri.getRawUserInfo() != null
          || uri.getRawQuery() != null
          || uri.getRawFragment() != null) {
        throw new IllegalStateException("Remote media storage endpoint is invalid.");
      }
    } catch (IllegalArgumentException ex) {
      throw new IllegalStateException("Remote media storage endpoint is invalid.");
    }
  }

  private void applyAuthHeaders(HttpRequest.Builder req, boolean supabase) {
    if (!s3BearerToken.isEmpty()) {
      if (supabase) {
        req.header("apikey", s3BearerToken);
        // Newer sb_secret_ keys are not JWTs; sending them as Bearer tokens fails on Supabase.
        if (!s3BearerToken.startsWith("sb_secret_")) {
          req.header("Authorization", "Bearer " + s3BearerToken);
        }
      } else {
        req.header("Authorization", "Bearer " + s3BearerToken);
      }
    }
  }

  private static boolean isSupabaseObjectEndpoint(String baseUrl) {
    URI uri = URI.create(baseUrl);
    String host = uri.getHost();
    String path = uri.getRawPath();
    return "https".equalsIgnoreCase(uri.getScheme())
        && host != null
        && host.toLowerCase().endsWith(".supabase.co")
        && path != null
        && path.matches("/storage/v1/object/[A-Za-z0-9._-]+");
  }

  private static String resolveDownloadUrl(String baseUrl, String objectKey, boolean supabase) {
    if (supabase) {
      return baseUrl.replaceFirst("/storage/v1/object/", "/storage/v1/object/authenticated/")
          + "/"
          + objectKey;
    }
    return baseUrl + "/" + objectKey;
  }

  private static void validateObjectKey(String objectKey) {
    if (objectKey == null || !objectKey.matches(OBJECT_KEY_PATTERN)) {
      throw new IllegalArgumentException("Invalid media object key.");
    }
  }
}
