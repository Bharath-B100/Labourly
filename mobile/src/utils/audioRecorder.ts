import { apiFetch } from '../api/client';

export interface RecordedClip {
  uri: string;
  mimeType: string;
  durationSec: number;
  file?: Blob;
  fileSize?: number;
}

/**
 * Uploads a recorded audio voice note (.m4a / .webm) to POST /api/v1/media/upload
 * under entityType=VOICE_NOTE and returns its relative media URL.
 */
export async function uploadVoiceNote(
  clip: RecordedClip,
  entityId?: string,
): Promise<string> {
  const ext = clip.mimeType.includes('webm')
    ? 'webm'
    : clip.mimeType.includes('ogg')
      ? 'ogg'
      : 'm4a';
  const fileName = `voice-${Date.now()}.${ext}`;
  const form = new FormData();
  if (clip.file) {
    form.append('file', clip.file, fileName);
  } else {
    form.append('file', {
      uri: clip.uri,
      name: fileName,
      type: clip.mimeType,
    } as unknown as Blob);
  }
  form.append('entityType', 'VOICE_NOTE');
  if (entityId) {
    form.append('entityId', entityId);
  }
  const res = await apiFetch(
    '/api/v1/media/upload',
    {
      method: 'POST',
      body: form,
    },
    30_000,
  );
  if (!res.ok) {
    let detail = `Voice note upload failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string; title?: string };
      if (errBody?.detail) detail = errBody.detail;
      else if (errBody?.title) detail = errBody.title;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }
  const json = (await res.json()) as { url: string };
  return json.url;
}
