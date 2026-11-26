package in.nammacrew.team;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.payment.PaymentMath;
import in.nammacrew.payment.PaymentMath.SplitSpec;
import in.nammacrew.team.TeamDTOs.*;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Phase 5 Crew Lead (Mestri) accounts & roster service: handles team creation, consented member
 * invites (INVITED -> ACTIVE / DECLINED), default bps split definitions, transparent helper ledger
 * visibility, and booking crew breakdowns.
 */
@Service
public class TeamService {

  private final JdbcTemplate sql;
  private final FeatureFlagsProperties flags;
  private final NotificationService notifications;

  public TeamService(
      JdbcTemplate sql, FeatureFlagsProperties flags, NotificationService notifications) {
    this.sql = sql;
    this.flags = flags;
    this.notifications = notifications;
  }

  public boolean isEnabled() {
    return flags.getFeatures().isCrewLeadEnabled();
  }

  private void requireEnabled() {
    if (!isEnabled()) {
      throw new AuthFailure(404, "Crew Lead (Mestri) teams feature is currently disabled.");
    }
  }

  @Transactional(readOnly = true)
  public TeamOverviewResponse getMyOverview(UUID callerId) {
    requireEnabled();
    boolean isLead =
        Boolean.TRUE.equals(
            sql.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id = ? AND role_code = 'CREW_LEAD')",
                Boolean.class,
                callerId));

    List<UUID> leadTeamIds =
        sql.queryForList(
            "SELECT id FROM worker_teams WHERE owner_id = ? AND active = true ORDER BY created_at DESC",
            UUID.class,
            callerId);
    List<TeamView> leadTeams = leadTeamIds.stream().map(this::loadTeamView).toList();

    List<UUID> memberTeamIds =
        sql.queryForList(
            "SELECT wt.id FROM worker_teams wt "
                + "JOIN team_memberships tm ON tm.team_id = wt.id "
                + "WHERE tm.worker_id = ? AND wt.owner_id <> ? AND wt.active = true AND tm.status = 'ACTIVE' "
                + "ORDER BY wt.created_at DESC",
            UUID.class,
            callerId,
            callerId);
    List<TeamView> memberTeams = memberTeamIds.stream().map(this::loadTeamView).toList();

    List<PendingTeamInviteView> invites =
        sql.query(
            "SELECT wt.id AS team_id, wt.name AS team_name, wt.owner_id AS lead_id, "
                + "u.display_name AS lead_name, tm.role_label, tm.default_split_bps, wt.city, tm.created_at "
                + "FROM team_memberships tm "
                + "JOIN worker_teams wt ON wt.id = tm.team_id "
                + "JOIN users u ON u.id = wt.owner_id "
                + "WHERE tm.worker_id = ? AND tm.status = 'INVITED' AND wt.active = true "
                + "ORDER BY tm.created_at DESC",
            (rs, n) ->
                new PendingTeamInviteView(
                    UUID.fromString(rs.getString("team_id")),
                    rs.getString("team_name"),
                    UUID.fromString(rs.getString("lead_id")),
                    rs.getString("lead_name"),
                    rs.getString("role_label"),
                    rs.getObject("default_split_bps") == null
                        ? null
                        : rs.getInt("default_split_bps"),
                    rs.getString("city"),
                    rs.getTimestamp("created_at").toInstant()),
            callerId);

    return new TeamOverviewResponse(
        isLead || !leadTeams.isEmpty(), leadTeams, memberTeams, invites);
  }

  @Transactional
  public TeamView createTeam(UUID ownerId, CreateTeamRequest req) {
    requireEnabled();
    if (req == null || req.name() == null || req.name().trim().length() < 2) {
      throw new IllegalArgumentException("Provide a crew team name (at least 2 characters).");
    }
    String teamName = req.name().trim();
    if (teamName.length() > 120) {
      teamName = teamName.substring(0, 120);
    }

    var wpRows =
        sql.queryForList(
            "SELECT wp.primary_trade_id, loc.city, loc.district, loc.state_code "
                + "FROM worker_profiles wp "
                + "JOIN users u ON u.id = wp.user_id "
                + "LEFT JOIN LATERAL (SELECT city, district, state_code FROM worker_service_locations l WHERE l.worker_id = wp.user_id ORDER BY l.updated_at DESC LIMIT 1) loc ON true "
                + "WHERE wp.user_id = ? AND u.status = 'ACTIVE' AND u.onboarding_state = 'COMPLETED'",
            ownerId);
    if (wpRows.isEmpty()) {
      throw new AuthFailure(403, "Complete active worker onboarding before creating a Crew Team.");
    }
    var wp = wpRows.getFirst();
    UUID tradeId =
        req.primaryTradeId() != null ? req.primaryTradeId() : (UUID) wp.get("primary_trade_id");
    String city =
        req.city() != null && !req.city().isBlank() ? req.city().trim() : (String) wp.get("city");
    String district =
        req.district() != null && !req.district().isBlank()
            ? req.district().trim()
            : (String) wp.get("district");
    String stateCode =
        req.stateCode() != null && !req.stateCode().isBlank()
            ? req.stateCode().trim()
            : (String) wp.get("state_code");

    sql.update(
        "INSERT INTO user_roles(user_id, role_code) VALUES (?, 'CREW_LEAD') ON CONFLICT DO NOTHING",
        ownerId);

    UUID teamId =
        sql.queryForObject(
            "INSERT INTO worker_teams(name, owner_id, primary_trade_id, city, district, state_code, active) "
                + "VALUES (?, ?, ?, ?, ?, ?, true) RETURNING id",
            UUID.class,
            teamName,
            ownerId,
            tradeId,
            city,
            district,
            stateCode);

    sql.update(
        "INSERT INTO team_memberships(team_id, worker_id, status, role_label, default_split_bps, invited_by, responded_at) "
            + "VALUES (?, ?, 'ACTIVE', 'LEAD', 10000, ?, now())",
        teamId,
        ownerId,
        ownerId);

    return loadTeamView(teamId);
  }

  @Transactional
  public TeamView inviteMember(UUID callerId, UUID teamId, InviteMemberRequest req) {
    requireEnabled();
    var team = lockOwnedTeam(callerId, teamId);
    if (req == null || ((req.phone() == null || req.phone().isBlank()) && req.workerId() == null)) {
      throw new IllegalArgumentException("Provide the helper worker's phone number or ID.");
    }

    UUID targetWorkerId;
    if (req.workerId() != null) {
      targetWorkerId = req.workerId();
    } else {
      String cleanPhone = normalizeIndianPhone(req.phone());
      List<UUID> matched =
          sql.queryForList("SELECT id FROM users WHERE phone = ?", UUID.class, cleanPhone);
      if (matched.isEmpty()) {
        throw new AuthFailure(
            404, "No Labourly worker account found for phone number " + cleanPhone + ".");
      }
      targetWorkerId = matched.getFirst();
    }

    if (callerId.equals(targetWorkerId)) {
      throw new IllegalArgumentException("You are already the Crew Lead on this team.");
    }

    Boolean eligibleWorker =
        sql.queryForObject(
            "SELECT EXISTS("
                + "SELECT 1 FROM worker_profiles wp JOIN users u ON u.id = wp.user_id "
                + "WHERE wp.user_id = ? AND u.status = 'ACTIVE' AND u.onboarding_state = 'COMPLETED')",
            Boolean.class,
            targetWorkerId);
    if (!Boolean.TRUE.equals(eligibleWorker)) {
      throw new AuthFailure(
          409, "Target user must have a completed active Worker account before joining a crew.");
    }

    String roleLabel =
        req.roleLabel() == null || req.roleLabel().isBlank()
            ? "HELPER"
            : req.roleLabel().trim().toUpperCase();
    if (roleLabel.length() > 40) {
      roleLabel = roleLabel.substring(0, 40);
    }

    Integer splitBps = req.defaultSplitBps();
    if (splitBps != null && (splitBps < 1 || splitBps > 9999)) {
      throw new IllegalArgumentException("Proposed split must be between 1 and 9999 bps.");
    }

    sql.update(
        "INSERT INTO team_memberships(team_id, worker_id, status, role_label, default_split_bps, invited_by, responded_at) "
            + "VALUES (?, ?, 'INVITED', ?, ?, ?, NULL) "
            + "ON CONFLICT (team_id, worker_id) DO UPDATE SET "
            + "status = CASE WHEN team_memberships.status = 'ACTIVE' THEN 'ACTIVE' ELSE 'INVITED' END, "
            + "role_label = EXCLUDED.role_label, "
            + "default_split_bps = COALESCE(EXCLUDED.default_split_bps, team_memberships.default_split_bps), "
            + "invited_by = EXCLUDED.invited_by, "
            + "responded_at = CASE WHEN team_memberships.status = 'ACTIVE' THEN team_memberships.responded_at ELSE NULL END",
        teamId,
        targetWorkerId,
        roleLabel,
        splitBps,
        callerId);

    notifySafe(
        targetWorkerId,
        "Crew Team Invitation",
        team.name() + " invited you to join their Mestri work crew as " + roleLabel + ".",
        "CREW_TEAM_INVITE",
        teamId);

    return loadTeamView(teamId);
  }

  @Transactional
  public TeamOverviewResponse respondToInvite(UUID workerId, UUID teamId, String decision) {
    requireEnabled();
    if (decision == null || !Set.of("ACCEPT", "DECLINE").contains(decision.trim().toUpperCase())) {
      throw new IllegalArgumentException("Decision must be ACCEPT or DECLINE.");
    }
    String norm = decision.trim().toUpperCase();
    String nextStatus = "ACCEPT".equals(norm) ? "ACTIVE" : "DECLINED";

    var rows =
        sql.queryForList(
            "SELECT tm.status, wt.owner_id, wt.name FROM team_memberships tm "
                + "JOIN worker_teams wt ON wt.id = tm.team_id "
                + "WHERE tm.team_id = ? AND tm.worker_id = ? FOR UPDATE OF tm",
            teamId,
            workerId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Team invitation not found.");
    }
    String current = String.valueOf(rows.getFirst().get("status"));
    if (!"INVITED".equals(current)) {
      throw new AuthFailure(409, "Invitation was already responded to (" + current + ").");
    }

    sql.update(
        "UPDATE team_memberships SET status = ?, responded_at = now() WHERE team_id = ? AND worker_id = ?",
        nextStatus,
        teamId,
        workerId);

    if ("ACTIVE".equals(nextStatus)) {
      rebalanceDefaultSplits(teamId, (UUID) rows.getFirst().get("owner_id"));
    }

    UUID leadId = (UUID) rows.getFirst().get("owner_id");
    String teamName = String.valueOf(rows.getFirst().get("name"));
    String helperName =
        sql.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, workerId);
    notifySafe(
        leadId,
        "ACCEPT".equals(norm) ? "Crew Member Joined" : "Crew Invite Declined",
        (helperName != null ? helperName : "Helper")
            + ("ACCEPT".equals(norm) ? " accepted" : " declined")
            + " your invitation to join '"
            + teamName
            + "'.",
        "CREW_TEAM_INVITE",
        teamId);

    return getMyOverview(workerId);
  }

  @Transactional
  public TeamView removeMember(UUID callerId, UUID teamId, UUID targetWorkerId) {
    requireEnabled();
    var team =
        sql.queryForList(
            "SELECT id, owner_id FROM worker_teams WHERE id = ? AND active = true FOR UPDATE",
            teamId);
    if (team.isEmpty()) {
      throw new AuthFailure(404, "Crew team not found.");
    }
    UUID ownerId = (UUID) team.getFirst().get("owner_id");
    if (!callerId.equals(ownerId) && !callerId.equals(targetWorkerId)) {
      throw new AuthFailure(
          403, "Only the Crew Lead or the member themselves can remove this member.");
    }
    if (ownerId.equals(targetWorkerId)) {
      throw new AuthFailure(409, "The Crew Lead cannot be removed from their own team.");
    }
    int updated =
        sql.update(
            "UPDATE team_memberships SET status = 'REMOVED', responded_at = now() "
                + "WHERE team_id = ? AND worker_id = ? AND status IN ('INVITED', 'ACTIVE')",
            teamId,
            targetWorkerId);
    if (updated == 0) {
      throw new AuthFailure(404, "Active or pending team member not found.");
    }
    rebalanceDefaultSplits(teamId, ownerId);
    return loadTeamView(teamId);
  }

  @Transactional
  public TeamView updateDefaultSplits(UUID callerId, UUID teamId, UpdateTeamSplitsRequest req) {
    requireEnabled();
    lockOwnedTeam(callerId, teamId);
    if (req == null || req.splits() == null) {
      throw new IllegalArgumentException("Provide member splits summing to 10000 bps.");
    }
    List<UUID> activeWorkers =
        sql.queryForList(
            "SELECT worker_id FROM team_memberships WHERE team_id = ? AND status = 'ACTIVE'",
            UUID.class,
            teamId);
    List<SplitSpec> specs =
        req.splits().stream().map(s -> new SplitSpec(s.workerId(), s.splitBps())).toList();
    PaymentMath.validateCrewSplits(specs);
    if (specs.size() != activeWorkers.size()
        || !Set.copyOf(specs.stream().map(SplitSpec::workerId).toList())
            .equals(Set.copyOf(activeWorkers))) {
      throw new AuthFailure(
          400,
          "Splits must cover every ACTIVE consented team member and no invited/removed members.");
    }
    for (SplitSpec spec : specs) {
      sql.update(
          "UPDATE team_memberships SET default_split_bps = ? WHERE team_id = ? AND worker_id = ?",
          spec.splitBps(),
          teamId,
          spec.workerId());
    }
    return loadTeamView(teamId);
  }

  @Transactional(readOnly = true)
  public MemberEarningsResponse getMyCrewEarnings(UUID workerId) {
    requireEnabled();
    List<CrewSplitLedgerItemView> splits =
        sql.query(
            "SELECT cls.id, cls.booking_id, lr.title AS req_title, wt.name AS team_name, "
                + "wt.owner_id AS lead_id, lead_u.display_name AS lead_name, "
                + "cls.split_bps, cls.gross_share_paise, cls.fee_share_paise, cls.net_share_paise, "
                + "bal.work_date::text AS work_date, pt.trigger_type, pt.status, cls.created_at "
                + "FROM crew_ledger_splits cls "
                + "JOIN payout_transfers pt ON pt.id = cls.payout_transfer_id "
                + "JOIN bookings b ON b.id = cls.booking_id "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "JOIN worker_teams wt ON wt.id = q.team_id "
                + "JOIN users lead_u ON lead_u.id = wt.owner_id "
                + "LEFT JOIN booking_attendance_logs bal ON bal.id = cls.attendance_log_id "
                + "WHERE cls.worker_id = ? "
                + "ORDER BY cls.created_at DESC LIMIT 100",
            (rs, n) ->
                new CrewSplitLedgerItemView(
                    UUID.fromString(rs.getString("id")),
                    UUID.fromString(rs.getString("booking_id")),
                    rs.getString("req_title"),
                    rs.getString("team_name"),
                    UUID.fromString(rs.getString("lead_id")),
                    rs.getString("lead_name"),
                    rs.getInt("split_bps"),
                    rs.getLong("gross_share_paise"),
                    rs.getLong("fee_share_paise"),
                    rs.getLong("net_share_paise"),
                    rs.getString("work_date"),
                    rs.getString("trigger_type"),
                    rs.getString("status"),
                    rs.getTimestamp("created_at").toInstant()),
            workerId);

    Long plannedSum =
        sql.queryForObject(
            "SELECT COALESCE(SUM(bw.planned_amount_paise), 0) "
                + "FROM booking_workers bw "
                + "JOIN bookings b ON b.id = bw.booking_id "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "WHERE bw.worker_id = ? AND q.team_id IS NOT NULL AND b.status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED')",
            Long.class,
            workerId);

    long relGross = 0L;
    long relFee = 0L;
    long relNet = 0L;
    for (CrewSplitLedgerItemView item : splits) {
      if (!"FAILED".equals(item.status())) {
        relGross += item.grossSharePaise();
        relFee += item.feeSharePaise();
        relNet += item.netSharePaise();
      }
    }
    return new MemberEarningsResponse(
        plannedSum == null ? 0L : plannedSum, relGross, relFee, relNet, splits);
  }

  @Transactional(readOnly = true)
  public BookingCrewBreakdownView getBookingCrewBreakdown(UUID callerId, UUID bookingId) {
    requireEnabled();
    var bookingRows =
        sql.queryForList(
            "SELECT b.id, q.team_id, wt.name AS team_name, q.worker_id AS lead_id, "
                + "lead_u.display_name AS lead_name, lr.customer_id, b.amount, b.pricing_basis, "
                + "q.duration_days, bpc.customer_payable_paise "
                + "FROM bookings b "
                + "JOIN quotations q ON q.id = b.quotation_id "
                + "JOIN labour_requirements lr ON lr.id = q.requirement_id "
                + "LEFT JOIN worker_teams wt ON wt.id = q.team_id "
                + "JOIN users lead_u ON lead_u.id = q.worker_id "
                + "LEFT JOIN booking_payment_contracts bpc ON bpc.booking_id = b.id "
                + "WHERE b.id = ?",
            bookingId);
    if (bookingRows.isEmpty()) {
      throw new AuthFailure(404, "Booking not found.");
    }
    var row = bookingRows.getFirst();
    UUID customerId = (UUID) row.get("customer_id");
    UUID leadId = (UUID) row.get("lead_id");
    Boolean isMember =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM booking_workers WHERE booking_id = ? AND worker_id = ?)",
            Boolean.class,
            bookingId,
            callerId);
    if (!callerId.equals(customerId)
        && !callerId.equals(leadId)
        && !Boolean.TRUE.equals(isMember)) {
      throw new AuthFailure(403, "You are not authorized to inspect this booking's crew split.");
    }
    UUID teamId = (UUID) row.get("team_id");
    if (teamId == null) {
      throw new AuthFailure(404, "This booking is not a Crew Lead team booking.");
    }

    var bwRows =
        sql.queryForList(
            "SELECT bw.worker_id, u.display_name, bw.split_bps, bw.planned_amount_paise, "
                + "COALESCE(tm.role_label, CASE WHEN bw.worker_id = ? THEN 'LEAD' ELSE 'HELPER' END) AS role_label "
                + "FROM booking_workers bw "
                + "JOIN users u ON u.id = bw.worker_id "
                + "LEFT JOIN team_memberships tm ON tm.team_id = ? AND tm.worker_id = bw.worker_id "
                + "WHERE bw.booking_id = ? "
                + "ORDER BY (CASE WHEN bw.worker_id = ? THEN 0 ELSE 1 END), bw.split_bps DESC",
            leadId,
            teamId,
            bookingId,
            leadId);

    long contractPayable =
        row.get("customer_payable_paise") != null
            ? ((Number) row.get("customer_payable_paise")).longValue()
            : PaymentMath.computeGrossPaise(
                PaymentMath.rupeesToPaise((java.math.BigDecimal) row.get("amount")),
                String.valueOf(row.get("pricing_basis")),
                ((Number) row.get("duration_days")).intValue(),
                Math.max(1, bwRows.size()));

    long totalReleasedNet = 0L;
    List<CrewBookingSplitMemberView> members = new ArrayList<>();
    for (var bw : bwRows) {
      UUID wid = (UUID) bw.get("worker_id");
      int bps = ((Number) bw.get("split_bps")).intValue();
      long planned =
          bw.get("planned_amount_paise") != null
              ? ((Number) bw.get("planned_amount_paise")).longValue()
              : PaymentMath.applyBpsHalfUp(contractPayable, bps);
      var splitAgg =
          sql.queryForMap(
              "SELECT COALESCE(SUM(gross_share_paise), 0) AS g, "
                  + "COALESCE(SUM(fee_share_paise), 0) AS f, "
                  + "COALESCE(SUM(net_share_paise), 0) AS n "
                  + "FROM crew_ledger_splits WHERE booking_id = ? AND worker_id = ?",
              bookingId,
              wid);
      Integer attDays =
          sql.queryForObject(
              "SELECT COUNT(*) FROM booking_attendance_logs "
                  + "WHERE booking_id = ? AND worker_id = ? AND status IN ('PRESENT', 'HALF_DAY')",
              Integer.class,
              bookingId,
              wid);
      long relG = ((Number) splitAgg.get("g")).longValue();
      long relF = ((Number) splitAgg.get("f")).longValue();
      long relN = ((Number) splitAgg.get("n")).longValue();
      totalReleasedNet += relN;
      members.add(
          new CrewBookingSplitMemberView(
              wid,
              String.valueOf(bw.get("display_name")),
              String.valueOf(bw.get("role_label")),
              bps,
              planned,
              relG,
              relF,
              relN,
              attDays == null ? 0 : attDays));
    }

    return new BookingCrewBreakdownView(
        bookingId,
        teamId,
        String.valueOf(row.get("team_name")),
        leadId,
        String.valueOf(row.get("lead_name")),
        contractPayable,
        totalReleasedNet,
        members);
  }

  private void rebalanceDefaultSplits(UUID teamId, UUID ownerId) {
    List<UUID> active =
        sql.queryForList(
            "SELECT worker_id FROM team_memberships WHERE team_id = ? AND status = 'ACTIVE' "
                + "ORDER BY (CASE WHEN worker_id = ? THEN 0 ELSE 1 END), created_at ASC",
            UUID.class,
            teamId,
            ownerId);
    if (active.isEmpty()) return;
    int base = 10_000 / active.size();
    int remainder = 10_000 - base * active.size();
    for (int i = 0; i < active.size(); i++) {
      int bps = base + (i == 0 ? remainder : 0);
      sql.update(
          "UPDATE team_memberships SET default_split_bps = ? WHERE team_id = ? AND worker_id = ?",
          bps,
          teamId,
          active.get(i));
    }
  }

  private TeamRow lockOwnedTeam(UUID callerId, UUID teamId) {
    var rows =
        sql.queryForList(
            "SELECT id, name, owner_id, active FROM worker_teams WHERE id = ? FOR UPDATE", teamId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Crew team not found.");
    }
    var r = rows.getFirst();
    if (!callerId.equals(r.get("owner_id"))) {
      throw new AuthFailure(403, "Only the Crew Lead owner can manage this team.");
    }
    if (!Boolean.TRUE.equals(r.get("active"))) {
      throw new AuthFailure(409, "Crew team is inactive.");
    }
    return new TeamRow((UUID) r.get("id"), String.valueOf(r.get("name")), (UUID) r.get("owner_id"));
  }

  private TeamView loadTeamView(UUID teamId) {
    var rows =
        sql.queryForList(
            "SELECT wt.id, wt.name, wt.owner_id, u.display_name AS owner_name, wt.active, "
                + "wt.primary_trade_id, lc.name AS trade_name, wt.city, wt.district, wt.state_code, wt.created_at "
                + "FROM worker_teams wt "
                + "JOIN users u ON u.id = wt.owner_id "
                + "LEFT JOIN labour_categories lc ON lc.id = wt.primary_trade_id "
                + "WHERE wt.id = ?",
            teamId);
    if (rows.isEmpty()) {
      throw new AuthFailure(404, "Crew team not found.");
    }
    var r = rows.getFirst();
    UUID ownerId = (UUID) r.get("owner_id");
    List<TeamMemberView> members =
        sql.query(
            "SELECT tm.worker_id, u.display_name, u.phone, tm.status, tm.role_label, "
                + "tm.default_split_bps, wps.tier, (wp.availability_status = 'AVAILABLE' AND u.status = 'ACTIVE') AS available_now, "
                + "tm.responded_at, tm.created_at "
                + "FROM team_memberships tm "
                + "JOIN users u ON u.id = tm.worker_id "
                + "JOIN worker_profiles wp ON wp.user_id = tm.worker_id "
                + "LEFT JOIN worker_passport_snapshots wps ON wps.worker_id = tm.worker_id "
                + "WHERE tm.team_id = ? AND tm.status <> 'REMOVED' "
                + "ORDER BY (CASE WHEN tm.worker_id = ? THEN 0 ELSE 1 END), "
                + "(CASE WHEN tm.status = 'ACTIVE' THEN 0 ELSE 1 END), tm.created_at ASC",
            (rs, n) -> {
              Timestamp resp = rs.getTimestamp("responded_at");
              return new TeamMemberView(
                  UUID.fromString(rs.getString("worker_id")),
                  rs.getString("display_name"),
                  maskPhone(rs.getString("phone")),
                  rs.getString("status"),
                  rs.getString("role_label"),
                  rs.getObject("default_split_bps") == null ? null : rs.getInt("default_split_bps"),
                  rs.getString("tier"),
                  rs.getBoolean("available_now"),
                  resp == null ? null : resp.toInstant(),
                  rs.getTimestamp("created_at").toInstant());
            },
            teamId,
            ownerId);
    int activeCnt = (int) members.stream().filter(m -> "ACTIVE".equals(m.status())).count();
    return new TeamView(
        teamId,
        String.valueOf(r.get("name")),
        ownerId,
        String.valueOf(r.get("owner_name")),
        Boolean.TRUE.equals(r.get("active")),
        (UUID) r.get("primary_trade_id"),
        (String) r.get("trade_name"),
        (String) r.get("city"),
        (String) r.get("district"),
        (String) r.get("state_code"),
        activeCnt,
        ((Timestamp) r.get("created_at")).toInstant(),
        members);
  }

  private record TeamRow(UUID id, String name, UUID ownerId) {}

  private static String normalizeIndianPhone(String raw) {
    String stripped = raw.replaceAll("[\\s\\-()]", "");
    if (stripped.matches("[6-9][0-9]{9}")) {
      return "+91" + stripped;
    }
    if (stripped.matches("\\+[1-9][0-9]{7,14}")) {
      return stripped;
    }
    throw new IllegalArgumentException(
        "Provide a valid 10-digit Indian mobile number or E.164 phone number.");
  }

  private static String maskPhone(String phone) {
    if (phone == null || phone.length() < 4) return "****";
    return "******" + phone.substring(phone.length() - 4);
  }

  private void notifySafe(UUID recipientId, String title, String body, String type, UUID refId) {
    try {
      notifications.sendNotification(recipientId, title, body, type, refId);
    } catch (Exception ignored) {
    }
  }
}
