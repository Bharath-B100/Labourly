package in.nammacrew.media;

import in.nammacrew.auth.AuthFailure;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Pluggable media storage backend supporting local disk storage (default) and S3 / Cloudflare R2
 * presigned/object endpoints when MEDIA_STORAGE=s3 is configured.
 */
@Component
public class MediaStorage {

  private final String mode;
  private final Path localRoot;
  private final String s3BaseUrl;
  private final String s3BearerToken;
  private final HttpClient http;

  public MediaStorage(
      @Value("${nammacrew.media.storage:local}") String mode,
      @Value("${nammacrew.media.upload-dir:uploads}") String uploadDir,
      @Value("${nammacrew.media.s3-base-url:}") String s3BaseUrl,
      @Value("${nammacrew.media.s3-token:}") String s3BearerToken) {
    this.mode = mode == null ? "local" : mode.trim().toLowerCase();
    this.localRoot = Path.of(uploadDir).toAbsolutePath().normalize();
    this.s3BaseUrl = s3BaseUrl == null ? "" : s3BaseUrl.trim().replaceAll("/+$", "");
    this.s3BearerToken = s3BearerToken == null ? "" : s3BearerToken.trim();
    this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
  }

  public String save(String objectKey, byte[] bytes, String contentType) {
    if ("s3".equals(mode) && !s3BaseUrl.isEmpty()) {
      String url = s3BaseUrl + "/" + objectKey;
      try {
        HttpRequest.Builder req =
            HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", contentType)
                .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes));
        if (!s3BearerToken.isEmpty()) {
          req.header("Authorization", "Bearer " + s3BearerToken);
        }
        HttpResponse<Void> res = http.send(req.build(), HttpResponse.BodyHandlers.discarding());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
          throw new IllegalStateException(
              "Object storage upload returned HTTP " + res.statusCode());
        }
        return "s3:" + objectKey;
      } catch (Exception e) {
        throw new IllegalStateException("Could not upload media to S3/R2 storage.", e);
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
      throw new IllegalStateException("Could not save uploaded file.", e);
    }
  }

  public byte[] load(String storagePath) {
    if (storagePath != null && storagePath.startsWith("s3:") && !s3BaseUrl.isEmpty()) {
      String objectKey = storagePath.substring(3);
      String url = s3BaseUrl + "/" + objectKey;
      try {
        HttpRequest.Builder req =
            HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).GET();
        if (!s3BearerToken.isEmpty()) {
          req.header("Authorization", "Bearer " + s3BearerToken);
        }
        HttpResponse<byte[]> res = http.send(req.build(), HttpResponse.BodyHandlers.ofByteArray());
        if (res.statusCode() == 404) {
          throw new AuthFailure(404, "Media file not found.");
        }
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
          throw new IllegalStateException("Object storage fetch returned HTTP " + res.statusCode());
        }
        return res.body();
      } catch (AuthFailure e) {
        throw e;
      } catch (Exception e) {
        throw new IllegalStateException("Could not load media from S3/R2 storage.", e);
      }
    }

    Path path = Path.of(storagePath).normalize();
    try {
      if (!Files.exists(path)) {
        throw new AuthFailure(404, "Media file not found.");
      }
      return Files.readAllBytes(path);
    } catch (IOException e) {
      throw new IllegalStateException("Could not read media file.", e);
    }
  }
}
