import { useSyncExternalStore } from 'react';
import {
  Linking,
  PermissionsAndroid,
  Platform,
  type Permission,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  detectDeviceLocation,
  findNearestIndianCityWithDistrict,
} from '../location/deviceLocation';
import { syncDevicePushToken } from '../utils/pushRegistration';

export interface SavedUserLocation {
  latitude?: number;
  longitude?: number;
  stateCode?: string;
  stateName?: string;
  district?: string;
  city?: string;
  cityId?: string;
  postalCode?: string;
  label?: string;
}

export interface OnboardingPermissionsState {
  acknowledged: boolean;
  locationStatus: 'unknown' | 'granted' | 'denied';
  notificationStatus: 'unknown' | 'granted' | 'denied';
  location?: SavedUserLocation;
}

const DEFAULT_STATE: OnboardingPermissionsState = {
  acknowledged: false,
  locationStatus: 'unknown',
  notificationStatus: 'unknown',
};

const STORAGE_PREFIX = 'labourly.onboarding_perms.';
const memoryStore = new Map<string, OnboardingPermissionsState>();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function getOnboardingPermissionsSnapshot(
  userId?: string | null,
): OnboardingPermissionsState {
  if (!userId) return DEFAULT_STATE;
  return memoryStore.get(userId) ?? DEFAULT_STATE;
}

export async function hydrateOnboardingPermissions(
  userId?: string | null,
): Promise<OnboardingPermissionsState> {
  if (!userId) return DEFAULT_STATE;
  const cached = memoryStore.get(userId);
  if (cached) return cached;
  try {
    const raw = await SecureStore.getItemAsync(`${STORAGE_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as OnboardingPermissionsState;
      memoryStore.set(userId, parsed);
      notifyListeners();
      return parsed;
    }
  } catch {
    // Non-fatal in environments without SecureStore
  }
  return DEFAULT_STATE;
}

export async function saveOnboardingPermissions(
  userId: string,
  patch: Partial<OnboardingPermissionsState>,
): Promise<OnboardingPermissionsState> {
  const current = await hydrateOnboardingPermissions(userId);
  const next: OnboardingPermissionsState = {
    ...current,
    ...patch,
    location: patch.location ?? current.location,
  };
  memoryStore.set(userId, next);
  notifyListeners();
  try {
    await SecureStore.setItemAsync(
      `${STORAGE_PREFIX}${userId}`,
      JSON.stringify(next),
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
    );
  } catch {
    // Web / Jest fallback keeps state in memoryStore
  }
  return next;
}

export function useOnboardingPermissionsState(
  userId?: string | null,
): OnboardingPermissionsState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => getOnboardingPermissionsSnapshot(userId),
    () => getOnboardingPermissionsSnapshot(userId),
  );
}

export async function requestLocationPermissionAndResolve(): Promise<{
  granted: boolean;
  blocked: boolean;
  location?: SavedUserLocation;
  message?: string;
}> {
  const res = await detectDeviceLocation();
  if (!res.granted) {
    return {
      granted: false,
      blocked: Boolean(res.error && /settings|off/i.test(res.error)),
      message:
        res.error ??
        'Location permission was denied. You can choose your city manually.',
    };
  }

  let resolvedCity = res.city;
  let resolvedDistrict = res.district;
  let resolvedStateCode = res.stateCode;
  let resolvedStateName = res.stateName;
  let resolvedCityId = res.cityId;

  if (
    res.latitude != null &&
    res.longitude != null &&
    (!resolvedCity || !resolvedStateCode)
  ) {
    const nearest = findNearestIndianCityWithDistrict(
      res.latitude,
      res.longitude,
    );
    if (nearest.distanceKm <= 80) {
      resolvedCity = resolvedCity || nearest.name;
      resolvedDistrict = resolvedDistrict || nearest.districtName;
      resolvedStateCode = resolvedStateCode || nearest.stateCode;
      resolvedStateName = resolvedStateName || nearest.stateName;
      resolvedCityId = resolvedCityId || nearest.id;
    }
  }

  const label =
    res.displayLocation ||
    [resolvedCity, resolvedDistrict, resolvedStateName]
      .filter(Boolean)
      .join(', ') ||
    (res.latitude != null && res.longitude != null
      ? `Current location (${res.latitude.toFixed(3)}, ${res.longitude.toFixed(3)})`
      : 'Current location');

  return {
    granted: true,
    blocked: false,
    location: {
      latitude: res.latitude,
      longitude: res.longitude,
      stateCode: resolvedStateCode,
      stateName: resolvedStateName,
      district: resolvedDistrict,
      city: resolvedCity,
      cityId: resolvedCityId,
      postalCode: res.postalCode,
      label,
    },
  };
}

export async function requestNotificationPermission(): Promise<{
  granted: boolean;
  blocked: boolean;
  message?: string;
}> {
  if (Platform.OS === 'android') {
    const apiLevel = Number(Platform.Version);
    if (!Number.isNaN(apiLevel) && apiLevel < 33) {
      await syncDevicePushToken().catch(() => {});
      return { granted: true, blocked: false };
    }
    const postNotifications =
      (PermissionsAndroid.PERMISSIONS as Record<string, Permission | undefined>)
        .POST_NOTIFICATIONS ??
      ('android.permission.POST_NOTIFICATIONS' as Permission);
    const result = await PermissionsAndroid.request(postNotifications, {
      title: 'Enable Labourly Notifications',
      message:
        'Get instant alerts for new job leads, customer messages, quotes, and in-app voice or video calls.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      await syncDevicePushToken().catch(() => {});
      return { granted: true, blocked: false };
    }
    return {
      granted: false,
      blocked: result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      message:
        result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
          ? 'Notifications are disabled in App Settings. Enable them anytime for call and message alerts.'
          : 'Notification permission was skipped. You can enable it later in Settings.',
    };
  }

  if (
    Platform.OS === 'web' &&
    typeof globalThis !== 'undefined' &&
    'Notification' in globalThis
  ) {
    try {
      const api = (
        globalThis as {
          Notification?: { requestPermission?: () => Promise<string> };
        }
      ).Notification;
      const perm = api?.requestPermission
        ? await api.requestPermission()
        : 'default';
      return {
        granted: perm === 'granted',
        blocked: perm === 'denied',
      };
    } catch {
      return { granted: false, blocked: false };
    }
  }

  return { granted: true, blocked: false };
}

export function openDeviceAppSettings(): void {
  void Linking.openSettings().catch(() => {});
}
