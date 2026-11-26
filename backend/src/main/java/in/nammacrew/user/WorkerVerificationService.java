package in.nammacrew.user;

import in.nammacrew.auth.AuthFailure;
import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WorkerVerificationService {

  private final JdbcTemplate sql;

  public record WorkerVerificationView(
      UUID id, String status, String verificationType, Instant createdAt, Instant reviewedAt) {}

  public WorkerVerificationService(JdbcTemplate sql) {
    this.sql = sql;
  }

  public WorkerVerificationView getMyVerificationStatus(UUID workerId) {
    var rows =
        sql.query(
            "SELECT id, status, verification_type, created_at, reviewed_at "
                + "FROM worker_verifications WHERE worker_id = ? "
                + "ORDER BY created_at DESC LIMIT 1",
            (rs, n) ->
                new WorkerVerificationView(
                    UUID.fromString(rs.getString("id")),
                    rs.getString("status"),
                    rs.getString("verification_type"),
                    rs.getTimestamp("created_at").toInstant(),
                    rs.getTimestamp("reviewed_at") == null
                        ? null
                        : rs.getTimestamp("reviewed_at").toInstant()),
            workerId);
    if (rows.isEmpty()) {
      return new WorkerVerificationView(null, "NOT_SUBMITTED", null, null, null);
    }
    return rows.get(0);
  }

  @Transactional
  public WorkerVerificationView requestReview(UUID workerId) {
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

    sql.update(
        "INSERT INTO worker_verifications(worker_id, status, verification_type) "
            + "VALUES (?, 'PENDING', 'SYNTHETIC_REVIEW')",
        workerId);
    return getMyVerificationStatus(workerId);
  }
}
