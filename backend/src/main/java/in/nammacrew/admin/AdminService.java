package in.nammacrew.admin;

import in.nammacrew.admin.AdminDTOs.AdminUserView;
import in.nammacrew.admin.AdminDTOs.OverviewStats;
import in.nammacrew.admin.AdminDTOs.VerificationQueueItem;
import in.nammacrew.auth.AuthFailure;
import in.nammacrew.passport.PassportService;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminService {

  private final JdbcTemplate sql;
  private final ObjectProvider<PassportService> passportProvider;

  public AdminService(JdbcTemplate sql) {
    this(sql, null);
  }

  @Autowired
  public AdminService(JdbcTemplate sql, ObjectProvider<PassportService> passportProvider) {
    this.sql = sql;
    this.passportProvider = passportProvider;
  }

  public OverviewStats getOverview() {
    long totalUsers = count("SELECT COUNT(*) FROM users");
    long totalWorkers = count("SELECT COUNT(*) FROM worker_profiles");
    long totalCustomers = count("SELECT COUNT(*) FROM customer_profiles");
    long openRequirements = count("SELECT COUNT(*) FROM labour_requirements WHERE status = 'OPEN'");
    long activeBookings =
        count("SELECT COUNT(*) FROM bookings WHERE status IN ('CONFIRMED', 'IN_PROGRESS')");
    long completedBookings = count("SELECT COUNT(*) FROM bookings WHERE status = 'COMPLETED'");
    long totalReviews = count("SELECT COUNT(*) FROM booking_reviews");
    long pendingVerifications =
        count("SELECT COUNT(*) FROM worker_verifications WHERE status = 'PENDING'");
    return new OverviewStats(
        totalUsers,
        totalWorkers,
        totalCustomers,
        openRequirements,
        activeBookings,
        completedBookings,
        totalReviews,
        pendingVerifications);
  }

  public List<VerificationQueueItem> listVerifications() {
    return sql.query(
        "SELECT wv.id, wv.worker_id, u.display_name, c.name AS trade_name, l.city, "
            + "wv.status, wv.verification_type, wv.document_media_id, wv.document_note, wv.created_at, wv.reviewed_at "
            + "FROM worker_verifications wv "
            + "JOIN users u ON u.id = wv.worker_id "
            + "LEFT JOIN worker_profiles wp ON wp.user_id = wv.worker_id "
            + "LEFT JOIN labour_categories c ON c.id = wp.primary_trade_id "
            + "LEFT JOIN LATERAL (SELECT city FROM worker_service_locations loc WHERE loc.worker_id = wv.worker_id ORDER BY loc.created_at LIMIT 1) l ON true "
            + "ORDER BY CASE WHEN wv.status = 'PENDING' THEN 0 ELSE 1 END, wv.created_at DESC LIMIT 100",
        (rs, n) -> {
          String docId = rs.getString("document_media_id");
          return new VerificationQueueItem(
              UUID.fromString(rs.getString("id")),
              UUID.fromString(rs.getString("worker_id")),
              rs.getString("display_name"),
              rs.getString("trade_name"),
              rs.getString("city"),
              rs.getString("status"),
              rs.getString("verification_type"),
              docId == null ? null : "/api/v1/media/" + docId,
              rs.getString("document_note"),
              rs.getTimestamp("created_at").toInstant(),
              rs.getTimestamp("reviewed_at") == null
                  ? null
                  : rs.getTimestamp("reviewed_at").toInstant());
        });
  }

  @Transactional
  public void decideVerification(UUID adminId, UUID verificationId, String decision) {
    if (decision == null || !Set.of("APPROVED", "REJECTED").contains(decision.toUpperCase())) {
      throw new IllegalArgumentException("Decision must be APPROVED or REJECTED.");
    }
    int updated =
        sql.update(
            "UPDATE worker_verifications SET status = ?, reviewer_id = ?, reviewed_at = now() WHERE id = ?",
            decision.toUpperCase(),
            adminId,
            verificationId);
    if (updated == 0) {
      throw new AuthFailure(404, "Verification record not found.");
    }
    PassportService ps = passportProvider == null ? null : passportProvider.getIfAvailable();
    if (ps != null) {
      UUID workerId =
          sql.queryForObject(
              "SELECT worker_id FROM worker_verifications WHERE id = ?",
              UUID.class,
              verificationId);
      ps.refreshIfWorker(workerId);
    }
  }

  public List<AdminUserView> listUsers() {
    return sql.query(
        "SELECT u.id, u.display_name, u.contact_phone AS phone, u.status, u.onboarding_state, u.created_at, "
            + "COALESCE((SELECT string_agg(ur.role_code, ',') FROM user_roles ur WHERE ur.user_id = u.id), '') AS roles "
            + "FROM users u ORDER BY u.created_at DESC LIMIT 100",
        (rs, n) ->
            new AdminUserView(
                UUID.fromString(rs.getString("id")),
                rs.getString("display_name"),
                rs.getString("phone"),
                rs.getString("status"),
                rs.getString("onboarding_state"),
                rs.getString("roles"),
                rs.getTimestamp("created_at").toInstant()));
  }

  @Transactional
  public void updateUserStatus(UUID targetUserId, String status) {
    if (status == null || !Set.of("ACTIVE", "SUSPENDED").contains(status.toUpperCase())) {
      throw new IllegalArgumentException("Status must be ACTIVE or SUSPENDED.");
    }
    int updated =
        sql.update("UPDATE users SET status = ? WHERE id = ?", status.toUpperCase(), targetUserId);
    if (updated == 0) {
      throw new AuthFailure(404, "User not found.");
    }
  }

  private long count(String query) {
    Long value = sql.queryForObject(query, Long.class);
    return value == null ? 0L : value;
  }
}
