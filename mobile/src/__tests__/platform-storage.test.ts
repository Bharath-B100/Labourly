import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  deleteStorageItem,
  getStorageItem,
  setStorageItem,
} from '../utils/platformStorage';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7,
}));

const originalPlatform = Platform.OS;
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage',
);

function setPlatform(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: os,
  });
}

afterEach(() => {
  setPlatform(originalPlatform);
  jest.clearAllMocks();
  if (originalLocalStorageDescriptor) {
    Object.defineProperty(
      globalThis,
      'localStorage',
      originalLocalStorageDescriptor,
    );
  } else {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});

test('uses SecureStore on native platforms and preserves keychain option for sensitive writes', async () => {
  setPlatform('android');
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue('secret-val');

  await setStorageItem('k1', 'v1', { sensitive: true });
  await setStorageItem('k2', 'v2');
  expect(await getStorageItem('k1')).toBe('secret-val');
  await deleteStorageItem('k1');

  expect(SecureStore.setItemAsync).toHaveBeenNthCalledWith(1, 'k1', 'v1', {
    keychainAccessible: 7,
  });
  expect(SecureStore.setItemAsync).toHaveBeenNthCalledWith(2, 'k2', 'v2');
  expect(SecureStore.getItemAsync).toHaveBeenCalledWith('k1');
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('k1');
});

test('uses localStorage on web without calling SecureStore', async () => {
  setPlatform('web');
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: jest.fn((k: string) => map.get(k) ?? null),
    setItem: jest.fn((k: string, v: string) => {
      map.set(k, v);
    }),
    removeItem: jest.fn((k: string) => {
      map.delete(k);
    }),
    clear: jest.fn(() => map.clear()),
    key: jest.fn(() => null),
    get length() {
      return map.size;
    },
  } as Storage;

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: mockStorage,
  });

  await setStorageItem('web-key', 'web-value', { sensitive: true });
  expect(await getStorageItem('web-key')).toBe('web-value');
  await deleteStorageItem('web-key');
  expect(await getStorageItem('web-key')).toBeNull();

  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
});

test('falls back to in-memory storage on web when localStorage throws', async () => {
  setPlatform('web');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('SecurityError');
    },
  });

  await setStorageItem('mem-key', 'mem-value');
  expect(await getStorageItem('mem-key')).toBe('mem-value');
  await deleteStorageItem('mem-key');
  expect(await getStorageItem('mem-key')).toBeNull();
});
