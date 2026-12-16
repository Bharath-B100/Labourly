package in.nammacrew.support;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.auth.AuthService;
import in.nammacrew.media.MediaStorage;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Self-service account erasure workflow for Google Play and DPDP compliance.
 *
 * <p>Requires a recent authenticated session (within 5 minutes) and explicit confirmation phrase.
 * Blocks deletion while active bookings, held/disputed/pending-refund contracts, open disputes, or
 * unresolved refund attempts remain. Preserves anonymized historical bookings, ledger, and audit
 * rows so financial and statutory integrity remain intact.
 */
@Service
public class AccountDeletionService {
  static final String CONFIRMATION_PHRASE = "DELETE MY ACCOUNT";
  private static final Logger log = LoggerFactory.getLogger(AccountDeletionService.class);

  private final JdbcTemplate sql;
  private final AuthService auth;
  private final MediaStorage mediaStorage;

  public AccountDeletionService(JdbcTemplate sql, AuthService auth, MediaStorage mediaStorage) {
    this.sql = sql;
    this.auth = auth;
    this.mediaStorage = mediaStorage;
  }

  public record DeletionResult(String status, Instant deletedAt, int removedMediaCount) {}

  @Transactional
  public DeletionResult deleteAccount(UUID userId, String accessToken, String confirmation) {
    if (confirmation == null || !CONFIRMATION_PHRASE.equalsIgnoreCase(confirmation.trim())) {
      throw new AuthFailure(400, "Type DELETE MY ACCOUNT to confirm permanent account deletion.");
    }
    auth.lockRecentSession(
        userId,
        accessToken,
        "Sign in again within the last 5 minutes before deleting your account.");

    if (hasBlockingObligations(userId)) {
      throw new AuthFailure(
          409,
          "Resolve active bookings, disputes, or pending refunds before deleting your account. You can submit a deletion request in Support instead.");
    }

    List<String> mediaToDelete =
        sql.queryForList(
            "SELECT storage_path FROM media_assets "
                + "WHERE owner_id = ? "
                + "AND entity_type IN ('PROFILE_AVATAR', 'WORKER_PORTFOLIO', 'REQUIREMENT', 'VOICE_NOTE') "
                + "AND NOT EXISTS (SELECT 1 FROM dispute_evidence de WHERE de.media_id = media_assets.id) "
                + "AND NOT EXISTS (SELECT 1 FROM worker_verifications wv WHERE wv.document_media_id = media_assets.id)",
            String.class,
            userId);

    sql.update("UPDATE auth_sessions SET revoked = true WHERE user_id = ? AND NOT revoked", userId);
    sql.update(
        "UPDATE refresh_tokens SET revoked = true WHERE user_id = ? AND NOT revoked", userId);

    sql.update("DELETE FROM external_identities WHERE user_id = ?", userId);
    sql.update("DELETE FROM user_push_tokens WHERE user_id = ?", userId);
    sql.update("DELETE FROM user_communication_preferences WHERE user_id = ?", userId);
    sql.update("DELETE FROM onboarding_drafts WHERE user_id = ?", userId);
    sql.update("DELETE FROM saved_workers WHERE customer_id = ? OR worker_id = ?", userId, userId);
    sql.update("DELETE FROM notifications WHERE user_id = ?", userId);
    sql.update("DELETE FROM customer_nudge_preferences WHERE customer_id = ?", userId);
    sql.update("DELETE FROM rehire_nudges WHERE customer_id = ?", userId);
    sql.update("DELETE FROM worker_availability WHERE worker_id = ?", userId);
    sql.update("DELETE FROM worker_service_locations WHERE worker_id = ?", userId);
    sql.update("DELETE FROM worker_subskills WHERE worker_id = ?", userId);
    sql.update("DELETE FROM worker_skills WHERE worker_id = ?", userId);
    sql.update("DELETE FROM worker_service_coverage WHERE worker_id = ?", userId);
    sql.update("UPDATE worker_teams SET active = false WHERE owner_id = ?", userId);

    sql.update(
        "UPDATE booking_requests SET status = 'WITHDRAWN' "
            + "WHERE status = 'PENDING' AND (worker_id = ? OR requirement_id IN (SELECT id FROM labour_requirements WHERE customer_id = ?))",
        userId,
        userId);
    sql.update(
        "UPDATE quotations SET status = 'WITHDRAWN' "
            + "WHERE status = 'SUBMITTED' AND (worker_id = ? OR requirement_id IN (SELECT id FROM labour_requirements WHERE customer_id = ?))",
        userId,
        userId);
    sql.update(
        "UPDATE labour_requirements SET status = 'CANCELLED' WHERE customer_id = ? AND status IN ('DRAFT', 'OPEN')",
        userId);

    sql.update(
        "UPDATE worker_profiles "
            + "SET bio = NULL, profile_photo_url = NULL, visibility_enabled = false, "
            + "availability_status = 'UNAVAILABLE', worker_type = 'INDIVIDUAL', "
            + "team_name = NULL, team_size = NULL "
            + "WHERE user_id = ?",
        userId);
    sql.update(
        "UPDATE customer_profiles SET company_name = NULL, location = '{}'::jsonb WHERE user_id = ?",
        userId);

    int removedMedia =
        sql.update(
            "DELETE FROM media_assets "
                + "WHERE owner_id = ? "
                + "AND entity_type IN ('PROFILE_AVATAR', 'WORKER_PORTFOLIO', 'REQUIREMENT', 'VOICE_NOTE') "
                + "AND NOT EXISTS (SELECT 1 FROM dispute_evidence de WHERE de.media_id = media_assets.id) "
                + "AND NOT EXISTS (SELECT 1 FROM worker_verifications wv WHERE wv.document_media_id = media_assets.id)",
            userId);

    List<UUID> openDeletionRequests =
        sql.queryForList(
            "SELECT id FROM support_requests WHERE user_id = ? AND kind = 'ACCOUNT_DELETION' AND status <> 'RESOLVED'",
            UUID.class,
            userId);
    if (!openDeletionRequests.isEmpty()) {
      sql.update(
          "UPDATE support_requests "
              + "SET details = '[Removed after self-service account deletion]', "
              + "status = 'RESOLVED', "
              + "resolution = 'Account erased and deactivated via self-service deletion workflow.', "
              + "reviewed_by = ?, updated_at = now() "
              + "WHERE user_id = ? AND kind = 'ACCOUNT_DELETION' AND status <> 'RESOLVED'",
          userId,
          userId);
      for (UUID requestId : openDeletionRequests) {
        sql.update(
            "INSERT INTO support_request_events(request_id, actor_id, status, note) "
                + "VALUES (?, ?, 'RESOLVED', 'Account erased via self-service deletion workflow.')",
            requestId,
            userId);
      }
    }

    sql.update(
        "UPDATE users "
            + "SET status = 'DEACTIVATED', display_name = 'Deleted User', "
            + "email = NULL, phone = NULL, contact_phone = NULL, password_hash = NULL, "
            + "onboarding_step = NULL, updated_at = now() "
            + "WHERE id = ?",
        userId);

    scheduleMediaCleanup(userId, mediaToDelete);
    log.info(
        "Self-service account erasure completed for user {} ({} media objects queued)",
        userId,
        removedMedia);
    return new DeletionResult("DELETED", Instant.now(), removedMedia);
  }

  private boolean hasBlockingObligations(UUID userId) {
    Boolean activeBookings =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM bookings b "
                + "LEFT JOIN booking_requests br ON br.id = b.request_id "
                + "LEFT JOIN quotations q ON q.id = b.quotation_id "
                + "LEFT JOIN labour_requirements lr ON lr.id = COALESCE(br.requirement_id, q.requirement_id) "
                + "LEFT JOIN booking_workers bw ON bw.booking_id = b.id "
                + "WHERE b.status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS') "
                + "AND (lr.customer_id = ? OR br.worker_id = ? OR q.worker_id = ? OR bw.worker_id = ?)"
                + ")",
            Boolean.class,
            userId,
            userId,
            userId,
            userId);
    if (Boolean.TRUE.equals(activeBookings)) {
      return true;
    }
    Boolean activeContracts =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM booking_payment_contracts "
                + "WHERE state IN ('HELD', 'DISPUTED', 'PENDING_REFUND') "
                + "AND (customer_id = ? OR worker_id = ?)"
                + ")",
            Boolean.class,
            userId,
            userId);
    if (Boolean.TRUE.equals(activeContracts)) {
      return true;
    }
    Boolean openDisputes =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM booking_disputes "
                + "WHERE status IN ('OPEN', 'WORKER_RESPONDED', 'UNDER_REVIEW') "
                + "AND (opened_by = ? OR respondent_id = ?)"
                + ")",
            Boolean.class,
            userId,
            userId);
    if (Boolean.TRUE.equals(openDisputes)) {
      return true;
    }
    Boolean pendingRefunds =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM gateway_refund_attempts gra "
                + "JOIN booking_payment_contracts bpc ON bpc.id = gra.contract_id "
                + "WHERE gra.status IN ('PENDING', 'FAILED_TERMINAL') "
                + "AND (bpc.customer_id = ? OR bpc.worker_id = ?)"
                + ")",
            Boolean.class,
            userId,
            userId);
    return Boolean.TRUE.equals(pendingRefunds);
  }

  private void scheduleMediaCleanup(UUID userId, List<String> paths) {
    if (paths.isEmpty()) {
      return;
    }
    Runnable cleanup =
        () -> {
          for (String path : paths) {
            try {
              mediaStorage.delete(path);
            } catch (Exception ex) {
              log.warn(
                  "Post-erasure media cleanup failed for user {} ({})",
                  userId,
                  ex.getClass().getSimpleName());
            }
          }
        };
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              cleanup.run();
            }
          });
    } else {
      cleanup.run();
    }
  }
}
