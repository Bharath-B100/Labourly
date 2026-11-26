import * as SecureStore from 'expo-secure-store';

const KEY_PREFIX = 'labourly_offline_v1_';

/**
 * Persists lightweight offline JSON snapshots (e.g. confirmed bookings & job addresses)
 * so rural workers can still view confirmed jobs and tap Call/Maps under weak 2G/3G signal.
 */
export async function saveOfflineSnapshot<T>(
  key: string,
  value: T,
): Promise<void> {
  const fullKey = `${KEY_PREFIX}${key}`;
  const serialized = JSON.stringify({ savedAt: Date.now(), value });
  try {
    if (typeof SecureStore?.setItemAsync === 'function') {
      await SecureStore.setItemAsync(fullKey, serialized);
      return;
    }
  } catch {
    // fall through to web storage
  }
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(fullKey, serialized);
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function readOfflineSnapshot<T>(key: string): Promise<T | null> {
  const fullKey = `${KEY_PREFIX}${key}`;
  let raw: string | null = null;
  try {
    if (typeof SecureStore?.getItemAsync === 'function') {
      raw = await SecureStore.getItemAsync(fullKey);
    }
  } catch {
    // fallback
  }
  if (!raw) {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        raw = globalThis.localStorage.getItem(fullKey);
      }
    } catch {
      return null;
    }
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { value: T };
    return parsed.value ?? null;
  } catch {
    return null;
  }
}
