import { Platform } from 'react-native';
import { ApiError, apiFetch, environment } from './client';
import { credentialEpoch, readCredentials } from '../auth/credentials';

export interface MultipartUploadResult {
  status: number;
  responseText: string;
}

export interface MultipartUploadParams {
  endpoint: string;
  buildForm: () => FormData;
  hasBlobFile?: boolean;
  timeoutMs?: number;
  networkErrorMessage?: string;
  timeoutErrorMessage?: string;
  onProgress?: (percent: number) => void;
}

function sendWithXhr(params: {
  url: string;
  token?: string;
  form: FormData;
  timeoutMs: number;
  networkErrorMessage: string;
  timeoutErrorMessage: string;
  onProgress?: (percent: number) => void;
}): Promise<MultipartUploadResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const xhr = new XMLHttpRequest();
    const resolveOnce = (result: MultipartUploadResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    xhr.open('POST', params.url);
    if (params.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    }
    if (xhr.upload) {
      if (params.onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            // Keep at 95% until the server responds with a validated asset payload.
            const pct = Math.min(
              95,
              Math.max(1, Math.round((event.loaded / event.total) * 95)),
            );
            params.onProgress?.(pct);
          }
        };
      }
      xhr.upload.onerror = () => {
        rejectOnce(new Error(params.networkErrorMessage));
      };
    }
    xhr.onload = () => {
      if (xhr.status === 0) {
        rejectOnce(
          new Error(
            'Upload was blocked by a network error or server restriction (CORS). Check your connection and retry.',
          ),
        );
        return;
      }
      resolveOnce({ status: xhr.status, responseText: xhr.responseText ?? '' });
    };
    xhr.onerror = () => {
      rejectOnce(new Error(params.networkErrorMessage));
    };
    xhr.onabort = () => {
      rejectOnce(
        new Error('Upload was cancelled or interrupted. Please try again.'),
      );
    };
    xhr.ontimeout = () => {
      rejectOnce(new Error(params.timeoutErrorMessage));
    };
    xhr.timeout = params.timeoutMs;
    try {
      xhr.send(params.form);
    } catch (err) {
      rejectOnce(
        err instanceof Error ? err : new Error(params.networkErrorMessage),
      );
    }
  });
}

/**
 * Uploads multipart FormData reliably on native Android/iOS and web.
 * Expo SDK 57's WinterCG `expo/fetch` rejects React Native `{ uri, name, type }`
 * parts with "Unsupported FormDataPart implementation"; XMLHttpRequest routes
 * those parts through React Native's native OkHttp multipart encoder instead.
 */
export async function multipartUploadWithAuth(
  params: MultipartUploadParams,
): Promise<MultipartUploadResult> {
  if (!params.endpoint.startsWith('/') || params.endpoint.startsWith('//')) {
    throw new Error('Invalid API endpoint');
  }

  const timeoutMs = params.timeoutMs ?? 60_000;
  const networkErrorMessage =
    params.networkErrorMessage ??
    'Network error while uploading. Check your connection and retry.';
  const timeoutErrorMessage =
    params.timeoutErrorMessage ??
    'Upload timed out. Check your connection and retry.';

  const useXhr =
    typeof XMLHttpRequest !== 'undefined' &&
    (Boolean(params.onProgress) ||
      (Platform.OS !== 'web' && !params.hasBlobFile));

  if (!useXhr) {
    const res = await apiFetch(
      params.endpoint,
      { method: 'POST', body: params.buildForm() },
      timeoutMs,
    );
    return { status: res.status, responseText: await res.text() };
  }

  const targetUrl = `${environment.apiUrl}${params.endpoint}`;
  const epoch = credentialEpoch();
  const previous = await readCredentials();
  if (epoch !== credentialEpoch()) {
    throw new ApiError(401, 'Session changed. Please sign in again.');
  }

  const first = await sendWithXhr({
    url: targetUrl,
    token: previous?.accessToken,
    form: params.buildForm(),
    timeoutMs,
    networkErrorMessage,
    timeoutErrorMessage,
    onProgress: params.onProgress,
  });

  if (epoch !== credentialEpoch()) {
    throw new ApiError(401, 'Session changed. Please sign in again.');
  }
  if (
    first.status !== 401 ||
    !previous ||
    params.endpoint.startsWith('/api/v1/auth/')
  ) {
    return first;
  }

  // Trigger the locked single-flight refresh flow via a lightweight auth probe.
  const probe = await apiFetch(
    '/api/v1/users/me',
    { method: 'GET' },
    15_000,
  ).catch(() => null);
  if (epoch !== credentialEpoch()) {
    throw new ApiError(401, 'Session changed. Please sign in again.');
  }
  if (!probe || probe.status === 401) {
    return first;
  }

  const next = await readCredentials();
  if (epoch !== credentialEpoch() || !next?.accessToken) {
    return first;
  }

  const retried = await sendWithXhr({
    url: targetUrl,
    token: next.accessToken,
    form: params.buildForm(),
    timeoutMs,
    networkErrorMessage,
    timeoutErrorMessage,
    onProgress: params.onProgress,
  });
  if (epoch !== credentialEpoch()) {
    throw new ApiError(401, 'Session changed. Please sign in again.');
  }
  return retried;
}
