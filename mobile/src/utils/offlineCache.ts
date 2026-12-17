import { getStorageItem, setStorageItem } from './platformStorage';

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
    await setStorageItem(fullKey, serialized);
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export async function readOfflineSnapshot<T>(key: string): Promise<T | null> {
  const fullKey = `${KEY_PREFIX}${key}`;
  let raw: string | null = null;
  try {
    raw = await getStorageItem(fullKey);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { value: T };
    return parsed.value ?? null;
  } catch {
    return null;
  }
}
