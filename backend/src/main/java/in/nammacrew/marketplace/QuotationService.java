package in.nammacrew.marketplace;

import in.nammacrew.auth.AuthFailure;
import in.nammacrew.booking.BookingService;
import in.nammacrew.booking.BookingState;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.marketplace.QuotationDTOs.MemberSplitInput;
import in.nammacrew.marketplace.QuotationDTOs.QuoteMemberSplitView;
import in.nammacrew.marketplace.QuotationDTOs.QuoteView;
import in.nammacrew.marketplace.QuotationDTOs.SubmitQuoteRequest;
import in.nammacrew.notification.NotificationService;
import in.nammacrew.payment.PaymentMath;
import in.nammacrew.payment.PaymentMath.MemberAllocation;
import in.nammacrew.payment.PaymentMath.SplitSpec;
import in.nammacrew.payment.WageGuaranteeService;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class QuotationService {
  private final JdbcTemplate sql;
  private final BookingService bookings;
  private final ServiceCoverage coverage;
  private final NotificationService notifications;
  private final ObjectProvider<WageGuaranteeService> wageGuaranteeProvider;
  private final ObjectProvider<FeatureFlagsProperties> flagsProvider;

  private static final String VIEW =
      "SELECT q.*, b.id AS booking_id, b.status AS booking_status, u.display_name AS worker_name, "
          + "c.name AS primary_trade, lr.title AS req_title, wt.name AS team_name "
          + "FROM quotations q "
          + "LEFT JOIN bookings b ON b.quotation_id=q.id "
          + "JOIN labour_requirements lr ON q.requirement_id=lr.id "
          + "JOIN users u ON q.worker_id=u.id "
          + "JOIN worker_profiles wp ON wp.user_id=u.id "
          + "LEFT JOIN labour_categories c ON wp.primary_trade_id=c.id "
          + "LEFT JOIN worker_teams wt ON wt.id=q.team_id ";

  public QuotationService(
      JdbcTemplate sql,
      BookingService bookings,
      ServiceCoverage coverage,
      NotificationService notifications) {
    this(sql, bookings, coverage, notifications, null, null);
  }

  public QuotationService(
      JdbcTemplate sql,
      BookingService bookings,
      ServiceCoverage coverage,
      NotificationService notifications,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider) {
    this(sql, bookings, coverage, notifications, wageGuaranteeProvider, null);
  }

  @Autowired
  public QuotationService(
      JdbcTemplate sql,
      BookingService bookings,
      ServiceCoverage coverage,
      NotificationService notifications,
      ObjectProvider<WageGuaranteeService> wageGuaranteeProvider,
      ObjectProvider<FeatureFlagsProperties> flagsProvider) {
    this.sql = sql;
    this.bookings = bookings;
    this.coverage = coverage;
    this.notifications = notifications;
    this.wageGuaranteeProvider = wageGuaranteeProvider;
    this.flagsProvider = flagsProvider;
  }

  private boolean isCrewLeadEnabled() {
    FeatureFlagsProperties props = flagsProvider == null ? null : flagsProvider.getIfAvailable();
    return props != null && props.getFeatures().isCrewLeadEnabled();
  }

  private void validate(SubmitQuoteRequest req) {
    if (req == null
        || req.amount() == null
        || req.amount().signum() <= 0
        || req.amount().compareTo(new BigDecimal("9999999999.99")) > 0
        || req.amount().stripTrailingZeros().scale() > 2
        || req.pricingBasis() == null
        || !Set.of("FIXED_TOTAL", "PER_DAY", "PER_WORKER_PER_DAY").contains(req.pricingBasis())
        || req.startsAt() == null
        || req.durationDays() < 1
        || req.durationDays() > 3650
        || (req.workerNote() != null && req.workerNote().length() > 2000))
      throw new AuthFailure(
          400,
          "Provide a positive amount with at most two decimals, a valid pricing basis, start time and duration (1–3650 days); notes must be at most 2000 characters.");
  }

  private String lockRequirement(UUID id) {
    var states =
        sql.query(
            "SELECT status FROM labour_requirements WHERE id=? FOR UPDATE",
            (rs, n) -> rs.getString(1),
            id);
    if (states.isEmpty()) throw new AuthFailure(404, "Requirement not found.");
    return states.get(0);
  }

  private void open(String status) {
    if (!"OPEN".equals(status)) throw new AuthFailure(409, "Requirement is no longer open.");
  }

  private UUID ownedRequirement(UUID actor, UUID quote, boolean customer) {
    var ids =
        sql.query(
            "SELECT q.requirement_id FROM quotations q LEFT JOIN bookings b ON b.quotation_id=q.id JOIN labour_requirements lr ON lr.id=q.requirement_id WHERE q.id=? AND "
                + (customer ? "lr.customer_id" : "q.worker_id")
                + "=?",
            (rs, n) -> rs.getObject(1, UUID.class),
            quote,
            actor);
    if (ids.isEmpty()) throw new AuthFailure(404, "Quotation not found.");
    return ids.get(0);
  }

  private QuoteView view(UUID quote) {
    QuoteView base = sql.queryForObject(VIEW + "WHERE q.id=? FOR UPDATE OF q", this::map, quote);
    return attachSplits(base);
  }

  private QuoteView attachSplits(QuoteView q) {
    if (q == null || q.teamId() == null) {
      return q;
    }
    List<QuoteMemberSplitView> splits =
        sql.query(
            "SELECT qms.worker_id, u.display_name, qms.split_bps, qms.role_label "
                + "FROM quotation_member_splits qms JOIN users u ON u.id = qms.worker_id "
                + "WHERE qms.quotation_id = ? "
                + "ORDER BY (CASE WHEN qms.worker_id = ? THEN 0 ELSE 1 END), qms.split_bps DESC",
            (rs, n) ->
                new QuoteMemberSplitView(
                    UUID.fromString(rs.getString("worker_id")),
                    rs.getString("display_name"),
                    rs.getInt("split_bps"),
                    rs.getString("role_label")),
            q.id(),
            q.workerId());
    return new QuoteView(
        q.id(),
        q.requirementId(),
        q.workerId(),
        q.amount(),
        q.currency(),
        q.pricingBasis(),
        q.startsAt(),
        q.durationDays(),
        q.workerNote(),
        q.status(),
        q.createdAt(),
        q.workerName(),
        q.primaryTrade(),
        q.requirementTitle(),
        q.bookingId(),
        q.bookingStatus(),
        q.teamId(),
        q.teamName(),
        splits);
  }

  private QuoteView map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
    return new QuoteView(
        rs.getObject("id", UUID.class),
        rs.getObject("requirement_id", UUID.class),
        rs.getObject("worker_id", UUID.class),
        rs.getBigDecimal("amount"),
        rs.getString("currency"),
        rs.getString("pricing_basis"),
        rs.getTimestamp("starts_at").toInstant(),
        rs.getInt("duration_days"),
        rs.getString("worker_note"),
        rs.getString("status"),
        rs.getTimestamp("created_at").toInstant(),
        rs.getString("worker_name"),
        rs.getString("primary_trade"),
        rs.getString("req_title"),
        rs.getObject("booking_id", UUID.class),
        rs.getString("booking_status"),
        rs.getObject("team_id", UUID.class),
        rs.getString("team_name"),
        List.of());
  }

  private void submitted(QuoteView q) {
    if (!"SUBMITTED".equals(q.status()))
      throw new AuthFailure(409, "Quotation is no longer submitted.");
  }

  private List<MemberSplitInput> validateAndNormalizeCrewBid(
      UUID leadWorkerId, UUID teamId, List<MemberSplitInput> splits, Instant startsAt, int days) {
    if (!isCrewLeadEnabled()) {
      throw new AuthFailure(404, "Crew Lead (Mestri) team bidding is currently disabled.");
    }
    var teamRows =
        sql.queryForList("SELECT owner_id, active FROM worker_teams WHERE id = ?", teamId);
    if (teamRows.isEmpty() || !Boolean.TRUE.equals(teamRows.getFirst().get("active"))) {
      throw new AuthFailure(404, "Crew team not found.");
    }
    if (!leadWorkerId.equals(teamRows.getFirst().get("owner_id"))) {
      throw new AuthFailure(403, "Only the Crew Lead owner can bid on behalf of this team.");
    }
    if (splits == null || splits.size() < 2) {
      throw new AuthFailure(
          400, "Crew bids require at least 2 consented active team members with wage splits.");
    }
    List<SplitSpec> specs =
        splits.stream().map(s -> new SplitSpec(s.workerId(), s.splitBps())).toList();
    try {
      PaymentMath.validateCrewSplits(specs);
    } catch (IllegalArgumentException ex) {
      throw new AuthFailure(400, ex.getMessage());
    }

    Instant endsAt = startsAt.plus(days, ChronoUnit.DAYS);
    for (MemberSplitInput item : splits) {
      Boolean consentedMember =
          sql.queryForObject(
              "SELECT EXISTS("
                  + "SELECT 1 FROM team_memberships tm "
                  + "JOIN worker_profiles wp ON wp.user_id = tm.worker_id "
                  + "JOIN users u ON u.id = tm.worker_id "
                  + "WHERE tm.team_id = ? AND tm.worker_id = ? AND tm.status = 'ACTIVE' "
                  + "AND u.status = 'ACTIVE' AND u.onboarding_state = 'COMPLETED' "
                  + "AND wp.availability_status = 'AVAILABLE')",
              Boolean.class,
              teamId,
              item.workerId());
      if (!Boolean.TRUE.equals(consentedMember)) {
        throw new AuthFailure(
            403,
            "All selected crew members must have accepted team membership and be active & available.");
      }

      Boolean overlapping =
          sql.queryForObject(
              "SELECT EXISTS("
                  + "SELECT 1 FROM booking_workers busy "
                  + "WHERE busy.worker_id = ? AND busy.reserved = true "
                  + "AND busy.starts_at < ? AND busy.ends_at > ?)",
              Boolean.class,
              item.workerId(),
              Timestamp.from(endsAt),
              Timestamp.from(startsAt));
      if (Boolean.TRUE.equals(overlapping)) {
        throw new AuthFailure(
            409, "A crew member already has a conflicting booking during the quoted dates.");
      }
    }
    return splits;
  }

  @Transactional
  public UUID submitQuote(UUID worker, UUID requirement, SubmitQuoteRequest req) {
    validate(req);
    open(lockRequirement(requirement));
    coverage.requireQuotation(worker, requirement, req.startsAt(), req.durationDays());
    Boolean eligible =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_profiles wp JOIN users u ON u.id=wp.user_id JOIN labour_requirements lr ON lr.id=? WHERE wp.user_id=? AND u.status='ACTIVE' AND u.onboarding_state='COMPLETED' AND wp.primary_trade_id=lr.category_id AND wp.availability_status='AVAILABLE')",
            Boolean.class,
            requirement,
            worker);
    if (!Boolean.TRUE.equals(eligible))
      throw new AuthFailure(
          403, "A completed active and available worker profile in the required trade is needed.");

    List<MemberSplitInput> crewSplits = null;
    if (req.teamId() != null) {
      crewSplits =
          validateAndNormalizeCrewBid(
              worker, req.teamId(), req.memberSplits(), req.startsAt(), req.durationDays());
    }

    UUID quoteId =
        sql.queryForObject(
            "INSERT INTO quotations(requirement_id,worker_id,team_id,amount,pricing_basis,starts_at,duration_days,worker_note) VALUES (?,?,?,?,?,?,?,?) RETURNING id",
            UUID.class,
            requirement,
            worker,
            req.teamId(),
            req.amount(),
            req.pricingBasis(),
            Timestamp.from(req.startsAt()),
            req.durationDays(),
            req.workerNote());

    if (crewSplits != null) {
      for (MemberSplitInput split : crewSplits) {
        String roleLabel =
            split.roleLabel() == null || split.roleLabel().isBlank()
                ? (worker.equals(split.workerId()) ? "LEAD" : "HELPER")
                : split.roleLabel().trim().toUpperCase();
        sql.update(
            "INSERT INTO quotation_member_splits(quotation_id, worker_id, split_bps, role_label) VALUES (?, ?, ?, ?)",
            quoteId,
            split.workerId(),
            split.splitBps(),
            roleLabel);
      }
    }

    try {
      var reqInfo =
          sql.queryForMap(
              "SELECT customer_id, title FROM labour_requirements WHERE id=?", requirement);
      UUID customerId = (UUID) reqInfo.get("customer_id");
      String reqTitle = (String) reqInfo.get("title");
      String workerName =
          sql.queryForObject("SELECT display_name FROM users WHERE id=?", String.class, worker);
      String crewNote = crewSplits != null ? " (Crew of " + crewSplits.size() + " workers)" : "";
      notifications.sendNotification(
          customerId,
          "New Quote Received",
          (workerName != null ? workerName : "A worker")
              + " submitted a quote of ₹"
              + req.amount()
              + crewNote
              + " for '"
              + reqTitle
              + "'.",
          "QUOTE_RECEIVED",
          requirement);
    } catch (Exception ignored) {
    }
    return quoteId;
  }

  @Transactional
  public UUID acceptQuote(UUID customer, UUID quote) {
    UUID requirement = ownedRequirement(customer, quote, true);
    String status = lockRequirement(requirement);
    QuoteView q = view(quote);
    if ("ACCEPTED".equals(q.status()))
      return sql.queryForObject("SELECT id FROM bookings WHERE quotation_id=?", UUID.class, quote);
    open(status);
    submitted(q);

    if (q.teamId() != null) {
      List<UUID> sortedMembers =
          q.memberSplits().stream()
              .map(QuoteMemberSplitView::workerId)
              .sorted(Comparator.naturalOrder())
              .toList();
      for (UUID wid : sortedMembers) {
        coverage.lockWorker(wid);
      }
    } else {
      coverage.lockWorker(q.workerId());
    }

    Boolean eligible =
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM worker_profiles wp JOIN users u ON u.id=wp.user_id JOIN labour_requirements lr ON lr.id=? WHERE wp.user_id=? AND u.status='ACTIVE' AND u.onboarding_state='COMPLETED' AND wp.primary_trade_id=lr.category_id AND wp.availability_status='AVAILABLE')",
            Boolean.class,
            requirement,
            q.workerId());
    if (!Boolean.TRUE.equals(eligible))
      throw new AuthFailure(403, "The worker is no longer eligible for this requirement.");

    if (!q.startsAt().isAfter(Instant.now()))
      throw new AuthFailure(403, "The quoted start time has already passed.");
    coverage.requireQuotation(q.workerId(), requirement, q.startsAt(), q.durationDays());

    if (q.teamId() != null) {
      List<MemberSplitInput> asInputs =
          q.memberSplits().stream()
              .map(s -> new MemberSplitInput(s.workerId(), s.splitBps(), s.roleLabel()))
              .toList();
      validateAndNormalizeCrewBid(
          q.workerId(), q.teamId(), asInputs, q.startsAt(), q.durationDays());
    }

    sql.update("UPDATE quotations SET status='ACCEPTED' WHERE id=?", quote);
    var losingWorkers =
        sql.queryForList(
            "UPDATE quotations SET status='REJECTED' WHERE requirement_id=? AND status='SUBMITTED' AND id<>? RETURNING worker_id",
            UUID.class,
            requirement,
            quote);
    sql.update("UPDATE labour_requirements SET status='CLOSED' WHERE id=?", requirement);
    UUID booking =
        sql.queryForObject(
            "INSERT INTO bookings(quotation_id,amount,currency,pricing_basis,starts_at,ends_at) VALUES (?,?,?,?,?,?::timestamptz + (? * interval '24 hours')) RETURNING id",
            UUID.class,
            quote,
            q.amount(),
            q.currency(),
            q.pricingBasis(),
            Timestamp.from(q.startsAt()),
            Timestamp.from(q.startsAt()),
            q.durationDays());

    if (q.teamId() != null) {
      int memberCount = q.memberSplits().size();
      long unitPaise = PaymentMath.rupeesToPaise(q.amount());
      long totalGrossPaise =
          PaymentMath.computeGrossPaise(unitPaise, q.pricingBasis(), q.durationDays(), memberCount);
      List<SplitSpec> specs =
          q.memberSplits().stream().map(s -> new SplitSpec(s.workerId(), s.splitBps())).toList();
      List<MemberAllocation> allocs =
          PaymentMath.allocateByBps(totalGrossPaise, q.workerId(), specs);
      for (MemberAllocation alloc : allocs) {
        sql.update(
            "INSERT INTO booking_workers(booking_id,worker_id,starts_at,ends_at,reserved,split_bps,planned_amount_paise) "
                + "SELECT id,?,starts_at,ends_at,false,?,? FROM bookings WHERE id=?",
            alloc.workerId(),
            alloc.splitBps(),
            alloc.amountPaise(),
            booking);
      }
    } else {
      long unitPaise = PaymentMath.rupeesToPaise(q.amount());
      long grossPaise =
          PaymentMath.computeGrossPaise(unitPaise, q.pricingBasis(), q.durationDays(), 1);
      sql.update(
          "INSERT INTO booking_workers(booking_id,worker_id,starts_at,ends_at,reserved,split_bps,planned_amount_paise) SELECT id,?,starts_at,ends_at,false,10000,? FROM bookings WHERE id=?",
          q.workerId(),
          grossPaise,
          booking);
    }

    WageGuaranteeService wg =
        wageGuaranteeProvider == null ? null : wageGuaranteeProvider.getIfAvailable();
    boolean paymentGated = wg != null && wg.isEnabled();
    if (paymentGated) {
      wg.ensurePendingContract(booking);
    } else {
      bookings.transitionInternal(booking, BookingState.CONFIRMED);
    }
    for (UUID losingWorker : losingWorkers) {
      notifications.sendNotification(
          losingWorker,
          "Quote Not Selected",
          "Another quote for '" + q.requirementTitle() + "' was selected.",
          "QUOTE_REJECTED",
          requirement);
    }
    try {
      String acceptTitle = paymentGated ? "Quote Accepted — Awaiting Payment" : "Quote Accepted!";
      String acceptBody =
          paymentGated
              ? "Your quote of ₹"
                  + q.amount()
                  + " for '"
                  + q.requirementTitle()
                  + "' was accepted. Booking confirms once customer completes Wage Guarantee payment."
              : "Your quote of ₹"
                  + q.amount()
                  + " for '"
                  + q.requirementTitle()
                  + "' was accepted. Booking confirmed!";
      if (q.teamId() != null) {
        for (QuoteMemberSplitView member : q.memberSplits()) {
          String msg =
              member.workerId().equals(q.workerId())
                  ? acceptBody
                  : "Crew team booking confirmed under "
                      + q.workerName()
                      + " for '"
                      + q.requirementTitle()
                      + "' (your split: "
                      + (member.splitBps() / 100)
                      + "%).";
          notifications.sendNotification(
              member.workerId(), acceptTitle, msg, "QUOTE_ACCEPTED", booking);
        }
      } else {
        notifications.sendNotification(
            q.workerId(), acceptTitle, acceptBody, "QUOTE_ACCEPTED", booking);
      }
    } catch (Exception ignored) {
    }
    return booking;
  }

  @Transactional
  public void rejectQuote(UUID customer, UUID quote) {
    open(lockRequirement(ownedRequirement(customer, quote, true)));
    QuoteView q = view(quote);
    submitted(q);
    sql.update("UPDATE quotations SET status='REJECTED' WHERE id=?", quote);
    try {
      notifications.sendNotification(
          q.workerId(),
          "Quote Not Selected",
          "Your quote for '" + q.requirementTitle() + "' was not selected.",
          "QUOTE_REJECTED",
          q.requirementId());
    } catch (Exception ignored) {
    }
  }

  @Transactional
  public void withdrawQuote(UUID worker, UUID quote) {
    open(lockRequirement(ownedRequirement(worker, quote, false)));
    submitted(view(quote));
    sql.update("UPDATE quotations SET status='WITHDRAWN' WHERE id=?", quote);
  }

  @Transactional
  public void editQuote(UUID worker, UUID quote, SubmitQuoteRequest req) {
    validate(req);
    UUID requirement = ownedRequirement(worker, quote, false);
    open(lockRequirement(requirement));
    coverage.requireQuotation(worker, requirement, req.startsAt(), req.durationDays());
    submitted(view(quote));

    List<MemberSplitInput> crewSplits = null;
    if (req.teamId() != null) {
      crewSplits =
          validateAndNormalizeCrewBid(
              worker, req.teamId(), req.memberSplits(), req.startsAt(), req.durationDays());
    }

    sql.update(
        "UPDATE quotations SET team_id=?,amount=?,pricing_basis=?,starts_at=?,duration_days=?,worker_note=? WHERE id=?",
        req.teamId(),
        req.amount(),
        req.pricingBasis(),
        Timestamp.from(req.startsAt()),
        req.durationDays(),
        req.workerNote(),
        quote);

    sql.update("DELETE FROM quotation_member_splits WHERE quotation_id = ?", quote);
    if (crewSplits != null) {
      for (MemberSplitInput split : crewSplits) {
        String roleLabel =
            split.roleLabel() == null || split.roleLabel().isBlank()
                ? (worker.equals(split.workerId()) ? "LEAD" : "HELPER")
                : split.roleLabel().trim().toUpperCase();
        sql.update(
            "INSERT INTO quotation_member_splits(quotation_id, worker_id, split_bps, role_label) VALUES (?, ?, ?, ?)",
            quote,
            split.workerId(),
            split.splitBps(),
            roleLabel);
      }
    }
  }

  public List<QuoteView> getRequirementQuotes(UUID customer, UUID requirement) {
    if (!Boolean.TRUE.equals(
        sql.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM labour_requirements WHERE id=? AND customer_id=?)",
            Boolean.class,
            requirement,
            customer))) throw new AuthFailure(404, "Requirement not found.");
    return sql
        .query(VIEW + "WHERE q.requirement_id=? ORDER BY q.created_at DESC", this::map, requirement)
        .stream()
        .map(this::attachSplits)
        .toList();
  }

  public List<QuoteView> getMyQuotes(UUID worker) {
    return sql
        .query(VIEW + "WHERE q.worker_id=? ORDER BY q.created_at DESC", this::map, worker)
        .stream()
        .map(this::attachSplits)
        .toList();
  }
}
