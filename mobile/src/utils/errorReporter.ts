import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Lightweight crash & error telemetry reporter.
 * When EXPO_PUBLIC_ERROR_WEBHOOK is configured, dispatches structured crash reports
 * without bundling heavy native dependencies during offline builds.
 */
export function reportClientError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  const webhook = process.env.EXPO_PUBLIC_ERROR_WEBHOOK;
  if (!webhook) return;

  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  void fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app: 'labourly-mobile',
      version: Constants.expoConfig?.version ?? '1.0.1',
      platform: Platform.OS,
      message,
      stack,
      context: context ?? {},
      timestamp: new Date().toISOString(),
    }),
  }).catch(() => {
    // telemetry must never crash the user session
  });
}
