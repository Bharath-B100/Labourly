package in.nammacrew.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "labourly")
public class FeatureFlagsProperties {

  private Features features = new Features();
  private Launch launch = new Launch();

  public Features getFeatures() {
    return features;
  }

  public void setFeatures(Features features) {
    this.features = features == null ? new Features() : features;
  }

  public Launch getLaunch() {
    return launch;
  }

  public void setLaunch(Launch launch) {
    this.launch = launch == null ? new Launch() : launch;
  }

  public static class Features {
    private boolean wageGuaranteeEnabled = false;
    private boolean disputesEnabled = false;
    private boolean workPassportEnabled = false;
    private boolean myCrewEnabled = false;
    private boolean crewLeadEnabled = false;
    private boolean voiceUxEnabled = false;
    private boolean whatsappNotificationsEnabled = false;
    private boolean financialPartnerExportEnabled = false;

    public boolean isWageGuaranteeEnabled() {
      return wageGuaranteeEnabled;
    }

    public void setWageGuaranteeEnabled(boolean wageGuaranteeEnabled) {
      this.wageGuaranteeEnabled = wageGuaranteeEnabled;
    }

    public boolean isDisputesEnabled() {
      return disputesEnabled;
    }

    public void setDisputesEnabled(boolean disputesEnabled) {
      this.disputesEnabled = disputesEnabled;
    }

    public boolean isWorkPassportEnabled() {
      return workPassportEnabled;
    }

    public void setWorkPassportEnabled(boolean workPassportEnabled) {
      this.workPassportEnabled = workPassportEnabled;
    }

    public boolean isMyCrewEnabled() {
      return myCrewEnabled;
    }

    public void setMyCrewEnabled(boolean myCrewEnabled) {
      this.myCrewEnabled = myCrewEnabled;
    }

    public boolean isCrewLeadEnabled() {
      return crewLeadEnabled;
    }

    public void setCrewLeadEnabled(boolean crewLeadEnabled) {
      this.crewLeadEnabled = crewLeadEnabled;
    }

    public boolean isVoiceUxEnabled() {
      return voiceUxEnabled;
    }

    public void setVoiceUxEnabled(boolean voiceUxEnabled) {
      this.voiceUxEnabled = voiceUxEnabled;
    }

    public boolean isWhatsappNotificationsEnabled() {
      return whatsappNotificationsEnabled;
    }

    public void setWhatsappNotificationsEnabled(boolean whatsappNotificationsEnabled) {
      this.whatsappNotificationsEnabled = whatsappNotificationsEnabled;
    }

    public boolean isFinancialPartnerExportEnabled() {
      return financialPartnerExportEnabled;
    }

    public void setFinancialPartnerExportEnabled(boolean financialPartnerExportEnabled) {
      this.financialPartnerExportEnabled = financialPartnerExportEnabled;
    }
  }

  public static class Launch {
    private String pilotStateCode = "TN";
    private String pilotCity = "Coimbatore";
    private List<String> enabledTradeCodes = List.of("ELECTRICIAN", "CARPENTER");
    private boolean restrictDiscoveryToPilot = false;

    public String getPilotStateCode() {
      return pilotStateCode;
    }

    public void setPilotStateCode(String pilotStateCode) {
      this.pilotStateCode = pilotStateCode;
    }

    public String getPilotCity() {
      return pilotCity;
    }

    public void setPilotCity(String pilotCity) {
      this.pilotCity = pilotCity;
    }

    public List<String> getEnabledTradeCodes() {
      return enabledTradeCodes;
    }

    public void setEnabledTradeCodes(List<String> enabledTradeCodes) {
      this.enabledTradeCodes =
          enabledTradeCodes == null ? List.of("ELECTRICIAN", "CARPENTER") : enabledTradeCodes;
    }

    public boolean isRestrictDiscoveryToPilot() {
      return restrictDiscoveryToPilot;
    }

    public void setRestrictDiscoveryToPilot(boolean restrictDiscoveryToPilot) {
      this.restrictDiscoveryToPilot = restrictDiscoveryToPilot;
    }
  }
}
