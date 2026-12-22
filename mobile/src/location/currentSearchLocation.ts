import { Platform } from 'react-native';
import * as Location from 'expo-location';

function validateCoords(
  latitude: number,
  longitude: number,
): {
  latitude: number;
  longitude: number;
} {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    throw new Error(
      'Your device returned an invalid location. Please try again.',
    );
  }
  return { latitude, longitude };
}

function getBrowserPosition(
  options: PositionOptions,
): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    const geo =
      typeof globalThis !== 'undefined'
        ? globalThis.navigator?.geolocation
        : undefined;
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      reject(
        new Error(
          'Location is unavailable in this browser. Choose your city manually instead.',
        ),
      );
      return;
    }
    geo.getCurrentPosition(
      (pos) => {
        try {
          resolve(validateCoords(pos.coords.latitude, pos.coords.longitude));
        } catch (err) {
          reject(err);
        }
      },
      (err) => reject(err),
      options,
    );
  });
}

function webGeoErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? Number((err as { code?: unknown }).code)
      : NaN;
  if (code === 1) {
    return 'Location permission was blocked in your browser. Allow location for this site, or choose a city instead.';
  }
  if (code === 2) {
    return 'Your browser could not determine your position. Try again or choose a city instead.';
  }
  if (code === 3) {
    return 'Location took too long. Try again or choose a city instead.';
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Could not detect location in this browser. Choose a city instead.';
}

// A one-shot foreground lookup. No background tracking or stored location history.
export async function currentSearchLocation(): Promise<{
  latitude: number;
  longitude: number;
}> {
  if (Platform.OS === 'web') {
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.isSecureContext === false
    ) {
      throw new Error(
        'Browser location requires HTTPS. Open the site over HTTPS or choose a city instead.',
      );
    }
    try {
      // Network/Wi-Fi accuracy first resolves almost instantly on desktops and indoors.
      return await getBrowserPosition({
        enableHighAccuracy: false,
        timeout: 8_000,
        maximumAge: 120_000,
      });
    } catch (firstErr) {
      const code =
        firstErr && typeof firstErr === 'object' && 'code' in firstErr
          ? Number((firstErr as { code?: unknown }).code)
          : NaN;
      if (code === 1) {
        throw new Error(webGeoErrorMessage(firstErr));
      }
      try {
        return await getBrowserPosition({
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 300_000,
        });
      } catch (retryErr) {
        throw new Error(webGeoErrorMessage(retryErr));
      }
    }
  }

  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      permission.canAskAgain
        ? 'Location permission was denied. Try again or choose a city instead.'
        : 'Location permission is off. Enable it in your phone settings, or choose a city instead.',
    );
  }
  if (!(await Location.hasServicesEnabledAsync())) {
    throw new Error('Turn on your phone’s location services, then try again.');
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({
        // A one-shot GPS-capable request also works without a network location fix.
        accuracy: Location.Accuracy.High,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                'Location took too long. Try again outdoors or choose a city instead.',
              ),
            ),
          15000,
        );
      }),
    ]);
    const { latitude, longitude } = position.coords;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    )
      throw new Error(
        'Your phone returned an invalid location. Please try again.',
      );
    return { latitude, longitude };
  } catch (err) {
    // Only fall back to a recent cached fix on hardware/signal errors, never invalid data or timeouts.
    const msg = err instanceof Error ? err.message : '';
    if (
      !msg.includes('invalid location') &&
      !msg.includes('took too long') &&
      typeof Location.getLastKnownPositionAsync === 'function'
    ) {
      const cached = await Location.getLastKnownPositionAsync({
        maxAge: 600_000,
      }).catch(() => null);
      if (cached?.coords) {
        return validateCoords(cached.coords.latitude, cached.coords.longitude);
      }
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
