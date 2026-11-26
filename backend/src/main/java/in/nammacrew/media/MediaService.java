package in.nammacrew.media;

import in.nammacrew.auth.AuthFailure;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MediaService {

  private static final long MAX_BYTES = 5L * 1024 * 1024;
  private static final Set<String> ALLOWED_TYPES =
      Set.of(
          "image/jpeg",
          "image/jpg",
          "image/png",
          "image/webp",
          "audio/mp4",
          "audio/m4a",
          "audio/x-m4a",
          "audio/mpeg",
          "audio/webm",
          "audio/ogg",
          "audio/wav");
  private static final Set<String> ALLOWED_ENTITIES =
      Set.of(
          "REQUIREMENT",
          "WORKER_PORTFOLIO",
          "PROFILE_AVATAR",
          "VOICE_NOTE",
          "KYC_DOCUMENT",
          "DISPUTE_EVIDENCE");

  private final JdbcTemplate sql;
  private final MediaStorage storage;

  public record MediaAssetView(
      UUID id,
      UUID ownerId,
      String entityType,
      UUID entityId,
      String contentType,
      long fileSize,
      String url,
      Instant createdAt) {}

  public record MediaBytes(byte[] bytes, String contentType) {}

  public MediaService(JdbcTemplate sql, MediaStorage storage) {
    this.sql = sql;
    this.storage = storage;
  }

  @Transactional
  public MediaAssetView uploadImage(
      UUID ownerId, MultipartFile file, String entityType, UUID entityId) {
    if (file == null || file.isEmpty()) {
      throw new IllegalArgumentException("Media file is required.");
    }
    if (file.getSize() > MAX_BYTES) {
      throw new IllegalArgumentException("File must be 5 MB or smaller.");
    }
    String ct = file.getContentType() == null ? "" : file.getContentType().toLowerCase().trim();
    if (!ALLOWED_TYPES.contains(ct)) {
      throw new IllegalArgumentException(
          "Only JPEG/PNG/WebP images or M4A/MP3/WebM/OGG/WAV voice clips are supported.");
    }
    String normalizedEntity =
        entityType == null || entityType.isBlank()
            ? "WORKER_PORTFOLIO"
            : entityType.trim().toUpperCase();
    if (!ALLOWED_ENTITIES.contains(normalizedEntity)) {
      throw new IllegalArgumentException("Invalid media entity type.");
    }

    String ext =
        ct.contains("png")
            ? ".png"
            : ct.contains("webp")
                ? ".webp"
                : ct.contains("m4a") || ct.contains("mp4")
                    ? ".m4a"
                    : ct.contains("mpeg")
                        ? ".mp3"
                        : ct.contains("webm")
                            ? ".webm"
                            : ct.contains("ogg") ? ".ogg" : ct.contains("wav") ? ".wav" : ".jpg";

    UUID id = UUID.randomUUID();
    byte[] rawBytes;
    try {
      rawBytes = file.getBytes();
    } catch (IOException e) {
      throw new IllegalStateException("Could not read uploaded file.", e);
    }

    String storagePath = storage.save(id + ext, rawBytes, ct);

    sql.update(
        "INSERT INTO media_assets(id, owner_id, entity_type, entity_id, content_type, file_size, storage_path) "
            + "VALUES (?, ?, ?, ?, ?, ?, ?)",
        id,
        ownerId,
        normalizedEntity,
        entityId,
        ct,
        file.getSize(),
        storagePath);

    return new MediaAssetView(
        id,
        ownerId,
        normalizedEntity,
        entityId,
        ct,
        file.getSize(),
        "/api/v1/media/" + id,
        Instant.now());
  }

  public MediaBytes loadImage(UUID id) {
    List<MediaBytes> rows =
        sql.query(
            "SELECT storage_path, content_type FROM media_assets WHERE id = ?",
            (rs, n) ->
                new MediaBytes(
                    storage.load(rs.getString("storage_path")), rs.getString("content_type")),
            id);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Media asset not found.");
    }
    return rows.get(0);
  }

  public List<MediaAssetView> listForEntity(String entityType, UUID entityId) {
    return sql.query(
        "SELECT id, owner_id, entity_type, entity_id, content_type, file_size, created_at "
            + "FROM media_assets WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT 20",
        (rs, n) -> {
          UUID id = UUID.fromString(rs.getString("id"));
          return new MediaAssetView(
              id,
              UUID.fromString(rs.getString("owner_id")),
              rs.getString("entity_type"),
              rs.getString("entity_id") == null ? null : UUID.fromString(rs.getString("entity_id")),
              rs.getString("content_type"),
              rs.getLong("file_size"),
              "/api/v1/media/" + id,
              rs.getTimestamp("created_at").toInstant());
        },
        entityType.trim().toUpperCase(),
        entityId);
  }
}
