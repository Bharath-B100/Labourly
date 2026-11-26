import { apiJson, environment } from './client';
import { readCredentials } from '../auth/credentials';

export type MediaEntityType =
  'REQUIREMENT' | 'WORKER_PORTFOLIO' | 'PROFILE_AVATAR' | 'DISPUTE_EVIDENCE';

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

export async function uploadImageFile(params: {
  uri: string;
  fileName?: string;
  mimeType?: string;
  entityType: MediaEntityType;
  entityId?: string;
}): Promise<MediaAssetView> {
  const creds = await readCredentials();
  const form = new FormData();
  form.append('file', {
    uri: params.uri,
    name: params.fileName || `photo-${Date.now()}.jpg`,
    type: params.mimeType || 'image/jpeg',
  } as unknown as Blob);
  form.append('entityType', params.entityType);
  if (params.entityId) {
    form.append('entityId', params.entityId);
  }

  const res = await fetch(`${environment.apiUrl}/api/v1/media/upload`, {
    method: 'POST',
    headers: creds?.accessToken
      ? { Authorization: `Bearer ${creds.accessToken}` }
      : undefined,
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Upload failed (${res.status})`);
  }
  return (await res.json()) as MediaAssetView;
}

export async function listEntityMedia(
  entityType: MediaEntityType,
  entityId: string,
): Promise<MediaAssetView[]> {
  return apiJson<MediaAssetView[]>(
    `/api/v1/media/entity/${entityType}/${entityId}`,
  );
}
