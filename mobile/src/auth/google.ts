import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { publicJson } from '../api/client';
import { credentialsSchema, type Credentials } from './credentials';

export const GOOGLE_CLIENT_ID =
  '208033395266-ejqs8vqco559j25r4bugo2kj6co45bvl.apps.googleusercontent.com';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GIS_LOAD_TIMEOUT_MS = 15_000;
// The free Render instance may sleep; allow enough time for its first login
// challenge to start the service and connect to its database.
const LOGIN_REQUEST_TIMEOUT_MS = 90_000;

export type GoogleChallenge = { challenge: string; nonce: string };

type GoogleBridge = {
  signIn(
    clientId: string,
    nonce: string,
  ): Promise<{ cancelled: boolean; idToken?: string }>;
  clearSession(): Promise<void>;
};

export interface GoogleIdentityApi {
  initialize(config: {
    client_id: string;
    nonce: string;
    callback: (response: { credential?: string }) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: 'popup' | 'redirect';
    use_fedcm_for_button?: boolean;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      width?: number;
      logo_alignment?: 'left' | 'center';
    },
  ): void;
  disableAutoSelect?(): void;
}

function getWebGoogleIdentity(): GoogleIdentityApi | null {
  const g = (
    globalThis as { google?: { accounts?: { id?: GoogleIdentityApi } } }
  ).google;
  return g?.accounts?.id ?? null;
}

function bridge() {
  return requireOptionalNativeModule<GoogleBridge>('LabourlyGoogle');
}

let pending = false;
let gisScriptPromise: Promise<GoogleIdentityApi> | null = null;

export async function requestGoogleChallenge(): Promise<GoogleChallenge> {
  return publicJson<GoogleChallenge>(
    '/api/v1/auth/google/challenge',
    {},
    LOGIN_REQUEST_TIMEOUT_MS,
  );
}

export async function exchangeGoogleIdToken(
  idToken: string,
  challenge: string,
): Promise<Credentials> {
  return credentialsSchema.parse(
    await publicJson(
      '/api/v1/auth/google',
      { idToken, challenge },
      LOGIN_REQUEST_TIMEOUT_MS,
    ),
  );
}

export function loadGoogleIdentityScript(): Promise<GoogleIdentityApi> {
  const existing = getWebGoogleIdentity();
  if (existing) return Promise.resolve(existing);
  if (gisScriptPromise) return gisScriptPromise;
  if (typeof document === 'undefined') {
    return Promise.reject(
      new Error('Google sign-in is only available in a browser.'),
    );
  }
  gisScriptPromise = new Promise<GoogleIdentityApi>((resolve, reject) => {
    let settled = false;
    const scriptId = 'labourly-gis-script';
    const existingScript = document.getElementById(
      scriptId,
    ) as HTMLScriptElement | null;
    const script = existingScript ?? document.createElement('script');

    const cleanup = () => {
      clearTimeout(timer);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      gisScriptPromise = null;
      if (!existingScript && script.parentNode) {
        script.parentNode.removeChild(script);
      }
      reject(new Error(message));
    };
    const onLoad = () => {
      if (settled) return;
      const api = getWebGoogleIdentity();
      if (!api) {
        fail('Google sign-in library loaded without an active client.');
        return;
      }
      settled = true;
      cleanup();
      resolve(api);
    };
    const onError = () => {
      fail('Could not load Google sign-in. Check your connection and retry.');
    };
    const timer = setTimeout(() => {
      fail('Google sign-in took too long to load. Please retry.');
    }, GIS_LOAD_TIMEOUT_MS);

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    if (!existingScript) {
      script.id = scriptId;
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
  return gisScriptPromise;
}

export async function googleCredentials() {
  if (Platform.OS === 'web') {
    throw new Error(
      'Use the Google sign-in button on the page to sign in on web.',
    );
  }
  const native = bridge();
  if (!native)
    throw new Error(
      'Google sign-in needs the updated Android app. Install the latest Labourly build.',
    );
  if (pending) throw new Error('Sign-in is already in progress.');
  pending = true;
  try {
    const challenge = await requestGoogleChallenge();
    const result = await native.signIn(GOOGLE_CLIENT_ID, challenge.nonce);
    if (result.cancelled) return null;
    if (!result.idToken)
      throw new Error('Google did not return a sign-in token. Please retry.');
    return await exchangeGoogleIdToken(result.idToken, challenge.challenge);
  } finally {
    pending = false;
  }
}

export async function clearGoogleSession() {
  if (Platform.OS === 'web') {
    try {
      getWebGoogleIdentity()?.disableAutoSelect?.();
    } catch {
      // Ignore cleanup errors when the GIS script is not loaded.
    }
    return;
  }
  await bridge()?.clearSession();
}
