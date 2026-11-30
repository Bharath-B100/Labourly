import * as Linking from 'expo-linking';
import { environment } from '../api/http';

export type LegalDocument = 'privacy' | 'terms' | 'delete-account';

const DEFAULT_API_URL = 'https://labourly-api.onrender.com';

const DOCUMENT_PATHS: Record<LegalDocument, string> = {
  privacy: '/legal/privacy.html',
  terms: '/legal/terms.html',
  'delete-account': '/legal/delete-account.html',
};

/** Returns the public HTTPS URL for a legal or account-deletion document. */
export function legalDocumentUrl(doc: LegalDocument): string {
  const base = environment?.apiUrl || DEFAULT_API_URL;
  return `${base}${DOCUMENT_PATHS[doc]}`;
}

/** Opens a hosted legal document in the device browser, returning false if unavailable. */
export async function openLegalDocument(doc: LegalDocument): Promise<boolean> {
  try {
    await Linking.openURL(legalDocumentUrl(doc));
    return true;
  } catch {
    return false;
  }
}
