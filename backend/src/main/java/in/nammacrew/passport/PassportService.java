package in.nammacrew.passport;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.passport.PassportDTOs.*;
import in.nammacrew.payment.PaymentMath;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Deterministic Phase 3 Work Passport engine. Recomputes verified metrics strictly from immutable
 * booking, attendance, review, verification, and ledger release rows with zero manual score edits.
 */
@Service
public class PassportService {

  private static final Pattern SLUG_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{3,60}[a-z0-9]$");
  private static final DateTimeFormatter MONTH_YEAR =
      DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH).withZone(ZoneOffset.UTC);

  private record ComputedSnapshot(
      String tier,
      int tierRank,
      int verifiedDays,
      int completedBookings,
      int cancelledByWorkerCount,
      int repeatCustomerCount,
      int onTimeStartRateBps,
      int completionRateBps,
      long verifiedEarningsPaise,
      BigDecimal avgRating,
      int reviewCount,
      boolean kycApproved,
      Instant computedAt) {}

  private final JdbcTemplate sql;
  private final FeatureFlagsProperties flags;
  private final String publicBaseUrl;

  public PassportService(
      JdbcTemplate sql,
      FeatureFlagsProperties flags,
      @Value("${labourly.passport.public-base-url:https://labourly.in}") String publicBaseUrl) {
    this.sql = sql;
    this.flags = flags;
    String normalized = publicBaseUrl == null ? "https://labourly.in" : publicBaseUrl.trim();
    this.publicBaseUrl =
        normalized.endsWith("/") ? normalized.substring(0, normalized.length() - 1) : normalized;
  }

  public boolean isEnabled() {
    return flags.getFeatures().isWorkPassportEnabled();
  }

  private void requireEnabled() {
    if (!isEnabled()) {
      throw new AuthFailure(404, "Work Passport is currently disabled.");
    }
  }

  /**
   * Recomputes the worker's verified Work Passport metrics deterministically from database records.
   * Safe to invoke after completion, cancellation, attendance, review, or verification changes.
   */
  @Transactional
  public void refreshIfWorker(UUID userId) {
    if (userId == null) return;
    Boolean isWorker =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_profiles WHERE user_id = ?)",
            Boolean.class,
            userId);
    if (Boolean.TRUE.equals(isWorker)) {
      recomputeSnapshot(userId);
    }
  }

  @Transactional
  public void refreshWorkersForBooking(UUID bookingId) {
    if (bookingId == null) return;
    List<UUID> workerIds =
        sql.queryForList(
            "SELECT DISTINCT worker_id FROM booking_workers WHERE booking_id = ?",
            UUID.class,
            bookingId);
    for (UUID wid : workerIds) {
      refreshIfWorker(wid);
    }
  }

  @Transactional
  public ComputedSnapshot recomputeSnapshot(UUID workerId) {
    Integer completedCountObj =
        sql.queryForObject(
            "SELECT COUNT(DISTINCT b.id) FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "LEFT JOIN booking_workers bw ON bw.booking_id = b.id "
                + "WHERE b.status = 'COMPLETED' AND (q.worker_id = ? OR bw.worker_id = ?)",
            Integer.class,
            workerId,
            workerId);
    int completedCount = completedCountObj == null ? 0 : completedCountObj;

    Integer workerCancelObj =
        sql.queryForObject(
            "SELECT COUNT(DISTINCT b.id) FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "LEFT JOIN booking_workers bw ON bw.booking_id = b.id "
                + "WHERE b.status = 'CANCELLED' AND b.cancelled_by = ? "
                + "AND (q.worker_id = ? OR bw.worker_id = ?) "
                + "AND NOT EXISTS (SELECT 1 FROM booking_reschedule_requests brr WHERE brr.booking_id = b.id AND brr.resulting_booking_id IS NOT NULL)",
            Integer.class,
            workerId,
            workerId,
            workerId);
    int workerCancelCount = workerCancelObj == null ? 0 : workerCancelObj;

    int totalAttempted = completedCount + workerCancelCount;
    int completionRateBps =
        totalAttempted == 0
            ? 0
            : (int) Math.min(10_000L, Math.round((completedCount * 10_000.0) / totalAttempted));

    // Verified attendance days from confirmed/released daily logs for this worker (including crew
    // bookings), plus completed bookings that have zero attendance logs.
    Integer attendanceVerifiedDays =
        sql.queryForObject(
            "SELECT COUNT(*) FROM booking_attendance_logs a "
                + "JOIN bookings b ON b.id = a.booking_id "
                + "LEFT JOIN payout_transfers pt ON pt.attendance_log_id = a.id AND pt.status = 'RELEASED' "
                + "WHERE a.worker_id = ? AND a.status IN ('PRESENT', 'HALF_DAY') "
                + "AND (a.confirmed_at IS NOT NULL OR pt.id IS NOT NULL)",
            Integer.class,
            workerId);

    Integer fallbackCompletedDays =
        sql.queryForObject(
            "SELECT COALESCE(SUM(q.duration_days), 0) "
                + "FROM bookings b JOIN quotations q ON q.id = b.quotation_id "
                + "LEFT JOIN booking_workers bw ON bw.booking_id = b.id AND bw.worker_id = ? "
                + "WHERE (q.worker_id = ? OR bw.worker_id IS NOT NULL) AND b.status = 'COMPLETED' "
                + "AND NOT EXISTS(SELECT 1 FROM booking_attendance_logs a WHERE a.booking_id = b.id)",
            Integer.class,
            workerId,
            workerId);

    int verifiedDays =
        (attendanceVerifiedDays == null ? 0 : attendanceVerifiedDays)
            + (fallbackCompletedDays == null ? 0 : fallbackCompletedDays);

    Integer repeatCountObj =
        sql.queryForObject(
            "SELECT COUNT(*) FROM ("
                + "SELECT lr.customer_id FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "WHERE b.status = 'COMPLETED' "
                + "AND (q.worker_id = ? OR EXISTS(SELECT 1 FROM booking_workers bw WHERE bw.booking_id = b.id AND bw.worker_id = ?)) "
                + "GROUP BY lr.customer_id HAVING COUNT(DISTINCT b.id) >= 2"
                + ") t",
            Integer.class,
            workerId,
            workerId);
    int repeatCustomerCount = repeatCountObj == null ? 0 : repeatCountObj;

    var startRows =
        sql.queryForList(
            "SELECT b.starts_at, MIN(blc.confirmed_at) AS started_at "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "LEFT JOIN booking_lifecycle_confirmations blc ON blc.booking_id = b.id AND blc.action = 'START' "
                + "WHERE b.status IN ('IN_PROGRESS', 'COMPLETED') "
                + "AND (q.worker_id = ? OR EXISTS(SELECT 1 FROM booking_workers bw WHERE bw.booking_id = b.id AND bw.worker_id = ?)) "
                + "GROUP BY b.id, b.starts_at",
            workerId,
            workerId);
    int onTimeRateBps = 0;
    if (!startRows.isEmpty()) {
      int onTime = 0;
      for (var sr : startRows) {
        Timestamp startsTs = (Timestamp) sr.get("starts_at");
        Timestamp startedTs = (Timestamp) sr.get("started_at");
        if (startedTs == null
            || !startedTs.toInstant().isAfter(startsTs.toInstant().plusSeconds(3600))) {
          onTime++;
        }
      }
      onTimeRateBps = (int) Math.round((onTime * 10_000.0) / startRows.size());
    }

    Long soloTransferEarnings =
        sql.queryForObject(
            "SELECT COALESCE(SUM(pt.net_worker_paise), 0) "
                + "FROM payout_transfers pt "
                + "LEFT JOIN booking_payment_contracts c ON c.id = pt.contract_id "
                + "WHERE pt.worker_id = ? AND pt.status = 'RELEASED' AND c.team_id IS NULL "
                + "AND NOT EXISTS(SELECT 1 FROM crew_ledger_splits cls WHERE cls.payout_transfer_id = pt.id)",
            Long.class,
            workerId);
    Long crewSplitEarnings =
        sql.queryForObject(
            "SELECT COALESCE(SUM(cls.net_share_paise), 0) "
                + "FROM crew_ledger_splits cls "
                + "JOIN payout_transfers pt ON pt.id = cls.payout_transfer_id "
                + "WHERE cls.worker_id = ? AND pt.status = 'RELEASED'",
            Long.class,
            workerId);
    long earningsPaise =
        Math.addExact(
            soloTransferEarnings == null ? 0L : soloTransferEarnings,
            crewSplitEarnings == null ? 0L : crewSplitEarnings);

    // Include completed bookings without Wage Guarantee payout_transfers deterministically
    var legacyCompleted =
        sql.queryForList(
            "SELECT DISTINCT b.id, COALESCE(b.amount, q.amount) AS eff_amount, "
                + "COALESCE(b.pricing_basis, q.pricing_basis) AS eff_basis, "
                + "q.duration_days, lr.worker_count, q.team_id, q.worker_id AS lead_id, "
                + "bw.split_bps, bw.planned_amount_paise, "
                + "(SELECT COUNT(*) FROM booking_workers bw2 WHERE bw2.booking_id = b.id) AS assigned_cnt "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "LEFT JOIN booking_workers bw ON bw.booking_id = b.id AND bw.worker_id = ? "
                + "WHERE (q.worker_id = ? OR bw.worker_id IS NOT NULL) AND b.status = 'COMPLETED' "
                + "AND NOT EXISTS(SELECT 1 FROM payout_transfers pt WHERE pt.booking_id = b.id AND pt.status = 'RELEASED')",
            workerId,
            workerId);
    for (var lc : legacyCompleted) {
      BigDecimal effAmount = (BigDecimal) lc.get("eff_amount");
      String effBasis = (String) lc.get("eff_basis");
      if (effAmount == null || effAmount.signum() <= 0 || effBasis == null) {
        continue;
      }
      long sharePaise;
      if (lc.get("team_id") != null) {
        if (lc.get("planned_amount_paise") != null) {
          sharePaise = ((Number) lc.get("planned_amount_paise")).longValue();
        } else {
          int assignedCnt = ((Number) lc.get("assigned_cnt")).intValue();
          int effWorkers =
              assignedCnt > 0 ? assignedCnt : ((Number) lc.get("worker_count")).intValue();
          long gross =
              PaymentMath.computeGrossPaise(
                  PaymentMath.rupeesToPaise(effAmount),
                  effBasis,
                  ((Number) lc.get("duration_days")).intValue(),
                  effWorkers);
          int bps =
              lc.get("split_bps") != null ? ((Number) lc.get("split_bps")).intValue() : 10_000;
          sharePaise = PaymentMath.applyBpsHalfUp(gross, bps);
        }
      } else {
        long unitPaise = PaymentMath.rupeesToPaise(effAmount);
        sharePaise =
            PaymentMath.computeGrossPaise(
                unitPaise,
                effBasis,
                ((Number) lc.get("duration_days")).intValue(),
                ((Number) lc.get("worker_count")).intValue());
      }
      earningsPaise = Math.addExact(earningsPaise, sharePaise);
    }

    var revStats =
        sql.queryForMap(
            "SELECT COUNT(*)::int AS cnt, AVG(rating)::numeric(5,2) AS avg_r "
                + "FROM booking_reviews WHERE reviewee_id = ?",
            workerId);
    int reviewCount = ((Number) revStats.get("cnt")).intValue();
    BigDecimal rawAvg = (BigDecimal) revStats.get("avg_r");
    BigDecimal avgRating = rawAvg == null ? null : rawAvg.setScale(2, RoundingMode.HALF_UP);

    Boolean kycObj =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_verifications WHERE worker_id = ? AND status = 'APPROVED')",
            Boolean.class,
            workerId);
    boolean kycApproved = Boolean.TRUE.equals(kycObj);

    BigDecimal ratingForRule = avgRating == null ? BigDecimal.ZERO : avgRating;
    var matchingRule =
        sql.query(
            "SELECT tier, rank_order FROM passport_badge_rules "
                + "WHERE min_verified_days <= ? "
                + "AND min_completion_rate_bps <= ? "
                + "AND min_repeat_customers <= ? "
                + "AND (min_avg_rating = 0 OR (? > 0 AND min_avg_rating <= ?)) "
                + "AND (NOT requires_kyc_approved OR ?) "
                + "ORDER BY rank_order DESC LIMIT 1",
            (rs, n) -> new Object[] {rs.getString("tier"), rs.getInt("rank_order")},
            verifiedDays,
            completionRateBps,
            repeatCustomerCount,
            ratingForRule,
            ratingForRule,
            kycApproved);

    String tier = matchingRule.isEmpty() ? "STARTER" : (String) matchingRule.getFirst()[0];
    int tierRank = matchingRule.isEmpty() ? 0 : (Integer) matchingRule.getFirst()[1];
    Instant now = Instant.now();

    sql.update(
        "INSERT INTO worker_passport_snapshots("
            + "worker_id, tier, tier_rank, verified_days, completed_bookings, cancelled_by_worker_count, "
            + "repeat_customer_count, on_time_start_rate_bps, completion_rate_bps, verified_earnings_paise, "
            + "avg_rating, review_count, kyc_approved, computed_at"
            + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
            + "ON CONFLICT (worker_id) DO UPDATE SET "
            + "tier = EXCLUDED.tier, tier_rank = EXCLUDED.tier_rank, verified_days = EXCLUDED.verified_days, "
            + "completed_bookings = EXCLUDED.completed_bookings, cancelled_by_worker_count = EXCLUDED.cancelled_by_worker_count, "
            + "repeat_customer_count = EXCLUDED.repeat_customer_count, on_time_start_rate_bps = EXCLUDED.on_time_start_rate_bps, "
            + "completion_rate_bps = EXCLUDED.completion_rate_bps, verified_earnings_paise = EXCLUDED.verified_earnings_paise, "
            + "avg_rating = EXCLUDED.avg_rating, review_count = EXCLUDED.review_count, "
            + "kyc_approved = EXCLUDED.kyc_approved, computed_at = EXCLUDED.computed_at",
        workerId,
        tier,
        tierRank,
        verifiedDays,
        completedCount,
        workerCancelCount,
        repeatCustomerCount,
        onTimeRateBps,
        completionRateBps,
        earningsPaise,
        avgRating,
        reviewCount,
        kycApproved,
        Timestamp.from(now));

    return new ComputedSnapshot(
        tier,
        tierRank,
        verifiedDays,
        completedCount,
        workerCancelCount,
        repeatCustomerCount,
        onTimeRateBps,
        completionRateBps,
        earningsPaise,
        avgRating,
        reviewCount,
        kycApproved,
        now);
  }

  @Transactional
  public WorkerPassportView getMyPassport(UUID workerId) {
    requireEnabled();
    ensureSettingsExists(workerId);
    ComputedSnapshot snap = recomputeSnapshot(workerId);
    var meta = loadWorkerMeta(workerId);
    var settings = loadSettings(workerId);
    String slug = String.valueOf(settings.get("public_slug"));
    String publicUrl = publicBaseUrl + "/passport/public/" + slug;
    int[][] qr = PassportQrGenerator.generateMatrix(publicUrl);

    return new WorkerPassportView(
        workerId,
        String.valueOf(meta.get("display_name")),
        String.valueOf(meta.get("trade_name")),
        ((Number) meta.get("experience_years")).intValue(),
        (String) meta.get("city"),
        (String) meta.get("district"),
        (String) meta.get("state_code"),
        slug,
        publicUrl,
        Boolean.TRUE.equals(settings.get("share_enabled")),
        Boolean.TRUE.equals(settings.get("show_earnings")),
        Boolean.TRUE.equals(settings.get("show_ratings")),
        Boolean.TRUE.equals(settings.get("show_district")),
        Boolean.TRUE.equals(settings.get("financial_export_consent")),
        snap.tier(),
        snap.tierRank(),
        snap.verifiedDays(),
        snap.completedBookings(),
        snap.cancelledByWorkerCount(),
        snap.repeatCustomerCount(),
        snap.onTimeStartRateBps(),
        snap.completionRateBps(),
        snap.verifiedEarningsPaise(),
        snap.avgRating(),
        snap.reviewCount(),
        snap.kycApproved(),
        snap.computedAt(),
        qr,
        listBadgeRules(),
        listMaskedHistory(workerId, true));
  }

  @Transactional
  public WorkerPassportView updatePrivacy(UUID workerId, UpdatePassportPrivacyRequest req) {
    requireEnabled();
    ensureSettingsExists(workerId);
    if (req != null && req.publicSlug() != null && !req.publicSlug().isBlank()) {
      String slug = req.publicSlug().trim().toLowerCase(Locale.ENGLISH);
      if (!SLUG_PATTERN.matcher(slug).matches()) {
        throw new AuthFailure(400, "Slug must be 5-62 lowercase letters, numbers, or hyphens.");
      }
      Integer taken =
          sql.queryForObject(
              "SELECT COUNT(*) FROM worker_passport_settings WHERE public_slug = ? AND worker_id <> ?",
              Integer.class,
              slug,
              workerId);
      if (taken != null && taken > 0) {
        throw new AuthFailure(409, "That public Work Passport link name is already taken.");
      }
      sql.update(
          "UPDATE worker_passport_settings SET public_slug = ? WHERE worker_id = ?",
          slug,
          workerId);
    }

    if (req != null) {
      sql.update(
          "UPDATE worker_passport_settings SET "
              + "share_enabled = COALESCE(?, share_enabled), "
              + "show_earnings = COALESCE(?, show_earnings), "
              + "show_ratings = COALESCE(?, show_ratings), "
              + "show_district = COALESCE(?, show_district), "
              + "financial_export_consent = COALESCE(?, financial_export_consent) "
              + "WHERE worker_id = ?",
          req.shareEnabled(),
          req.showEarnings(),
          req.showRatings(),
          req.showDistrict(),
          req.financialExportConsent(),
          workerId);
    }
    return getMyPassport(workerId);
  }

  @Transactional
  public PublicPassportView getPublicPassportBySlug(String slug) {
    requireEnabled();
    if (slug == null || slug.isBlank()) {
      throw new AuthFailure(404, "Passport not found.");
    }
    var rows =
        sql.queryForList(
            "SELECT * FROM worker_passport_settings WHERE public_slug = ? AND share_enabled = true",
            slug.trim().toLowerCase(Locale.ENGLISH));
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Public Work Passport not found or sharing is turned off.");
    }
    var settings = rows.getFirst();
    UUID workerId = (UUID) settings.get("worker_id");
    ComputedSnapshot snap = recomputeSnapshot(workerId);
    var meta = loadWorkerMeta(workerId);

    boolean showEarnings = Boolean.TRUE.equals(settings.get("show_earnings"));
    boolean showRatings = Boolean.TRUE.equals(settings.get("show_ratings"));
    boolean showDistrict = Boolean.TRUE.equals(settings.get("show_district"));

    String normalizedSlug = String.valueOf(settings.get("public_slug"));
    String publicUrl = publicBaseUrl + "/passport/public/" + normalizedSlug;
    int[][] qr = PassportQrGenerator.generateMatrix(publicUrl);

    return new PublicPassportView(
        normalizedSlug,
        String.valueOf(meta.get("display_name")),
        String.valueOf(meta.get("trade_name")),
        ((Number) meta.get("experience_years")).intValue(),
        showDistrict ? (String) meta.get("district") : null,
        showDistrict ? (String) meta.get("city") : null,
        snap.tier(),
        snap.tierRank(),
        snap.verifiedDays(),
        snap.completedBookings(),
        snap.repeatCustomerCount(),
        snap.onTimeStartRateBps(),
        snap.completionRateBps(),
        showEarnings ? snap.verifiedEarningsPaise() : null,
        showRatings ? snap.avgRating() : null,
        showRatings ? snap.reviewCount() : 0,
        snap.kycApproved(),
        snap.computedAt(),
        qr,
        listMaskedHistory(workerId, showDistrict));
  }

  @Transactional
  public String renderPrintableCertificateHtml(String slug) {
    PublicPassportView pub = getPublicPassportBySlug(slug);
    String qrSvg = PassportQrGenerator.toSvg(pub.qrMatrix(), 4);
    String earningsBlock =
        pub.verifiedEarningsPaise() == null
            ? "Hidden by worker privacy setting"
            : "₹" + BigDecimal.valueOf(pub.verifiedEarningsPaise(), 2).toPlainString();
    String districtLine =
        pub.district() == null && pub.city() == null
            ? "Location hidden by privacy setting"
            : List.of(
                    pub.city() == null ? "" : pub.city(),
                    pub.district() == null ? "" : pub.district())
                .stream()
                .filter(s -> !s.isBlank())
                .reduce((a, b) -> a + ", " + b)
                .orElse("Tamil Nadu");
    String ratingBlock =
        pub.avgRating() == null || pub.reviewCount() == 0
            ? "Privacy protected / No public ratings"
            : pub.avgRating() + " ★ (" + pub.reviewCount() + ")";

    return """
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1" />
          <title>Labourly Work Passport — %s</title>
          <style>
            body { font-family: system-ui, sans-serif; background: #F8FAFC; color: #202326; padding: 24px; }
            .card { max-width: 720px; margin: 0 auto; background: #fff; border: 2px solid #202326; border-radius: 18px; padding: 28px; }
            .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #FFCC25; padding-bottom: 16px; }
            .badge { background: #FFCC25; color: #202326; font-weight: 900; padding: 6px 14px; border-radius: 999px; display: inline-block; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0; }
            .stat { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 12px; }
            .stat b { font-size: 20px; display: block; margin-top: 4px; }
            .footer { margin-top: 20px; font-size: 12px; color: #64748B; display: flex; justify-content: space-between; align-items: center; }
            @media print { button { display: none; } body { background: #fff; padding: 0; } }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="top">
              <div>
                <div style="font-size:12px;font-weight:800;letter-spacing:1px">LABOURLY WORK PASSPORT / பணி சான்றிதழ்</div>
                <h1 style="margin:6px 0">%s</h1>
                <div>%s · %d yrs exp · %s</div>
                <div style="margin-top:8px"><span class="badge">%s PASSPORT</span></div>
              </div>
              <div>%s</div>
            </div>
            <div class="grid">
              <div class="stat">Verified Days (சரிபார்க்கப்பட்ட நாட்கள்)<b>%d</b></div>
              <div class="stat">Completed Jobs<b>%d</b></div>
              <div class="stat">Repeat Customers<b>%d</b></div>
              <div class="stat">Completion Rate<b>%d%%</b></div>
              <div class="stat">Customer Rating<b>%s</b></div>
              <div class="stat">Verified Earnings<b>%s</b></div>
            </div>
            <div class="footer">
              <div>Public Verification ID: <code>%s</code><br/>Customer names & phones omitted for privacy.</div>
              <button onclick="window.print()" style="background:#202326;color:#FFCC25;border:none;padding:10px 16px;border-radius:10px;font-weight:800;cursor:pointer">Print / Save PDF</button>
            </div>
          </div>
        </body>
        </html>
        """
        .formatted(
            escapeHtml(pub.workerName()),
            escapeHtml(pub.workerName()),
            escapeHtml(pub.tradeName()),
            pub.experienceYears(),
            escapeHtml(districtLine),
            escapeHtml(pub.tier()),
            qrSvg,
            pub.verifiedDays(),
            pub.completedBookings(),
            pub.repeatCustomerCount(),
            pub.completionRateBps() / 100,
            escapeHtml(ratingBlock),
            escapeHtml(earningsBlock),
            escapeHtml(pub.publicSlug()));
  }

  private void ensureSettingsExists(UUID workerId) {
    Boolean exists =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_passport_settings WHERE worker_id = ?)",
            Boolean.class,
            workerId);
    if (Boolean.TRUE.equals(exists)) return;

    Boolean isWorker =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_profiles WHERE user_id = ?)",
            Boolean.class,
            workerId);
    if (!Boolean.TRUE.equals(isWorker)) {
      throw new AuthFailure(404, "Worker profile not found.");
    }

    String displayName =
        sql.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, workerId);
    String clean =
        (displayName == null ? "worker" : displayName)
            .toLowerCase(Locale.ENGLISH)
            .replaceAll("[^a-z0-9]+", "-")
            .replaceAll("(^-|-$)", "");
    if (clean.length() < 3) clean = "worker";
    if (clean.length() > 24) clean = clean.substring(0, 24);
    String slug = clean + "-" + workerId.toString().substring(0, 8);

    sql.update(
        "INSERT INTO worker_passport_settings(worker_id, public_slug) VALUES (?, ?) ON CONFLICT (worker_id) DO NOTHING",
        workerId,
        slug);
  }

  private java.util.Map<String, Object> loadWorkerMeta(UUID workerId) {
    var rows =
        sql.queryForList(
            "SELECT u.display_name, c.name AS trade_name, w.experience_years, l.city, l.district, l.state_code "
                + "FROM worker_profiles w "
                + "JOIN users u ON u.id = w.user_id "
                + "JOIN labour_categories c ON c.id = w.primary_trade_id "
                + "LEFT JOIN LATERAL (SELECT city, district, state_code FROM worker_service_locations loc "
                + " WHERE loc.worker_id = w.user_id ORDER BY loc.updated_at DESC LIMIT 1) l ON true "
                + "WHERE w.user_id = ?",
            workerId);
    if (rows.isEmpty()) throw new AuthFailure(404, "Worker profile not found.");
    return rows.getFirst();
  }

  private java.util.Map<String, Object> loadSettings(UUID workerId) {
    return sql.queryForMap("SELECT * FROM worker_passport_settings WHERE worker_id = ?", workerId);
  }

  private List<BadgeRuleView> listBadgeRules() {
    return sql.query(
        "SELECT tier, rank_order, min_verified_days, min_completion_rate_bps, min_repeat_customers, "
            + "min_avg_rating, requires_kyc_approved, description FROM passport_badge_rules ORDER BY rank_order ASC",
        (rs, n) ->
            new BadgeRuleView(
                rs.getString("tier"),
                rs.getInt("rank_order"),
                rs.getInt("min_verified_days"),
                rs.getInt("min_completion_rate_bps"),
                rs.getInt("min_repeat_customers"),
                rs.getBigDecimal("min_avg_rating"),
                rs.getBoolean("requires_kyc_approved"),
                rs.getString("description")));
  }

  private List<MaskedWorkHistoryItem> listMaskedHistory(UUID workerId, boolean includeLocality) {
    return sql.query(
        "SELECT DISTINCT b.id AS booking_id, c.name AS trade_name, lr.city, lr.district, b.pricing_basis, "
            + "q.duration_days, b.ends_at, "
            + "EXISTS(SELECT 1 FROM booking_attendance_logs a WHERE a.booking_id = b.id AND (a.worker_id = ? OR q.worker_id = ?) AND a.confirmed_at IS NOT NULL) AS has_att "
            + "FROM bookings b "
            + "JOIN quotations q ON q.id = b.quotation_id "
            + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
            + "JOIN labour_categories c ON c.id = lr.category_id "
            + "LEFT JOIN booking_workers bw ON bw.booking_id = b.id "
            + "WHERE (q.worker_id = ? OR bw.worker_id = ?) AND b.status = 'COMPLETED' "
            + "ORDER BY b.ends_at DESC LIMIT 20",
        (rs, n) -> {
          String loc =
              !includeLocality
                  ? "Masked Locality"
                  : rs.getString("district") != null
                      ? rs.getString("district")
                      : rs.getString("city");
          return new MaskedWorkHistoryItem(
              UUID.fromString(rs.getString("booking_id")),
              rs.getString("trade_name"),
              loc == null ? "Tamil Nadu" : loc,
              rs.getString("pricing_basis"),
              rs.getInt("duration_days"),
              MONTH_YEAR.format(rs.getTimestamp("ends_at").toInstant()),
              rs.getBoolean("has_att"));
        },
        workerId,
        workerId,
        workerId,
        workerId);
  }

  private static String escapeHtml(String s) {
    if (s == null) return "";
    return s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;");
  }
}
