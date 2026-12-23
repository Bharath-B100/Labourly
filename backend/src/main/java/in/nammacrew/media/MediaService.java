package in.nammacrew.media;

import in.nammacrew.auth.AuthFailure;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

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
          "DISPUTE_EVIDENCE",
          "CHAT_IMAGE");
  private static final Set<String> PRIVATE_ENTITIES =
      Set.of("REQUIREMENT", "KYC_DOCUMENT", "DISPUTE_EVIDENCE", "VOICE_NOTE", "CHAT_IMAGE");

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

  public record MediaBytes(byte[] bytes, String contentType, boolean isPrivate) {}

  public MediaService(JdbcTemplate sql, MediaStorage storage) {
    this.sql = sql;
    this.storage = storage;
  }

  @Transactional
  public MediaAssetView uploadImage(
      UUID ownerId, MultipartFile file, String entityType, UUID entityId) {
    if (file == null || file.isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Media file is required.");
    }
    if (file.getSize() > MAX_BYTES) {
      throw new ResponseStatusException(
          HttpStatus.PAYLOAD_TOO_LARGE, "File must be 5 MB or smaller.");
    }
    String ct = file.getContentType() == null ? "" : file.getContentType().toLowerCase().trim();
    int semi = ct.indexOf(';');
    if (semi >= 0) {
      ct = ct.substring(0, semi).trim();
    }
    if (!ALLOWED_TYPES.contains(ct)) {
      throw new ResponseStatusException(
          HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          "Only JPEG/PNG/WebP images or M4A/MP3/WebM/OGG/WAV voice clips are supported.");
    }
    String normalizedEntity =
        entityType == null || entityType.isBlank()
            ? "WORKER_PORTFOLIO"
            : entityType.trim().toUpperCase();
    if (!ALLOWED_ENTITIES.contains(normalizedEntity)) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid media entity type.");
    }
    validateEntityBinding(ownerId, normalizedEntity, entityId);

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
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Could not read the uploaded file. Please try again.", e);
    }
    if (rawBytes.length == 0 || rawBytes.length > MAX_BYTES) {
      throw new ResponseStatusException(
          HttpStatus.PAYLOAD_TOO_LARGE, "File must be between 1 byte and 5 MB.");
    }
    if (!hasValidMagicBytes(ct, rawBytes)) {
      throw new ResponseStatusException(
          HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          "Uploaded file contents do not match declared content type.");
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
        rawBytes.length,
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

  public MediaBytes loadImage(UUID id, UUID callerId, boolean isAdmin) {
    List<MediaAssetMeta> rows =
        sql.query(
            "SELECT owner_id, entity_type, entity_id, storage_path, content_type FROM media_assets WHERE id = ?",
            (rs, n) ->
                new MediaAssetMeta(
                    UUID.fromString(rs.getString("owner_id")),
                    rs.getString("entity_type"),
                    rs.getString("entity_id") == null
                        ? null
                        : UUID.fromString(rs.getString("entity_id")),
                    rs.getString("storage_path"),
                    rs.getString("content_type")),
            id);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Media asset not found.");
    }
    MediaAssetMeta meta = rows.get(0);
    boolean isPrivate = PRIVATE_ENTITIES.contains(meta.entityType());
    if (isPrivate) {
      authorizePrivateAsset(id, meta, callerId, isAdmin);
    }
    return new MediaBytes(storage.load(meta.storagePath()), meta.contentType(), isPrivate);
  }

  public List<MediaAssetView> listForEntity(
      String entityType, UUID entityId, UUID callerId, boolean isAdmin) {
    String normalizedEntity = entityType == null ? "" : entityType.trim().toUpperCase();
    if (!ALLOWED_ENTITIES.contains(normalizedEntity)) {
      throw new IllegalArgumentException("Invalid media entity type.");
    }
    if (PRIVATE_ENTITIES.contains(normalizedEntity)) {
      authorizePrivateEntityList(normalizedEntity, entityId, callerId, isAdmin);
    }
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
        normalizedEntity,
        entityId);
  }

  private record MediaAssetMeta(
      UUID ownerId, String entityType, UUID entityId, String storagePath, String contentType) {}

  private void authorizePrivateAsset(
      UUID assetId, MediaAssetMeta meta, UUID callerId, boolean isAdmin) {
    if (callerId == null) {
      throw new AuthFailure(401, "Authentication required to access this media asset.");
    }
    if (isAdmin || meta.ownerId().equals(callerId)) {
      return;
    }
    boolean allowed =
        switch (meta.entityType()) {
          case "REQUIREMENT" -> canAccessRequirement(meta.entityId(), callerId);
          case "VOICE_NOTE", "CHAT_IMAGE" -> canAccessChatMedia(assetId, meta.entityId(), callerId);
          case "DISPUTE_EVIDENCE" -> canAccessDisputeEvidence(assetId, meta.entityId(), callerId);
          default -> false;
        };
    if (!allowed) {
      throw new AuthFailure(403, "You are not authorized to access this media asset.");
    }
  }

  private void authorizePrivateEntityList(
      String entityType, UUID entityId, UUID callerId, boolean isAdmin) {
    if (callerId == null) {
      throw new AuthFailure(401, "Authentication required to list private media assets.");
    }
    if (isAdmin) {
      return;
    }
    boolean allowed =
        switch (entityType) {
          case "REQUIREMENT" -> canAccessRequirement(entityId, callerId);
          case "KYC_DOCUMENT" -> entityId.equals(callerId);
          case "VOICE_NOTE", "CHAT_IMAGE" -> isChatThreadParticipant(entityId, callerId);
          case "DISPUTE_EVIDENCE" -> canAccessDisputeEvidence(null, entityId, callerId);
          default -> false;
        };
    if (!allowed) {
      throw new AuthFailure(403, "You are not authorized to view these media assets.");
    }
  }

  /** Rejects attaching an asset to another user's profile or marketplace entity. */
  private void validateEntityBinding(UUID ownerId, String entityType, UUID entityId) {
    if (entityId == null) {
      return;
    }
    boolean allowed =
        switch (entityType) {
          case "PROFILE_AVATAR", "WORKER_PORTFOLIO", "KYC_DOCUMENT" -> ownerId.equals(entityId);
          case "REQUIREMENT" -> ownsRequirement(entityId, ownerId);
          case "VOICE_NOTE", "CHAT_IMAGE" -> isChatThreadParticipant(entityId, ownerId);
          case "DISPUTE_EVIDENCE" -> canAccessDisputeEvidence(null, entityId, ownerId);
          default -> false;
        };
    if (!allowed) {
      throw new AuthFailure(
          403, "Media can only be attached to an entity you are authorized to access.");
    }
  }

  private boolean ownsRequirement(UUID requirementId, UUID customerId) {
    return Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM labour_requirements WHERE id = ? AND customer_id = ?)",
            Boolean.class,
            requirementId,
            customerId));
  }

  /**
   * Requirement attachments follow marketplace visibility: the owner can always see them; workers
   * can see open listings; prior quote/request participants can still see attachments afterward.
   */
  private boolean canAccessRequirement(UUID requirementId, UUID callerId) {
    if (requirementId == null || callerId == null) {
      return false;
    }
    return Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM labour_requirements r WHERE r.id = ? AND ("
                + "r.customer_id = ? "
                + "OR (r.status = 'OPEN' AND EXISTS(SELECT 1 FROM user_roles ur "
                + "WHERE ur.user_id = ? AND ur.role_code = 'WORKER')) "
                + "OR EXISTS(SELECT 1 FROM quotations q WHERE q.requirement_id = r.id "
                + "AND q.worker_id = ?) "
                + "OR EXISTS(SELECT 1 FROM booking_requests br WHERE br.requirement_id = r.id AND ("
                + "br.worker_id = ? OR EXISTS(SELECT 1 FROM team_memberships tm "
                + "WHERE tm.team_id = br.team_id AND tm.worker_id = ?)))))",
            Boolean.class,
            requirementId,
            callerId,
            callerId,
            callerId,
            callerId,
            callerId));
  }

  private boolean canAccessChatMedia(UUID assetId, UUID entityId, UUID callerId) {
    if (entityId != null && isChatThreadParticipant(entityId, callerId)) {
      return true;
    }
    return Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id "
                + "WHERE m.media_url = ? AND (t.customer_id = ? OR t.worker_id = ?))",
            Boolean.class,
            "/api/v1/media/" + assetId,
            callerId,
            callerId));
  }

  private boolean isChatThreadParticipant(UUID threadId, UUID callerId) {
    return Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM chat_threads WHERE id = ? AND (customer_id = ? OR worker_id = ?))",
            Boolean.class,
            threadId,
            callerId,
            callerId));
  }

  private boolean canAccessDisputeEvidence(UUID assetId, UUID entityId, UUID callerId) {
    if (assetId != null
        && Boolean.TRUE.equals(
            sql.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM dispute_evidence de JOIN booking_disputes d ON d.id = de.dispute_id "
                    + "WHERE de.media_id = ? AND (d.opened_by = ? OR d.respondent_id = ?))",
                Boolean.class,
                assetId,
                callerId,
                callerId))) {
      return true;
    }
    if (entityId == null) {
      return false;
    }
    if (Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM booking_disputes d "
                + "WHERE (d.id = ? OR d.booking_id = ?) AND (d.opened_by = ? OR d.respondent_id = ?))",
            Boolean.class,
            entityId,
            entityId,
            callerId,
            callerId))) {
      return true;
    }
    return Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM bookings b "
                + "LEFT JOIN quotations q ON q.id = b.quotation_id "
                + "LEFT JOIN labour_requirements qlr ON qlr.id = q.requirement_id "
                + "LEFT JOIN booking_requests br ON br.id = b.request_id "
                + "LEFT JOIN labour_requirements rlr ON rlr.id = br.requirement_id "
                + "WHERE b.id = ? AND ("
                + "qlr.customer_id = ? OR q.worker_id = ? OR rlr.customer_id = ? OR br.worker_id = ?"
                + "))",
            Boolean.class,
            entityId,
            callerId,
            callerId,
            callerId,
            callerId));
  }

  private static boolean hasValidMagicBytes(String contentType, byte[] bytes) {
    if (bytes == null || bytes.length < 4) {
      return false;
    }
    return switch (contentType) {
      case "image/jpeg", "image/jpg" ->
          (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF;
      case "image/png" ->
          matchesBytes(bytes, 0, new int[] {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
      case "image/webp" -> matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WEBP");
      case "audio/mp4", "audio/m4a", "audio/x-m4a" ->
          bytes.length >= 12 && matchesAscii(bytes, 4, "ftyp");
      case "audio/mpeg" ->
          matchesAscii(bytes, 0, "ID3") || ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xE0) == 0xE0);
      case "audio/webm" -> matchesBytes(bytes, 0, new int[] {0x1A, 0x45, 0xDF, 0xA3});
      case "audio/ogg" -> matchesAscii(bytes, 0, "OggS");
      case "audio/wav" -> matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WAVE");
      default -> false;
    };
  }

  private static boolean matchesBytes(byte[] data, int offset, int[] expected) {
    if (data.length < offset + expected.length) {
      return false;
    }
    for (int i = 0; i < expected.length; i++) {
      if ((data[offset + i] & 0xFF) != expected[i]) {
        return false;
      }
    }
    return true;
  }

  private static boolean matchesAscii(byte[] data, int offset, String ascii) {
    if (data.length < offset + ascii.length()) {
      return false;
    }
    for (int i = 0; i < ascii.length(); i++) {
      if ((data[offset + i] & 0xFF) != ascii.charAt(i)) {
        return false;
      }
    }
    return true;
  }
}
