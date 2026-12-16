import { multipartUploadWithAuth } from '../api/multipartUpload';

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
  const buildForm = () => {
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
    return form;
  };
  const attempt = await multipartUploadWithAuth({
    endpoint: '/api/v1/media/upload',
    buildForm,
    hasBlobFile: Boolean(clip.file),
    timeoutMs: 30_000,
    networkErrorMessage:
      'Network error while uploading voice note. Check your connection and retry.',
    timeoutErrorMessage:
      'Voice note upload timed out. Check your connection and retry.',
  });
  if (attempt.status < 200 || attempt.status >= 300) {
    let detail = `Voice note upload failed (${attempt.status})`;
    try {
      const errBody = JSON.parse(attempt.responseText) as {
        detail?: string;
        title?: string;
      };
      if (errBody?.detail) detail = errBody.detail;
      else if (errBody?.title) detail = errBody.title;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }
  const json = JSON.parse(attempt.responseText) as { url: string };
  return json.url;
}
