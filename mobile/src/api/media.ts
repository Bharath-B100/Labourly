import { apiJson, environment } from './client';
import { readCredentials } from '../auth/credentials';

export type MediaEntityType =
  | 'REQUIREMENT'
  | 'WORKER_PORTFOLIO'
  | 'PROFILE_AVATAR'
  | 'DISPUTE_EVIDENCE'
  | 'CHAT_IMAGE';

export interface MediaAssetView {
  id: string;
  ownerId: string;
  entityType: MediaEntityType;
  entityId?: string | null;
  contentType: string;
  fileSize: number;
  url: string;
  createdAt: string;
}

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

/** Resolves relative `/api/...` media URLs against the active API origin safely. */
export function resolveMediaUrl(url?: string | null): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  if (/^(https?:|file:|data:|content:|blob:)/i.test(trimmed)) return trimmed;
  const baseUrl = environment?.apiUrl ?? '';
  if (!baseUrl) return trimmed;
  return trimmed.startsWith('/')
    ? `${baseUrl}${trimmed}`
    : `${baseUrl}/${trimmed}`;
}

/** Validates image MIME type, extension fallback, and the 5 MB server cap. */
export function validateImageUploadInput(params: {
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
}): string {
  const rawMime = (params.mimeType ?? '').toLowerCase().trim();
  const name = (params.fileName ?? '').toLowerCase().trim();
  const normalizedMime =
    rawMime && ALLOWED_IMAGE_MIME_TYPES.has(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : name.endsWith('.png')
        ? 'image/png'
        : name.endsWith('.webp')
          ? 'image/webp'
          : name.endsWith('.jpg') || name.endsWith('.jpeg')
            ? 'image/jpeg'
            : rawMime;

  if (!normalizedMime || !ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
    throw new Error('Only JPEG, PNG, and WebP photos are supported.');
  }
  if (
    typeof params.fileSize === 'number' &&
    params.fileSize > MAX_IMAGE_UPLOAD_BYTES
  ) {
    throw new Error('Photo must be 5 MB or smaller. Choose a smaller image.');
  }
  if (typeof params.fileSize === 'number' && params.fileSize <= 0) {
    throw new Error('Selected photo file is empty.');
  }
  return normalizedMime;
}

function buildUploadForm(params: {
  uri: string;
  file?: Blob;
  fileName?: string;
  mimeType: string;
  entityType: MediaEntityType;
  entityId?: string;
}): FormData {
  const form = new FormData();
  const safeName = params.fileName || `photo-${Date.now()}.jpg`;
  if (params.file) {
    form.append('file', params.file, safeName);
  } else {
    form.append('file', {
      uri: params.uri,
      name: safeName,
      type: params.mimeType,
    } as unknown as Blob);
  }
  form.append('entityType', params.entityType);
  if (params.entityId) {
    form.append('entityId', params.entityId);
  }
  return form;
}

function parseErrorDetail(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { detail?: string; title?: string };
    if (parsed?.detail) return parsed.detail;
    if (parsed?.title) return parsed.title;
  } catch {
    // Non-JSON response falls through to status message.
  }
  if (status === 401) return 'Your session expired. Sign in again to upload.';
  return `Upload failed (${status}). Please try again.`;
}

function uploadWithXhr(params: {
  url: string;
  token?: string;
  form: FormData;
  onProgress?: (percent: number) => void;
}): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', params.url);
    if (params.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    }
    if (xhr.upload && params.onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(
            99,
            Math.max(1, Math.round((event.loaded / event.total) * 100)),
          );
          params.onProgress?.(pct);
        }
      };
    }
    xhr.onload = () => {
      resolve({ status: xhr.status, responseText: xhr.responseText ?? '' });
    };
    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading photo. Check your connection and retry.',
        ),
      );
    };
    xhr.ontimeout = () => {
      reject(
        new Error('Photo upload timed out. Check your connection and retry.'),
      );
    };
    xhr.timeout = 60_000;
    xhr.send(params.form);
  });
}

async function sendUploadOnce(params: {
  uri: string;
  file?: Blob;
  fileName?: string;
  mimeType: string;
  entityType: MediaEntityType;
  entityId?: string;
  token?: string;
  onProgress?: (percent: number) => void;
}): Promise<{ status: number; responseText: string }> {
  const targetUrl = `${environment.apiUrl}/api/v1/media/upload`;
  const form = buildUploadForm(params);
  if (params.onProgress && typeof XMLHttpRequest !== 'undefined') {
    return uploadWithXhr({
      url: targetUrl,
      token: params.token,
      form,
      onProgress: params.onProgress,
    });
  }
  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: params.token
      ? { Authorization: `Bearer ${params.token}` }
      : undefined,
    body: form,
  });
  return { status: res.status, responseText: await res.text() };
}

export async function uploadImageFile(params: {
  uri: string;
  file?: Blob;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  entityType: MediaEntityType;
  entityId?: string;
  onProgress?: (percent: number) => void;
}): Promise<MediaAssetView> {
  const mimeType = validateImageUploadInput({
    mimeType: params.mimeType,
    fileName: params.fileName,
    fileSize: params.fileSize,
  });
  params.onProgress?.(5);

  let creds = await readCredentials();
  let attempt = await sendUploadOnce({
    ...params,
    mimeType,
    token: creds?.accessToken,
  });

  if (attempt.status === 401) {
    // Trigger locked refresh flow via lightweight authenticated probe before one retry.
    try {
      await apiJson('/api/v1/users/me');
      creds = await readCredentials();
      if (creds?.accessToken) {
        attempt = await sendUploadOnce({
          ...params,
          mimeType,
          token: creds.accessToken,
        });
      }
    } catch {
      throw new Error('Your session expired. Sign in again to upload.');
    }
  }

  if (attempt.status < 200 || attempt.status >= 300) {
    throw new Error(parseErrorDetail(attempt.status, attempt.responseText));
  }

  params.onProgress?.(100);
  return JSON.parse(attempt.responseText) as MediaAssetView;
}

export async function listEntityMedia(
  entityType: MediaEntityType,
  entityId: string,
): Promise<MediaAssetView[]> {
  return apiJson<MediaAssetView[]>(
    `/api/v1/media/entity/${entityType}/${entityId}`,
  );
}
