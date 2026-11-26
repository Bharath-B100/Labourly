import { environment } from '../api/client';
import { readCredentials } from '../auth/credentials';

export interface RecordedClip {
  uri: string;
  mimeType: string;
  durationSec: number;
}

/**
 * Uploads a recorded audio voice note (.m4a / .webm) to POST /api/v1/media/upload
 * under entityType=VOICE_NOTE and returns its streamable URL.
 */
export async function uploadVoiceNote(
  clip: RecordedClip,
  entityId?: string,
): Promise<string> {
  const creds = await readCredentials();
  const form = new FormData();
  form.append('file', {
    uri: clip.uri,
    name: `voice-${Date.now()}.${clip.mimeType.includes('webm') ? 'webm' : 'm4a'}`,
    type: clip.mimeType,
  } as unknown as Blob);
  form.append('entityType', 'VOICE_NOTE');
  if (entityId) {
    form.append('entityId', entityId);
  }
  const res = await fetch(`${environment.apiUrl}/api/v1/media/upload`, {
    method: 'POST',
    headers: creds?.accessToken
      ? { Authorization: `Bearer ${creds.accessToken}` }
      : undefined,
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Voice note upload failed (${res.status})`);
  }
  const json = (await res.json()) as { url: string };
  return json.url;
}
