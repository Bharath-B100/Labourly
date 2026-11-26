import { environment } from './client';

export interface FeatureFlags {
  wageGuaranteeEnabled: boolean;
  disputesEnabled: boolean;
  workPassportEnabled: boolean;
  myCrewEnabled: boolean;
  crewLeadEnabled: boolean;
  voiceUxEnabled: boolean;
  whatsappNotificationsEnabled: boolean;
  financialPartnerExportEnabled: boolean;
}

export interface LaunchScope {
  pilotStateCode: string;
  pilotCity: string;
  enabledTradeCodes: string[];
  restrictDiscoveryToPilot: boolean;
}

export interface AppConfig {
  minVersion: string;
  latestVersion: string;
  maintenanceMode: boolean;
  supportEmail: string;
  legal: {
    privacyUrl: string;
    termsUrl: string;
    deleteAccountUrl: string;
  };
  features?: FeatureFlags;
  launchScope?: LaunchScope;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  wageGuaranteeEnabled: false,
  disputesEnabled: false,
  workPassportEnabled: false,
  myCrewEnabled: false,
  crewLeadEnabled: false,
  voiceUxEnabled: false,
  whatsappNotificationsEnabled: false,
  financialPartnerExportEnabled: false,
};

export async function getAppConfig(): Promise<AppConfig> {
  const res = await fetch(`${environment.apiUrl}/api/v1/app/config`);
  if (!res.ok) {
    throw new Error(`App config failed (${res.status})`);
  }
  return (await res.json()) as AppConfig;
}
