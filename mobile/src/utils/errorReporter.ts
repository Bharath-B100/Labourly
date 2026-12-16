import Constants from 'expo-constants';
import { Platform } from 'react-native';

const SENSITIVE_KEY_PATTERN =
  /token|password|secret|authorization|credential|otp|phone|email/i;

export function scrubSensitiveText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(
      /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}(?:\.[A-Za-z0-9_-]+)?\b/g,
      '[REDACTED_JWT]',
    )
    .replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      '[REDACTED_EMAIL]',
    )
    .replace(
      /(?:\+[1-9]\d{7,14}|(?<!\d)[6-9]\d{9}(?!\d))/g,
      '[REDACTED_PHONE]',
    );
}

function scrubContext(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubSensitiveText(value);
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => scrubContext(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    clean[key] = SENSITIVE_KEY_PATTERN.test(key)
      ? '[REDACTED]'
      : scrubContext(entry, depth + 1);
  }
  return clean;
}

/**
 * Lightweight crash & error telemetry reporter.
 * When EXPO_PUBLIC_ERROR_WEBHOOK is configured, dispatches scrubbed structured
 * crash reports without bundling heavy native dependencies during offline builds.
 */
export function reportClientError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  const webhook = process.env.EXPO_PUBLIC_ERROR_WEBHOOK;
  if (!webhook) return;
  try {
    const parsed = new URL(webhook);
    if (
      parsed.username ||
      parsed.password ||
      (!__DEV__ && parsed.protocol !== 'https:')
    ) {
      return;
    }
  } catch {
    return;
  }

  const rawMessage = error instanceof Error ? error.message : String(error);
  const rawStack = error instanceof Error ? error.stack : undefined;
  const message = scrubSensitiveText(rawMessage);
  const stack = rawStack ? scrubSensitiveText(rawStack) : undefined;

  void fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app: 'labourly-mobile',
      version: Constants.expoConfig?.version ?? '1.0.1',
      platform: Platform.OS,
      message,
      stack,
      context: context
        ? (scrubContext(context) as Record<string, unknown>)
        : {},
      timestamp: new Date().toISOString(),
    }),
  }).catch(() => {
    // telemetry must never crash the user session
  });
}
