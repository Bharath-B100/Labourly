package in.nammacrew.marketplace;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import in.nammacrew.auth.AuthFailure;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class MarketplaceCitySearchTest {
  private final JdbcTemplate sql = mock(JdbcTemplate.class);
  private final MarketplaceDiscoveryService service = new MarketplaceDiscoveryService(sql);

  @Test
  void cityIdWithoutCoordinatesResolvesCanonicalCoordinatesFromDatabase() {
    when(sql.queryForList("SELECT * FROM location_cities WHERE id=?", "1264527"))
        .thenReturn(
            List.of(
                Map.of(
                    "id",
                    "1264527",
                    "state_id",
                    "lgd:33",
                    "latitude",
                    13.08784,
                    "longitude",
                    80.27847)));
    when(sql.queryForObject(anyString(), eq(Integer.class), any(Object[].class))).thenReturn(0);
    when(sql.query(anyString(), any(RowMapper.class), any(Object[].class))).thenReturn(List.of());

    var result = service.searchWorkers(null, "ALL", null, null, 15.0, 0, 6, "1264527", false);

    assertEquals(0, result.total());
    verify(sql, times(1)).queryForList("SELECT * FROM location_cities WHERE id=?", "1264527");
    verify(sql)
        .queryForObject(
            anyString(),
            eq(Integer.class),
            eq(80.27847),
            eq(13.08784),
            eq("lgd:33"),
            eq("1264527"));
  }

  @Test
  void unknownCityIdFailsWithBadRequest() {
    when(sql.queryForList("SELECT * FROM location_cities WHERE id=?", "does-not-exist"))
        .thenReturn(List.of());

    var failure =
        assertThrows(
            AuthFailure.class,
            () ->
                service.searchWorkers(
                    null, "ALL", null, null, 15.0, 0, 6, "does-not-exist", false));
    assertEquals(400, failure.status());
    assertEquals("Unknown search city.", failure.getMessage());
  }

  @Test
  void mismatchedCityCoordinatesFailWithBadRequest() {
    when(sql.queryForList("SELECT * FROM location_cities WHERE id=?", "1264527"))
        .thenReturn(
            List.of(
                Map.of(
                    "id",
                    "1264527",
                    "state_id",
                    "lgd:33",
                    "latitude",
                    13.08784,
                    "longitude",
                    80.27847)));

    var failure =
        assertThrows(
            AuthFailure.class,
            () ->
                service.searchWorkers(
                    null, "ALL", 11.00555, 76.96612, 15.0, 0, 6, "1264527", false));
    assertEquals(400, failure.status());
    assertEquals("Search city and coordinates disagree.", failure.getMessage());
  }

  @Test
  void partialCoordinatesFailWithBadRequest() {
    var failure =
        assertThrows(
            AuthFailure.class,
            () -> service.searchWorkers(null, "ALL", 13.08784, null, 15.0, 0, 6, null, false));
    assertEquals(400, failure.status());
    assertEquals("Invalid search coordinates.", failure.getMessage());
  }
}
