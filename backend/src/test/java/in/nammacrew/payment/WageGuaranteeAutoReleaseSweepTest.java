package in.nammacrew.payment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.booking.BookingService;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.notification.NotificationService;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

class WageGuaranteeAutoReleaseSweepTest {

  @Test
  @SuppressWarnings("unchecked")
  void runAutoReleaseSweepRunsInTransactionAndDoesNotCountDisputedSkip() throws Exception {
    JdbcTemplate sql = mock(JdbcTemplate.class);
    FeatureFlagsProperties flags = new FeatureFlagsProperties();
    flags.getFeatures().setWageGuaranteeEnabled(true);

    PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
    TransactionStatus txStatus = mock(TransactionStatus.class);
    when(txManager.getTransaction(any(TransactionDefinition.class))).thenReturn(txStatus);

    ObjectProvider<ObjectMapper> mapperProvider = mock(ObjectProvider.class);
    when(mapperProvider.getIfAvailable(any())).thenReturn(new ObjectMapper());

    WageGuaranteeService service =
        new WageGuaranteeService(
            sql,
            flags,
            mock(RazorpayGatewayService.class),
            mock(LedgerService.class),
            mock(BookingService.class),
            mock(NotificationService.class),
            txManager,
            mapperProvider);

    UUID bookingId = UUID.randomUUID();
    UUID contractId = UUID.randomUUID();
    UUID customerId = UUID.randomUUID();
    UUID workerId = UUID.randomUUID();
    UUID logId = UUID.randomUUID();

    when(sql.query(anyString(), any(RowMapper.class))).thenReturn(List.of());
    when(sql.queryForList(anyString(), any(Timestamp.class)))
        .thenReturn(
            List.of(Map.of("log_id", logId, "booking_id", bookingId, "marked_by", workerId)));
    when(sql.queryForList(
            eq("SELECT id FROM booking_payment_contracts WHERE booking_id = ?"),
            eq(UUID.class),
            eq(bookingId)))
        .thenReturn(List.of(contractId));

    ResultSet rs = mock(ResultSet.class);
    when(rs.getString("id")).thenReturn(contractId.toString());
    when(rs.getString("booking_id")).thenReturn(bookingId.toString());
    when(rs.getString("customer_id")).thenReturn(customerId.toString());
    when(rs.getString("worker_id")).thenReturn(workerId.toString());
    when(rs.getString("pricing_basis")).thenReturn("PER_DAY");
    when(rs.getInt("duration_days")).thenReturn(2);
    when(rs.getInt("worker_count")).thenReturn(1);
    when(rs.getLong("quoted_unit_paise")).thenReturn(100_000L);
    when(rs.getLong("gross_amount_paise")).thenReturn(200_000L);
    when(rs.getLong("customer_payable_paise")).thenReturn(200_000L);
    when(rs.getInt("platform_fee_bps")).thenReturn(500);
    when(rs.getString("fee_mode")).thenReturn("DEDUCT_FROM_WORKER");
    when(rs.getLong("platform_fee_total_paise")).thenReturn(10_000L);
    when(rs.getLong("net_worker_total_paise")).thenReturn(190_000L);
    when(rs.getLong("funded_paise")).thenReturn(200_000L);
    when(rs.getLong("released_gross_paise")).thenReturn(100_000L);
    when(rs.getLong("released_fee_paise")).thenReturn(5_000L);
    when(rs.getLong("released_worker_paise")).thenReturn(95_000L);
    when(rs.getLong("refunded_paise")).thenReturn(0L);
    when(rs.getBoolean("is_repeat_pair")).thenReturn(false);
    when(rs.getString("state")).thenReturn("DISPUTED");
    when(rs.getTimestamp("payment_due_at")).thenReturn(Timestamp.from(Instant.now()));
    when(rs.getString("team_id")).thenReturn(null);

    when(sql.query(
            eq("SELECT * FROM booking_payment_contracts WHERE booking_id = ? FOR UPDATE"),
            any(RowMapper.class),
            eq(bookingId)))
        .thenAnswer(
            inv -> {
              RowMapper<Object> rm = inv.getArgument(1);
              return List.of(rm.mapRow(rs, 0));
            });

    int swept = service.runAutoReleaseSweep();

    assertEquals(0, swept);
    verify(txManager, times(1)).getTransaction(any(TransactionDefinition.class));
    verify(txManager, times(1)).commit(txStatus);
  }
}
