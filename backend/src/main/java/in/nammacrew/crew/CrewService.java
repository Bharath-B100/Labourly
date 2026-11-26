package in.nammacrew.crew;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.crew.CrewDTOs.*;
import in.nammacrew.marketplace.MarketplaceDTOs.RequirementForm;
import in.nammacrew.marketplace.RequirementService;
import in.nammacrew.marketplace.ServiceCoverage;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.user.WorkerAvailabilityService;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Orchestrates Phase 4 Repeat Booking ("My Crew"), 1-Tap Rehire pre-filling & overlap/coverage
 * checks, privacy-masked Regular Customers list for workers, and deduplicated 90-day nudges.
 */
@Service
public class CrewService {

  private final JdbcTemplate sql;
  private final FeatureFlagsProperties flags;
  private final RequirementService requirementService;
  private final WorkerAvailabilityService availabilityService;
  private final NotificationService notifications;

  public CrewService(
      JdbcTemplate sql,
      FeatureFlagsProperties flags,
      RequirementService requirementService,
      WorkerAvailabilityService availabilityService,
      NotificationService notifications) {
    this.sql = sql;
    this.flags = flags;
    this.requirementService = requirementService;
    this.availabilityService = availabilityService;
    this.notifications = notifications;
  }

  public boolean isEnabled() {
    return flags.getFeatures().isMyCrewEnabled();
  }

  private void requireEnabled() {
    if (!isEnabled()) {
      throw new AuthFailure(404, "My Crew repeat hiring is currently disabled.");
    }
  }

  @Transactional(readOnly = true)
  public List<CrewMemberView> getMyCrew(UUID customerId) {
    requireEnabled();
    boolean passportEnabled = flags.getFeatures().isWorkPassportEnabled();
    List<java.util.Map<String, Object>> rows =
        sql.queryForList(
            "SELECT worker_id, worker_name, profile_photo_url, trade_name, trade_id, experience_years, "
                + "completed_count, last_worked_at, last_amount, last_pricing_basis, last_duration_days, "
                + "last_city, last_district, last_state_code, passport_tier, verified_days, available_now, last_booking_id "
                + "FROM ("
                + "  SELECT q.worker_id, u.display_name AS worker_name, wp.profile_photo_url, "
                + "    c.name AS trade_name, wp.primary_trade_id AS trade_id, wp.experience_years, "
                + "    COUNT(*) OVER (PARTITION BY q.worker_id) AS completed_count, "
                + "    COALESCE(b.ends_at, b.updated_at) AS last_worked_at, "
                + "    COALESCE(b.amount, q.amount) AS last_amount, "
                + "    COALESCE(b.pricing_basis, q.pricing_basis) AS last_pricing_basis, "
                + "    q.duration_days AS last_duration_days, "
                + "    lr.city AS last_city, lr.district AS last_district, lr.state_code AS last_state_code, "
                + "    ps.tier AS passport_tier, ps.verified_days, "
                + "    (wp.availability_status = 'AVAILABLE' AND u.status = 'ACTIVE') AS available_now, "
                + "    b.id AS last_booking_id, "
                + "    ROW_NUMBER() OVER (PARTITION BY q.worker_id ORDER BY b.ends_at DESC, b.created_at DESC) AS rn "
                + "  FROM bookings b "
                + "  JOIN quotations q ON q.id = b.quotation_id "
                + "  JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "  JOIN worker_profiles wp ON wp.user_id = q.worker_id "
                + "  JOIN users u ON u.id = q.worker_id "
                + "  JOIN labour_categories c ON c.id = wp.primary_trade_id "
                + "  LEFT JOIN worker_passport_snapshots ps ON ps.worker_id = q.worker_id "
                + "  WHERE lr.customer_id = ? AND b.status = 'COMPLETED'"
                + ") ranked WHERE rn = 1 "
                + "ORDER BY completed_count DESC, last_worked_at DESC LIMIT 50",
            customerId);

    return rows.stream()
        .map(
            r -> {
              UUID wid = (UUID) r.get("worker_id");
              List<String> blocked =
                  availabilityService.getUpcomingBlockedDates(wid).stream()
                      .map(WorkerAvailabilityService.BusyDateSlot::date)
                      .toList();
              return new CrewMemberView(
                  wid,
                  String.valueOf(r.get("worker_name")),
                  (String) r.get("profile_photo_url"),
                  String.valueOf(r.get("trade_name")),
                  (UUID) r.get("trade_id"),
                  ((Number) r.get("experience_years")).intValue(),
                  ((Number) r.get("completed_count")).intValue(),
                  ((Timestamp) r.get("last_worked_at")).toInstant(),
                  (BigDecimal) r.get("last_amount"),
                  String.valueOf(r.get("last_pricing_basis")),
                  ((Number) r.get("last_duration_days")).intValue(),
                  (String) r.get("last_city"),
                  (String) r.get("last_district"),
                  (String) r.get("last_state_code"),
                  passportEnabled ? (String) r.get("passport_tier") : null,
                  passportEnabled && r.get("verified_days") != null
                      ? ((Number) r.get("verified_days")).intValue()
                      : null,
                  true,
                  Boolean.TRUE.equals(r.get("available_now")),
                  blocked,
                  (UUID) r.get("last_booking_id"));
            })
        .toList();
  }

  @Transactional
  public RehireResponse rehireWorker(UUID customerId, RehireRequest req) {
    requireEnabled();
    if (req == null
        || req.workerId() == null
        || req.startsAt() == null
        || req.endsAt() == null
        || !req.startsAt().isAfter(Instant.now())
        || !req.endsAt().isAfter(req.startsAt())) {
      throw new AuthFailure(400, "Choose a valid future start and end window to rehire.");
    }

    var priorRows =
        sql.queryForList(
            "SELECT r.id AS prior_req_id, r.category_id, r.title, r.description, r.worker_count, "
                + "r.city, r.district, r.state_code, r.location_source, r.location_state_id, r.location_city_id, "
                + "ST_Y(r.site_location::geometry) AS lat, ST_X(r.site_location::geometry) AS lng, "
                + "COALESCE(b.amount, q.amount) AS last_amount, "
                + "COALESCE(b.pricing_basis, q.pricing_basis) AS last_pricing_basis, "
                + "u.display_name AS worker_name, u.status AS worker_status, u.onboarding_state AS worker_onboarding "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements r ON r.id = q.requirement_id "
                + "JOIN users u ON u.id = q.worker_id "
                + "JOIN worker_profiles wp ON wp.user_id = q.worker_id "
                + "WHERE r.customer_id = ? AND q.worker_id = ? AND b.status = 'COMPLETED' "
                + "ORDER BY b.ends_at DESC, b.created_at DESC LIMIT 1",
            customerId,
            req.workerId());
    if (priorRows.isEmpty()) {
      throw new AuthFailure(
          404, "No prior completed booking found with this worker for My Crew rehire.");
    }
    var prior = priorRows.getFirst();
    if (!"ACTIVE".equals(prior.get("worker_status"))
        || !"COMPLETED".equals(prior.get("worker_onboarding"))) {
      throw new AuthFailure(409, "Worker account is closed or inactive for direct rehire.");
    }

    // Check active confirmed booking overlap (mirrors GiST exclusion constraint cleanly pre-invite)
    Boolean hasBookingConflict =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM booking_workers bw "
                + "WHERE bw.worker_id = ? AND bw.reserved = true "
                + "AND tstzrange(bw.starts_at, bw.ends_at, '[)') && tstzrange(?, ?, '[)'))",
            Boolean.class,
            req.workerId(),
            Timestamp.from(req.startsAt()),
            Timestamp.from(req.endsAt()));
    if (Boolean.TRUE.equals(hasBookingConflict)) {
      throw new AuthFailure(409, "Worker already has an overlapping booking during these dates.");
    }

    // Check worker availability busy calendar blocks
    Boolean hasCalendarBlock =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_availability wa "
                + "WHERE wa.worker_id = ? AND wa.available = false "
                + "AND tstzrange(wa.starts_at, wa.ends_at, '[)') && tstzrange(?, ?, '[)'))",
            Boolean.class,
            req.workerId(),
            Timestamp.from(req.startsAt()),
            Timestamp.from(req.endsAt()));
    if (Boolean.TRUE.equals(hasCalendarBlock)) {
      throw new AuthFailure(409, "Worker marked these dates busy on their availability calendar.");
    }

    Double lat = prior.get("lat") == null ? null : ((Number) prior.get("lat")).doubleValue();
    Double lng = prior.get("lng") == null ? null : ((Number) prior.get("lng")).doubleValue();
    String locSource = (String) prior.get("location_source");
    String locStateId = (String) prior.get("location_state_id");
    String locCityId = (String) prior.get("location_city_id");
    if (locSource == null || !"CITY_CENTRE".equals(locSource)) {
      locSource = "GPS";
      locStateId = null;
      locCityId = null;
    }

    // Verify worker still covers the target work site
    Boolean coversSite =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM ("
                + "SELECT ?::uuid AS worker_id, "
                + "ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography AS point, "
                + "?::varchar AS state_id, ?::varchar AS city_id"
                + ") target WHERE "
                + ServiceCoverage.geographic(
                    "target.worker_id", "target.point", "target.state_id", "target.city_id")
                + ")",
            Boolean.class,
            req.workerId(),
            lng,
            lat,
            locStateId,
            locCityId);
    if (!Boolean.TRUE.equals(coversSite)) {
      throw new AuthFailure(409, "Worker no longer serves this work location.");
    }

    UUID priorReqId = (UUID) prior.get("prior_req_id");
    List<UUID> skillIds =
        sql.queryForList(
            "SELECT skill_id FROM requirement_skills WHERE requirement_id = ?",
            UUID.class,
            priorReqId);

    String baseTitle = String.valueOf(prior.get("title"));
    String newTitle =
        req.title() != null && !req.title().isBlank()
            ? req.title().trim()
            : (baseTitle.startsWith("Repeat:") ? baseTitle : "Repeat: " + baseTitle);
    if (newTitle.length() > 120) newTitle = newTitle.substring(0, 120);

    String newDesc =
        req.description() != null && !req.description().isBlank()
            ? req.description().trim()
            : String.valueOf(prior.get("description"));
    int count =
        req.workerCount() != null && req.workerCount() > 0
            ? req.workerCount()
            : ((Number) prior.get("worker_count")).intValue();

    RequirementForm form =
        new RequirementForm(
            newTitle,
            newDesc,
            (UUID) prior.get("category_id"),
            skillIds,
            count,
            req.startsAt(),
            req.endsAt(),
            (String) prior.get("city"),
            (String) prior.get("district"),
            (String) prior.get("state_code"),
            lat,
            lng,
            locSource,
            locStateId,
            locCityId);

    UUID newReqId = requirementService.postRequirement(customerId, form);
    sql.update(
        "UPDATE labour_requirements SET status = 'OPEN', updated_at = now() WHERE id = ? AND customer_id = ?",
        newReqId,
        customerId);
    requirementService.inviteWorker(newReqId, customerId, req.workerId());

    sql.update(
        "UPDATE rehire_nudges SET dismissed_at = now() WHERE customer_id = ? AND worker_id = ? AND dismissed_at IS NULL",
        customerId,
        req.workerId());

    Integer repeatBpsObj =
        sql
            .query(
                "SELECT repeat_pair_bps FROM platform_fee_policies WHERE active = true ORDER BY created_at DESC LIMIT 1",
                (rs, n) -> rs.getInt("repeat_pair_bps"))
            .stream()
            .findFirst()
            .orElse(300);

    BigDecimal rate =
        req.proposedAmountInr() != null
            ? req.proposedAmountInr()
            : (BigDecimal) prior.get("last_amount");
    String basis =
        req.pricingBasis() != null && !req.pricingBasis().isBlank()
            ? req.pricingBasis()
            : String.valueOf(prior.get("last_pricing_basis"));

    return new RehireResponse(
        newReqId,
        req.workerId(),
        String.valueOf(prior.get("worker_name")),
        newTitle,
        req.startsAt(),
        req.endsAt(),
        rate,
        basis,
        true,
        repeatBpsObj,
        true,
        "Direct repeat-hire invitation sent ("
            + (repeatBpsObj / 100)
            + "% repeat service fee applies).");
  }

  @Transactional(readOnly = true)
  public List<RegularCustomerView> getRegularCustomers(UUID workerId) {
    requireEnabled();
    var rows =
        sql.queryForList(
            "SELECT customer_id, display_name, city, completed_count, last_worked_at, last_amount, last_pricing_basis "
                + "FROM ("
                + "  SELECT lr.customer_id, cu.display_name, lr.city, "
                + "    COUNT(*) OVER (PARTITION BY lr.customer_id) AS completed_count, "
                + "    COALESCE(b.ends_at, b.updated_at) AS last_worked_at, "
                + "    COALESCE(b.amount, q.amount) AS last_amount, "
                + "    COALESCE(b.pricing_basis, q.pricing_basis) AS last_pricing_basis, "
                + "    ROW_NUMBER() OVER (PARTITION BY lr.customer_id ORDER BY b.ends_at DESC, b.created_at DESC) AS rn "
                + "  FROM bookings b "
                + "  JOIN quotations q ON q.id = b.quotation_id "
                + "  JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "  JOIN users cu ON cu.id = lr.customer_id "
                + "  WHERE q.worker_id = ? AND b.status = 'COMPLETED'"
                + ") ranked WHERE rn = 1 "
                + "ORDER BY completed_count DESC, last_worked_at DESC LIMIT 50",
            workerId);

    return rows.stream()
        .map(
            r -> {
              int cnt = ((Number) r.get("completed_count")).intValue();
              return new RegularCustomerView(
                  (UUID) r.get("customer_id"),
                  maskCustomerName(String.valueOf(r.get("display_name"))),
                  r.get("city") == null ? "Coimbatore" : String.valueOf(r.get("city")),
                  cnt,
                  ((Timestamp) r.get("last_worked_at")).toInstant(),
                  (BigDecimal) r.get("last_amount"),
                  String.valueOf(r.get("last_pricing_basis")),
                  cnt >= 2);
            })
        .toList();
  }

  @Transactional
  public void dismissNudge(UUID customerId, UUID nudgeId) {
    requireEnabled();
    sql.update(
        "UPDATE rehire_nudges SET dismissed_at = now() WHERE id = ? AND customer_id = ?",
        nudgeId,
        customerId);
  }

  @Transactional
  public NudgePreferenceView setNudgeOptOut(UUID customerId, boolean optOut) {
    requireEnabled();
    Instant now = Instant.now();
    sql.update(
        "INSERT INTO customer_nudge_preferences(customer_id, rehire_nudges_opt_out) VALUES (?, ?) "
            + "ON CONFLICT (customer_id) DO UPDATE SET rehire_nudges_opt_out = EXCLUDED.rehire_nudges_opt_out",
        customerId,
        optOut);
    return new NudgePreferenceView(optOut, now);
  }

  /**
   * Scans customer-worker pairs whose latest completed job was >90 days ago, respects opt-out and
   * active/recent bookings, and deduplicates cleanly via UNIQUE(customer_id, worker_id,
   * last_booking_id, nudge_type).
   */
  @Transactional
  public int runIdle90DayNudgeSweep() {
    if (!isEnabled()) {
      return 0;
    }
    Instant cutoff = Instant.now().minus(90, ChronoUnit.DAYS);
    var candidates =
        sql.queryForList(
            "SELECT DISTINCT ON (lr.customer_id, q.worker_id) "
                + "  lr.customer_id, q.worker_id, b.id AS last_booking_id, "
                + "  wu.display_name AS worker_name, c.name AS trade_name, b.ends_at "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "JOIN users cu ON cu.id = lr.customer_id "
                + "JOIN users wu ON wu.id = q.worker_id "
                + "JOIN worker_profiles wp ON wp.user_id = wu.id "
                + "JOIN labour_categories c ON c.id = wp.primary_trade_id "
                + "LEFT JOIN customer_nudge_preferences pref ON pref.customer_id = lr.customer_id "
                + "WHERE b.status = 'COMPLETED' "
                + "AND cu.status = 'ACTIVE' AND wu.status = 'ACTIVE' "
                + "AND COALESCE(pref.rehire_nudges_opt_out, false) = false "
                + "AND NOT EXISTS ("
                + "  SELECT 1 FROM bookings b2 JOIN quotations q2 ON q2.id = b2.quotation_id "
                + "  JOIN labour_requirements lr2 ON lr2.id = q2.requirement_id "
                + "  WHERE lr2.customer_id = lr.customer_id AND q2.worker_id = q.worker_id "
                + "  AND (b2.ends_at > ? OR b2.status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS'))"
                + ") "
                + "ORDER BY lr.customer_id, q.worker_id, b.ends_at DESC LIMIT 100",
            Timestamp.from(cutoff));

    int sent = 0;
    for (var row : candidates) {
      UUID custId = (UUID) row.get("customer_id");
      UUID workerId = (UUID) row.get("worker_id");
      UUID lastBookingId = (UUID) row.get("last_booking_id");
      List<UUID> inserted =
          sql.queryForList(
              "INSERT INTO rehire_nudges(customer_id, worker_id, last_booking_id, nudge_type) "
                  + "VALUES (?, ?, ?, 'IDLE_90_DAYS') ON CONFLICT DO NOTHING RETURNING id",
              UUID.class,
              custId,
              workerId,
              lastBookingId);
      if (!inserted.isEmpty()) {
        String tradeName = String.valueOf(row.get("trade_name"));
        String workerName = String.valueOf(row.get("worker_name"));
        try {
          notifications.sendNotification(
              custId,
              "Rehire " + workerName + " in 1 Tap",
              "It's been 90 days since "
                  + tradeName
                  + " "
                  + workerName
                  + " worked for you. Book again with your 3% repeat rate!",
              "CREW_REHIRE_NUDGE",
              inserted.getFirst());
        } catch (Exception ignored) {
        }
        sent++;
      }
    }
    return sent;
  }

  private static String maskCustomerName(String fullName) {
    if (fullName == null || fullName.isBlank()) return "Customer";
    String[] parts = fullName.trim().split("\\s+");
    if (parts.length == 1) return parts[0];
    return parts[0] + " " + parts[1].charAt(0) + ".";
  }
}
