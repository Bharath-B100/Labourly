import { useCallback, useEffect, useState } from 'react';
import { type ImageSourcePropType, Platform } from 'react-native';
import { readCredentials } from '../auth/credentials';
import { apiFetch } from './client';
import { environment } from './http';
import { resolveMediaUrl } from './media';

function normalizedBaseUrl(): string {
  return environment.apiUrl.replace(/\/+$/, '');
}

/** True only when the URL points to our own Labourly media API endpoint. */
export function isOwnMediaUrl(rawUrl?: string | null): boolean {
  const resolved = resolveMediaUrl(rawUrl);
  if (!resolved) return false;
  const base = normalizedBaseUrl();
  return resolved.startsWith(`${base}/api/v1/media/`);
}

export function toOwnMediaApiPath(rawUrl: string): string {
  const resolved = resolveMediaUrl(rawUrl) ?? rawUrl;
  const base = normalizedBaseUrl();
  if (resolved.startsWith(`${base}/`)) {
    return resolved.slice(base.length);
  }
  return resolved.startsWith('/') ? resolved : `/${resolved}`;
}

export async function getOwnMediaAuthHeaders(
  rawUrl?: string | null,
): Promise<Record<string, string> | undefined> {
  if (!isOwnMediaUrl(rawUrl)) return undefined;
  const creds = await readCredentials().catch(() => null);
  if (!creds?.accessToken) return undefined;
  return { Authorization: `Bearer ${creds.accessToken}` };
}

/**
 * Fetches an authenticated own-origin media blob on Web and returns an object URL.
 * Caller must revoke the object URL when done via URL.revokeObjectURL.
 */
export async function fetchProtectedMediaBlobUrl(
  rawUrl: string,
): Promise<string> {
  const path = toOwnMediaApiPath(rawUrl);
  const res = await apiFetch(path, { method: 'GET' }, 25_000);
  if (!res.ok) {
    throw new Error(`Media load failed (${res.status})`);
  }
  const blob = await res.blob();
  if (typeof URL?.createObjectURL !== 'function') {
    throw new Error('Blob URL creation unavailable in this environment.');
  }
  return URL.createObjectURL(blob);
}

/**
 * Resolves an Image source carrying Authorization Bearer headers on native for
 * Labourly media endpoints, and authenticated blob object URLs on Web.
 */
export function useAuthenticatedMediaSource(rawUrl?: string | null): {
  source: ImageSourcePropType | undefined;
  retryWithRefresh: () => void;
} {
  const resolved = resolveMediaUrl(rawUrl);
  const ownMedia = isOwnMediaUrl(resolved);
  const [asyncSource, setAsyncSource] = useState<{
    forUri: string;
    img: ImageSourcePropType | undefined;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retryWithRefresh = useCallback(() => {
    if (!ownMedia || attempt >= 1) return;
    void apiFetch('/api/v1/users/me', { method: 'GET' }, 15_000)
      .catch(() => undefined)
      .finally(() => setAttempt((prev) => prev + 1));
  }, [attempt, ownMedia]);

  useEffect(() => {
    let active = true;
    let webObjectUrl: string | null = null;

    if (!resolved || !ownMedia) {
      return undefined;
    }

    if (Platform.OS === 'web') {
      void fetchProtectedMediaBlobUrl(resolved)
        .then((blobUrl) => {
          if (!active) {
            if (typeof URL?.revokeObjectURL === 'function') {
              URL.revokeObjectURL(blobUrl);
            }
            return;
          }
          webObjectUrl = blobUrl;
          setAsyncSource({ forUri: resolved, img: { uri: blobUrl } });
        })
        .catch(() => {
          if (active) setAsyncSource({ forUri: resolved, img: undefined });
        });
    } else {
      void getOwnMediaAuthHeaders(resolved).then((headers) => {
        if (!active) return;
        setAsyncSource({
          forUri: resolved,
          img: headers ? { uri: resolved, headers } : { uri: resolved },
        });
      });
    }

    return () => {
      active = false;
      if (webObjectUrl && typeof URL?.revokeObjectURL === 'function') {
        URL.revokeObjectURL(webObjectUrl);
      }
    };
  }, [attempt, ownMedia, resolved]);

  const source: ImageSourcePropType | undefined = !resolved
    ? undefined
    : !ownMedia
      ? { uri: resolved }
      : asyncSource && asyncSource.forUri === resolved
        ? asyncSource.img
        : undefined;

  return { source, retryWithRefresh };
}
