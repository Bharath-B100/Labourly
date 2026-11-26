import { AccessibilityInfo } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { SupportedLanguage } from '../hooks/useAppLanguage';

const SPEECH_LOCALE: Record<SupportedLanguage, string> = {
  ta: 'ta-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  en: 'en-IN',
};

interface ExpoSpeechNativeModule {
  speak: (
    id: string,
    text: string,
    options: { language?: string; rate?: number; pitch?: number },
  ) => void;
  stop: () => Promise<void> | void;
}

function getNativeSpeech(): ExpoSpeechNativeModule | null {
  try {
    const mod =
      requireOptionalNativeModule<ExpoSpeechNativeModule>('ExpoSpeech');
    if (mod && typeof mod.speak === 'function') {
      return mod;
    }
  } catch {
    // fallback below
  }
  return null;
}

export function speakJobText(
  text: string,
  language: SupportedLanguage,
  onDone?: () => void,
): void {
  const locale = SPEECH_LOCALE[language] ?? 'en-IN';
  const nativeSpeech = getNativeSpeech();
  if (nativeSpeech) {
    try {
      void nativeSpeech.stop();
      nativeSpeech.speak(String(Date.now()), text, {
        language: locale,
        rate: 0.92,
        pitch: 1.0,
      });
      return;
    } catch {
      // fall through
    }
  }

  // Web Speech API fallback when running on web
  const synth = (
    globalThis as unknown as {
      speechSynthesis?: {
        cancel: () => void;
        speak: (u: unknown) => void;
      };
      SpeechSynthesisUtterance?: new (t: string) => {
        lang: string;
        rate: number;
        onend?: () => void;
      };
    }
  ).speechSynthesis;
  const Utterance = (
    globalThis as unknown as {
      SpeechSynthesisUtterance?: new (t: string) => {
        lang: string;
        rate: number;
        onend?: () => void;
      };
    }
  ).SpeechSynthesisUtterance;

  if (synth && Utterance) {
    try {
      synth.cancel();
      const u = new Utterance(text);
      u.lang = locale;
      u.rate = 0.92;
      if (onDone) u.onend = onDone;
      synth.speak(u);
      return;
    } catch {
      // fall through
    }
  }

  try {
    AccessibilityInfo.announceForAccessibility(text);
  } catch {
    // safe no-op
  }
}

export function stopSpeaking(): void {
  const nativeSpeech = getNativeSpeech();
  if (nativeSpeech) {
    try {
      void nativeSpeech.stop();
    } catch {
      // ignore
    }
  }
  const synth = (
    globalThis as unknown as { speechSynthesis?: { cancel: () => void } }
  ).speechSynthesis;
  if (synth) {
    try {
      synth.cancel();
    } catch {
      // ignore
    }
  }
}
