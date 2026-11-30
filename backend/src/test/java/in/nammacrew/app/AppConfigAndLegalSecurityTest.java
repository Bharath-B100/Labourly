package in.nammacrew.app;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import in.nammacrew.auth.AuthService;
import in.nammacrew.auth.JwtAuthenticationFilter;
import in.nammacrew.config.FeatureFlagsProperties;
import in.nammacrew.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AppConfigController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, FeatureFlagsProperties.class})
class AppConfigAndLegalSecurityTest {
  @Autowired MockMvc mvc;
  @MockBean AuthService authService;

  @Test
  void appConfigAndLegalPagesAreAccessibleWithoutAuthentication() throws Exception {
    mvc.perform(get("/api/v1/app/config"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.legal.privacyUrl").value("/legal/privacy.html"))
        .andExpect(jsonPath("$.legal.termsUrl").value("/legal/terms.html"))
        .andExpect(jsonPath("$.legal.deleteAccountUrl").value("/legal/delete-account.html"));

    mvc.perform(get("/legal/privacy.html"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("Labourly Privacy Policy")));

    mvc.perform(get("/legal/terms.html"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("Labourly Terms")));

    mvc.perform(get("/legal/delete-account.html"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("Delete Your Labourly Account")));
  }
}
