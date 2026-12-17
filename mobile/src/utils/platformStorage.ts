import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const webMemoryStore = new Map<string, string>();

function getWebLocalStorage(): Storage | null {
  try {
    const storage =
      typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined;
    return storage ?? null;
  } catch {
    return null;
  }
}

export interface StorageWriteOptions {
  /** Uses WHEN_UNLOCKED_THIS_DEVICE_ONLY on native Keychain/Keystore. */
  sensitive?: boolean;
}

export async function getStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    const storage = getWebLocalStorage();
    if (storage) {
      try {
        const value = storage.getItem(key);
        if (value !== null) return value;
      } catch {
        // Fall through to in-memory fallback when localStorage is blocked.
      }
    }
    return webMemoryStore.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

export async function setStorageItem(
  key: string,
  value: string,
  options?: StorageWriteOptions,
): Promise<void> {
  if (Platform.OS === 'web') {
    const storage = getWebLocalStorage();
    if (storage) {
      try {
        storage.setItem(key, value);
        webMemoryStore.delete(key);
        return;
      } catch {
        // Fall back to in-memory storage (private mode / quota errors).
      }
    }
    webMemoryStore.set(key, value);
    return;
  }
  if (options?.sensitive) {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteStorageItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryStore.delete(key);
    const storage = getWebLocalStorage();
    if (storage) {
      try {
        storage.removeItem(key);
      } catch {
        // Ignore storage removal errors in restricted browser contexts.
      }
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
