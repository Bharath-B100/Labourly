import { apiJson, environment } from './client';
import { multipartUploadWithAuth } from './multipartUpload';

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
    if (parsed?.detail && parsed.detail.trim()) return parsed.detail.trim();
    if (parsed?.title && parsed.title.trim() && parsed.title !== 'about:blank')
      return parsed.title.trim();
  } catch {
    // Non-JSON response falls through to status message.
  }
  if (status === 0) {
    return 'Upload was blocked by a network or server restriction (CORS). Check your connection and retry.';
  }
  if (status === 400) {
    return 'Invalid photo or upload request (HTTP 400). Try another JPEG, PNG, or WebP image.';
  }
  if (status === 401) return 'Your session expired. Sign in again to upload.';
  if (status === 403) {
    return 'You do not have permission to upload to this conversation or profile (HTTP 403).';
  }
  if (status === 404) {
    return 'Upload endpoint or target chat was not found (HTTP 404).';
  }
  if (status === 413) {
    return 'Photo is too large (maximum 5 MB). Choose a smaller image.';
  }
  if (status === 415) {
    return 'Unsupported image format. Only JPEG, PNG, and WebP photos are allowed.';
  }
  if (status === 429) {
    return 'Too many upload attempts. Please wait a moment and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return `Media server or storage is temporarily unavailable (HTTP ${status}). Please try again in a moment.`;
  }
  if (status >= 500) {
    return `Server error while saving the photo (HTTP ${status}). Please try again later.`;
  }
  return `Upload failed (HTTP ${status}). Please try again.`;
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

  const attempt = await multipartUploadWithAuth({
    endpoint: '/api/v1/media/upload',
    buildForm: () => buildUploadForm({ ...params, mimeType }),
    hasBlobFile: Boolean(params.file),
    timeoutMs: 60_000,
    networkErrorMessage:
      'Network error while uploading photo. Check your connection and retry.',
    timeoutErrorMessage:
      'Photo upload timed out (server took too long to respond). Please try again.',
    onProgress: params.onProgress,
  });

  if (attempt.status < 200 || attempt.status >= 300) {
    throw new Error(parseErrorDetail(attempt.status, attempt.responseText));
  }

  let parsed: Partial<MediaAssetView> | null = null;
  try {
    parsed = JSON.parse(attempt.responseText) as Partial<MediaAssetView>;
  } catch {
    throw new Error(
      'Server returned an unreadable upload response. Please try again.',
    );
  }

  if (!parsed?.id || !parsed?.url) {
    throw new Error(
      'Server did not return a valid photo URL after upload. Please try again.',
    );
  }

  params.onProgress?.(100);
  return parsed as MediaAssetView;
}

export async function listEntityMedia(
  entityType: MediaEntityType,
  entityId: string,
): Promise<MediaAssetView[]> {
  return apiJson<MediaAssetView[]>(
    `/api/v1/media/entity/${entityType}/${entityId}`,
  );
}
