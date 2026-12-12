package in.nammacrew.auth;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.nammacrew.user.ProfileService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
    properties = "spring.datasource.url=jdbc:tc:postgis:17-3.5:///labourly_email_auth_it")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EmailAuthAndBrowseOnboardingIT {
  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate sql;
  @Autowired ObjectMapper mapper;
  @Autowired ProfileService profiles;
  @MockBean OtpProvider otpProvider;

  @Test
  void phoneCheckEmailRegisterEmailLoginAndBrowseReadyWorkerFlow() throws Exception {
    String freshPhone = "+919876500111";

    // 1. Fresh phone check returns exists=false
    mvc.perform(
            post("/api/v1/auth/check-phone")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"9876500111\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.exists").value(false))
        .andExpect(jsonPath("$.phone").value(freshPhone));

    // 2. Register with phone + Gmail email + password succeeds
    String registerBody =
        """
        {"phone":"9876500111","email":"Worker.Sample@Gmail.com","password":"StrongPass123","fullName":"Ramesh Kumar"}
        """;
    String registerJson =
        mvc.perform(
                post("/api/v1/auth/register/email")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(registerBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.refreshToken").isNotEmpty())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode registerTokens = mapper.readTree(registerJson);
    String accessToken = registerTokens.get("accessToken").asText();

    // 3. Re-checking the registered phone reports exists=true
    mvc.perform(
            post("/api/v1/auth/check-phone")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"+919876500111\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.exists").value(true));

    // 4. Duplicate phone or email registration is rejected with 409 Conflict
    mvc.perform(
            post("/api/v1/auth/register/email")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"phone":"+919876500111","email":"other@gmail.com","password":"StrongPass123"}
                    """))
        .andExpect(status().isConflict());

    mvc.perform(
            post("/api/v1/auth/register/email")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"phone":"+919876500222","email":"worker.sample@gmail.com","password":"StrongPass123"}
                    """))
        .andExpect(status().isConflict());

    // 5. Email login succeeds case-insensitively and rejects wrong password
    mvc.perform(
            post("/api/v1/auth/login/email")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"worker.sample@gmail.com","password":"WrongPassword1"}
                    """))
        .andExpect(status().isUnauthorized());

    mvc.perform(
            post("/api/v1/auth/login/email")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"WORKER.SAMPLE@gmail.com","password":"StrongPass123"}
                    """))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.accessToken").isNotEmpty());

    // 6. Seed one Bengaluru OPEN job and one distant Mumbai OPEN job
    UUID customerId = UUID.randomUUID();
    UUID tradeId = UUID.randomUUID();
    sql.update(
        "INSERT INTO users(id,phone,display_name,status,onboarding_state) VALUES (?,'+919876500999','Host Customer','ACTIVE','COMPLETED')",
        customerId);
    sql.update(
        "INSERT INTO customer_profiles(user_id,customer_type) VALUES (?,'HOMEOWNER')", customerId);
    sql.update(
        "INSERT INTO labour_categories(id,code,name) VALUES (?,'TILE_WORK','Tile Work') ON CONFLICT DO NOTHING",
        tradeId);
    sql.update(
        "INSERT INTO labour_requirements(id,customer_id,category_id,state_code,city,district,status,title,description,worker_count,site_location,starts_at,ends_at) VALUES (?::uuid,?,?, 'KA','Bengaluru','Bengaluru Urban','OPEN','Bengaluru Tile Job','Bathroom tiling needed',2,ST_SetSRID(ST_MakePoint(77.5946,12.9716),4326),now()+interval '2 days',now()+interval '4 days')",
        UUID.randomUUID().toString(),
        customerId,
        tradeId);
    sql.update(
        "INSERT INTO labour_requirements(id,customer_id,category_id,state_code,city,district,status,title,description,worker_count,site_location,starts_at,ends_at) VALUES (?::uuid,?,?, 'MH','Mumbai','Mumbai','OPEN','Mumbai Distant Job','Distant work',1,ST_SetSRID(ST_MakePoint(72.8777,19.0760),4326),now()+interval '2 days',now()+interval '4 days')",
        UUID.randomUUID().toString(),
        customerId,
        tradeId);

    // 7. Select WORKER with browseReady=true and allowed Bengaluru location
    mvc.perform(
            post("/api/v1/users/me/roles")
                .header("Authorization", "Bearer " + accessToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"role":"WORKER","browseReady":true,"state":"KA","district":"Bengaluru Urban","city":"Bengaluru","postalCode":"560001"}
                    """))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.roles[0]").value("WORKER"))
        .andExpect(jsonPath("$.onboardingState").value("IN_PROGRESS"))
        .andExpect(jsonPath("$.onboardingStep").value("BROWSE_READY"))
        .andExpect(jsonPath("$.email").value("worker.sample@gmail.com"));

    // 8. Worker immediately fetches open jobs filtered by their Bengaluru location
    mvc.perform(
            get("/api/v1/marketplace/opportunities")
                .param("lat", "12.9716")
                .param("lng", "77.5946")
                .param("radiusKm", "30")
                .header("Authorization", "Bearer " + accessToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[*].title", hasItem("Bengaluru Tile Job")))
        .andExpect(jsonPath("$.items[*].title", not(hasItem("Mumbai Distant Job"))));

    // Pre-seeded location survives into /api/v1/onboarding for later full profile completion
    mvc.perform(get("/api/v1/onboarding").header("Authorization", "Bearer " + accessToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.city").value("Bengaluru"))
        .andExpect(jsonPath("$.data.state").value("KA"));
  }
}
