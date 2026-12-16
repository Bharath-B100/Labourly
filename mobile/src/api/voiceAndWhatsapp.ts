import { apiJson } from './client';
import { multipartUploadWithAuth } from './multipartUpload';

export interface VoiceSearchResult {
  tradeCode: string | null;
  cityHint: string | null;
  tradeId: string | null;
  tradeName: string | null;
}

export interface VoiceQuickPhrase {
  key: string;
  tamilPhrase: string;
  englishPhrase: string;
  tradeCode: string;
  cityHint: string;
}

export interface WhatsAppPreferencesView {
  whatsappOptIn: boolean;
  preferredLanguage: 'ta' | 'en' | 'kn' | 'hi';
  providerConfigured: boolean;
  optInUpdatedAt: string | null;
}

export async function parseVoiceSearchAudio(
  fileUri: string,
  mimeType: string,
  lang = 'ta-IN',
): Promise<VoiceSearchResult> {
  const fileName = `search-${Date.now()}.${mimeType.includes('webm') ? 'webm' : 'm4a'}`;
  const attempt = await multipartUploadWithAuth({
    endpoint: '/api/v1/voice/parse-search',
    buildForm: () => {
      const form = new FormData();
      form.append('audio', {
        uri: fileUri,
        name: fileName,
        type: mimeType,
      } as unknown as Blob);
      form.append('lang', lang);
      return form;
    },
    timeoutMs: 30_000,
    networkErrorMessage:
      'Network error while running voice search. Check your connection and retry.',
    timeoutErrorMessage: 'Voice search timed out. Please try again.',
  });
  if (attempt.status < 200 || attempt.status >= 300) {
    let message: string | undefined;
    try {
      const errBody = JSON.parse(attempt.responseText) as { message?: string };
      message = errBody?.message;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message || `Voice search unavailable (${attempt.status})`);
  }
  return JSON.parse(attempt.responseText) as VoiceSearchResult;
}

export function getVoiceQuickPhrases(): Promise<VoiceQuickPhrase[]> {
  return apiJson<VoiceQuickPhrase[]>('/api/v1/voice/quick-phrases');
}

export function getWhatsAppPreferences(): Promise<WhatsAppPreferencesView> {
  return apiJson<WhatsAppPreferencesView>(
    '/api/v1/notifications/whatsapp-preferences',
  );
}

export function updateWhatsAppOptIn(
  optIn: boolean,
  preferredLanguage: 'ta' | 'en' | 'kn' | 'hi',
): Promise<WhatsAppPreferencesView> {
  return apiJson<WhatsAppPreferencesView>(
    '/api/v1/notifications/whatsapp-optin',
    {
      method: 'PUT',
      body: JSON.stringify({ optIn, preferredLanguage }),
    },
  );
}
