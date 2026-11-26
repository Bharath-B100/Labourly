import { apiJson, environment } from './client';
import { readCredentials } from '../auth/credentials';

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
  const creds = await readCredentials();
  const form = new FormData();
  form.append('audio', {
    uri: fileUri,
    name: `search-${Date.now()}.${mimeType.includes('webm') ? 'webm' : 'm4a'}`,
    type: mimeType,
  } as unknown as Blob);
  form.append('lang', lang);

  const res = await fetch(`${environment.apiUrl}/api/v1/voice/parse-search`, {
    method: 'POST',
    headers: creds?.accessToken
      ? { Authorization: `Bearer ${creds.accessToken}` }
      : undefined,
    body: form,
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new Error(
      errBody?.message || `Voice search unavailable (${res.status})`,
    );
  }
  return (await res.json()) as VoiceSearchResult;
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
