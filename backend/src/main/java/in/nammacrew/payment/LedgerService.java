package in.nammacrew.payment;

import in.nammacrew.payment.PaymentDTOs.LedgerEntryView;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Append-only double-entry ledger engine. Every transaction must balance SUM(DEBIT) == SUM(CREDIT)
 * in exact integer paise and is protected by PostgreSQL triggers against update/delete or drift.
 */
@Service
public class LedgerService {

  public record EntryLine(UUID accountId, String entryType, long amountPaise) {}

  private final JdbcTemplate sql;

  public LedgerService(JdbcTemplate sql) {
    this.sql = sql;
  }

  @Transactional
  public UUID getOrCreateAccount(String accountType, UUID bookingId, UUID ownerId) {
    List<UUID> existing =
        sql.queryForList(
            "SELECT id FROM ledger_accounts "
                + "WHERE account_type = ? "
                + "AND booking_id IS NOT DISTINCT FROM ? "
                + "AND owner_id IS NOT DISTINCT FROM ?",
            UUID.class,
            accountType,
            bookingId,
            ownerId);
    if (!existing.isEmpty()) {
      return existing.getFirst();
    }
    sql.update(
        "INSERT INTO ledger_accounts(account_type, booking_id, owner_id) "
            + "VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
        accountType,
        bookingId,
        ownerId);
    return sql.queryForObject(
        "SELECT id FROM ledger_accounts "
            + "WHERE account_type = ? "
            + "AND booking_id IS NOT DISTINCT FROM ? "
            + "AND owner_id IS NOT DISTINCT FROM ?",
        UUID.class,
        accountType,
        bookingId,
        ownerId);
  }

  /**
   * Records a balanced double-entry journal transaction idempotently. If {@code idempotencyKey}
   * already exists, returns the existing transaction UUID without duplicating entries.
   */
  @Transactional
  public UUID recordBalancedTransaction(
      UUID bookingId,
      UUID contractId,
      String idempotencyKey,
      String txType,
      UUID referenceId,
      String note,
      UUID actorId,
      List<EntryLine> lines) {
    if (lines == null || lines.size() < 2) {
      throw new IllegalArgumentException("Double-entry ledger transaction needs at least 2 lines.");
    }
    long debitTotal = 0L;
    long creditTotal = 0L;
    for (EntryLine line : lines) {
      if (line.amountPaise() <= 0) {
        throw new IllegalArgumentException("Ledger line amount must be strictly > 0.");
      }
      if ("DEBIT".equals(line.entryType())) {
        debitTotal = Math.addExact(debitTotal, line.amountPaise());
      } else if ("CREDIT".equals(line.entryType())) {
        creditTotal = Math.addExact(creditTotal, line.amountPaise());
      } else {
        throw new IllegalArgumentException("Invalid entry type: " + line.entryType());
      }
    }
    if (debitTotal <= 0 || debitTotal != creditTotal) {
      throw new IllegalStateException(
          "Unbalanced ledger transaction: debit=" + debitTotal + ", credit=" + creditTotal);
    }

    List<UUID> existing =
        sql.queryForList(
            "SELECT id FROM ledger_transactions WHERE idempotency_key = ?",
            UUID.class,
            idempotencyKey);
    if (!existing.isEmpty()) {
      return existing.getFirst();
    }

    UUID txId =
        sql.queryForObject(
            "INSERT INTO ledger_transactions(booking_id, contract_id, idempotency_key, tx_type, reference_id, note, created_by) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?) "
                + "ON CONFLICT (idempotency_key) DO NOTHING RETURNING id",
            UUID.class,
            bookingId,
            contractId,
            idempotencyKey,
            txType,
            referenceId,
            note,
            actorId);

    if (txId == null) {
      return sql.queryForObject(
          "SELECT id FROM ledger_transactions WHERE idempotency_key = ?",
          UUID.class,
          idempotencyKey);
    }

    for (EntryLine line : lines) {
      sql.update(
          "INSERT INTO ledger_entries(transaction_id, booking_id, account_id, entry_type, amount_paise) "
              + "VALUES (?, ?, ?, ?, ?)",
          txId,
          bookingId,
          line.accountId(),
          line.entryType(),
          line.amountPaise());
    }
    return txId;
  }

  public List<LedgerEntryView> listForBooking(UUID bookingId) {
    return sql.query(
        "SELECT le.id, le.transaction_id, lt.tx_type, la.account_type, le.entry_type, "
            + "le.amount_paise, lt.note, le.created_at "
            + "FROM ledger_entries le "
            + "JOIN ledger_transactions lt ON lt.id = le.transaction_id "
            + "JOIN ledger_accounts la ON la.id = le.account_id "
            + "WHERE le.booking_id = ? "
            + "ORDER BY le.created_at ASC, le.entry_type DESC",
        (rs, n) ->
            new LedgerEntryView(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("transaction_id")),
                rs.getString("tx_type"),
                rs.getString("account_type"),
                rs.getString("entry_type"),
                rs.getLong("amount_paise"),
                rs.getString("note"),
                rs.getTimestamp("created_at").toInstant()),
        bookingId);
  }
}
