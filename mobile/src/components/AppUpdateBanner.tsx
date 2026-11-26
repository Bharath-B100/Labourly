import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Constants from 'expo-constants';
import { getAppConfig, type AppConfig } from '../api/appConfig';

function isVersionLower(current: string, minimum: string): boolean {
  const c = current.split('.').map((n) => parseInt(n, 10) || 0);
  const m = minimum.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(c.length, m.length); i++) {
    const cv = c[i] ?? 0;
    const mv = m[i] ?? 0;
    if (cv < mv) return true;
    if (cv > mv) return false;
  }
  return false;
}

export function AppUpdateBanner() {
  const [config, setConfig] = useState<AppConfig | null>(null);

  useEffect(() => {
    if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
      return;
    }
    let mounted = true;
    void getAppConfig()
      .then((data) => {
        if (mounted) setConfig(data);
      })
      .catch(() => {
        // offline or unavailable — never block app startup
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (!config) return null;

  const currentVersion = Constants.expoConfig?.version ?? '1.0.1';
  const needsUpdate = isVersionLower(currentVersion, config.minVersion);

  if (!config.maintenanceMode && !needsUpdate) return null;

  return (
    <View
      accessibilityRole="alert"
      style={{
        backgroundColor: config.maintenanceMode ? '#FEF2F2' : '#FFFBEB',
        borderBottomWidth: 1.5,
        borderColor: config.maintenanceMode ? '#FECACA' : '#FDE68A',
        paddingHorizontal: 14,
        paddingVertical: 10,
      }}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: '800',
          color: config.maintenanceMode ? '#991B1B' : '#92400E',
        }}
      >
        {config.maintenanceMode
          ? '🔧 Labourly is undergoing brief scheduled maintenance. Some actions may be paused.'
          : `⬆️ A newer version of Labourly (${config.latestVersion}) is available. Please update from the store.`}
      </Text>
    </View>
  );
}
