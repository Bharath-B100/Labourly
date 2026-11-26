package in.nammacrew.user;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WorkerAvailabilityService {

  private final JdbcTemplate sql;

  public record BusyDateSlot(UUID id, String date, boolean available) {}

  public WorkerAvailabilityService(JdbcTemplate sql) {
    this.sql = sql;
  }

  public List<BusyDateSlot> getUpcomingBlockedDates(UUID workerId) {
    Instant todayStart = LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC);
    return sql.query(
        "SELECT id, starts_at, available FROM worker_availability "
            + "WHERE worker_id = ? AND available = false AND ends_at > ? "
            + "ORDER BY starts_at ASC LIMIT 60",
        (rs, n) -> {
          LocalDate date =
              rs.getTimestamp("starts_at").toInstant().atOffset(ZoneOffset.UTC).toLocalDate();
          return new BusyDateSlot(
              UUID.fromString(rs.getString("id")), date.toString(), rs.getBoolean("available"));
        },
        workerId,
        Timestamp.from(todayStart));
  }

  @Transactional
  public List<BusyDateSlot> setDateAvailability(UUID workerId, String dateIso, boolean available) {
    LocalDate date;
    try {
      date = LocalDate.parse(dateIso);
    } catch (Exception e) {
      throw new IllegalArgumentException("Date must be in YYYY-MM-DD format.");
    }
    Instant start = date.atStartOfDay().toInstant(ZoneOffset.UTC);
    Instant end = date.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);

    // Clear any overlapping window on this day cleanly before applying toggle
    sql.update(
        "DELETE FROM worker_availability WHERE worker_id = ? "
            + "AND tstzrange(starts_at, ends_at, '[)') && tstzrange(?, ?, '[)')",
        workerId,
        Timestamp.from(start),
        Timestamp.from(end));

    if (!available) {
      sql.update(
          "INSERT INTO worker_availability(worker_id, starts_at, ends_at, available) VALUES (?, ?, ?, false)",
          workerId,
          Timestamp.from(start),
          Timestamp.from(end));
    }

    return getUpcomingBlockedDates(workerId);
  }
}
