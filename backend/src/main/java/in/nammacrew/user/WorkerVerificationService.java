package in.nammacrew.user;

import in.nammacrew.auth.AuthFailure;
import java.time.Instant;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WorkerVerificationService {

  private static final Set<String> ALLOWED_DOC_TYPES =
      Set.of(
          "SYNTHETIC_REVIEW",
          "AADHAAR_CARD",
          "DRIVING_LICENSE",
          "VOTER_ID",
          "TRADE_CERTIFICATE",
          "GOVT_ID");

  private final JdbcTemplate sql;

  public record WorkerVerificationView(
      UUID id,
      String status,
      String verificationType,
      UUID documentMediaId,
      String documentMediaUrl,
      String documentNote,
      Instant createdAt,
      Instant reviewedAt) {}

  public WorkerVerificationService(JdbcTemplate sql) {
    this.sql = sql;
  }

  public WorkerVerificationView getMyVerificationStatus(UUID workerId) {
    var rows =
        sql.query(
            "SELECT id, status, verification_type, document_media_id, document_note, created_at, reviewed_at "
                + "FROM worker_verifications WHERE worker_id = ? "
                + "ORDER BY created_at DESC LIMIT 1",
            (rs, n) -> {
              String mediaIdRaw = rs.getString("document_media_id");
              UUID mediaId = mediaIdRaw == null ? null : UUID.fromString(mediaIdRaw);
              return new WorkerVerificationView(
                  UUID.fromString(rs.getString("id")),
                  rs.getString("status"),
                  rs.getString("verification_type"),
                  mediaId,
                  mediaId == null ? null : "/api/v1/media/" + mediaId,
                  rs.getString("document_note"),
                  rs.getTimestamp("created_at").toInstant(),
                  rs.getTimestamp("reviewed_at") == null
                      ? null
                      : rs.getTimestamp("reviewed_at").toInstant());
            },
            workerId);
    if (rows.isEmpty()) {
      return new WorkerVerificationView(null, "NOT_SUBMITTED", null, null, null, null, null, null);
    }
    return rows.get(0);
  }

  @Transactional
  public WorkerVerificationView requestReview(UUID workerId) {
    return requestReview(workerId, null, null, null);
  }

  @Transactional
  public WorkerVerificationView requestReview(
      UUID workerId, String verificationType, UUID documentMediaId, String note) {
    Boolean hasProfile =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_profiles WHERE user_id = ?)",
            Boolean.class,
            workerId);
    if (!Boolean.TRUE.equals(hasProfile)) {
      throw new AuthFailure(400, "Complete your worker profile before requesting verification.");
    }

    WorkerVerificationView current = getMyVerificationStatus(workerId);
    if ("PENDING".equals(current.status()) || "APPROVED".equals(current.status())) {
      return current;
    }

    String resolvedType =
        verificationType == null || verificationType.isBlank()
            ? (documentMediaId != null ? "GOVT_ID" : "SYNTHETIC_REVIEW")
            : verificationType.trim().toUpperCase(Locale.ROOT);
    if (!ALLOWED_DOC_TYPES.contains(resolvedType)) {
      throw new IllegalArgumentException(
          "Document type must be AADHAAR_CARD, DRIVING_LICENSE, VOTER_ID, TRADE_CERTIFICATE, or GOVT_ID.");
    }

    if (documentMediaId != null) {
      Boolean validDoc =
          sql.queryForObject(
              "SELECT EXISTS(SELECT 1 FROM media_assets WHERE id = ? AND owner_id = ? AND entity_type = 'KYC_DOCUMENT')",
              Boolean.class,
              documentMediaId,
              workerId);
      if (!Boolean.TRUE.equals(validDoc)) {
        throw new IllegalArgumentException(
            "Verification document must reference an uploaded KYC_DOCUMENT owned by your account.");
      }
    }

    String cleanNote =
        note == null || note.isBlank()
            ? null
            : note.trim().substring(0, Math.min(note.trim().length(), 250));

    sql.update(
        "INSERT INTO worker_verifications(worker_id, status, verification_type, document_media_id, document_note) "
            + "VALUES (?, 'PENDING', ?, ?, ?)",
        workerId,
        resolvedType,
        documentMediaId,
        cleanNote);
    return getMyVerificationStatus(workerId);
  }
}
