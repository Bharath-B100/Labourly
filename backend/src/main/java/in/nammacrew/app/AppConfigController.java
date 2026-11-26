package in.nammacrew.app;

import in.nammacrew.config.FeatureFlagsProperties;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/app")
public class AppConfigController {

  private final String minVersion;
  private final String latestVersion;
  private final boolean maintenanceMode;
  private final FeatureFlagsProperties flags;

  public AppConfigController(
      @Value("${app.mobile.min-version:1.0.0}") String minVersion,
      @Value("${app.mobile.latest-version:1.0.1}") String latestVersion,
      @Value("${app.maintenance-mode:false}") boolean maintenanceMode) {
    this(minVersion, latestVersion, maintenanceMode, new FeatureFlagsProperties());
  }

  @Autowired
  public AppConfigController(
      @Value("${app.mobile.min-version:1.0.0}") String minVersion,
      @Value("${app.mobile.latest-version:1.0.1}") String latestVersion,
      @Value("${app.maintenance-mode:false}") boolean maintenanceMode,
      FeatureFlagsProperties flags) {
    this.minVersion = minVersion;
    this.latestVersion = latestVersion;
    this.maintenanceMode = maintenanceMode;
    this.flags = flags;
  }

  @GetMapping("/config")
  public Map<String, Object> getConfig() {
    var f = flags.getFeatures();
    var l = flags.getLaunch();
    return Map.of(
        "minVersion",
        minVersion,
        "latestVersion",
        latestVersion,
        "maintenanceMode",
        maintenanceMode,
        "supportEmail",
        "labourly.work@gmail.com",
        "legal",
        Map.of(
            "privacyUrl", "/legal/privacy.html",
            "termsUrl", "/legal/terms.html",
            "deleteAccountUrl", "/legal/delete-account.html"),
        "features",
        Map.of(
            "wageGuaranteeEnabled", f.isWageGuaranteeEnabled(),
            "disputesEnabled", f.isDisputesEnabled(),
            "workPassportEnabled", f.isWorkPassportEnabled(),
            "myCrewEnabled", f.isMyCrewEnabled(),
            "crewLeadEnabled", f.isCrewLeadEnabled(),
            "voiceUxEnabled", f.isVoiceUxEnabled(),
            "whatsappNotificationsEnabled", f.isWhatsappNotificationsEnabled(),
            "financialPartnerExportEnabled", f.isFinancialPartnerExportEnabled()),
        "launchScope",
        Map.of(
            "pilotStateCode", l.getPilotStateCode(),
            "pilotCity", l.getPilotCity(),
            "enabledTradeCodes", l.getEnabledTradeCodes(),
            "restrictDiscoveryToPilot", l.isRestrictDiscoveryToPilot()));
  }
}
