import { requireOptionalNativeModule } from 'expo-modules-core';
import { registerPushToken } from '../api/push';

interface NativePushTokenManager {
  getDevicePushTokenAsync?: () => Promise<{ data?: string } | string>;
}

/**
 * Best-effort client push token registration using Expo's native push bridge when available.
 * Safe no-op in Jest, simulators, or devices without FCM/APNs configured.
 */
export async function syncDevicePushToken(): Promise<void> {
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
    return;
  }
  try {
    const manager = requireOptionalNativeModule<NativePushTokenManager>(
      'ExpoPushTokenManager',
    );
    if (!manager || typeof manager.getDevicePushTokenAsync !== 'function') {
      return;
    }
    const raw = await manager.getDevicePushTokenAsync();
    const token = typeof raw === 'string' ? raw : raw?.data;
    if (token && token.length >= 10) {
      await registerPushToken(token);
    }
  } catch {
    // Non-fatal: app continues cleanly with in-app notification polling
  }
}
