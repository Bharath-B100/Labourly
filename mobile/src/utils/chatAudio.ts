import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  fetchProtectedMediaBlobUrl,
  getOwnMediaAuthHeaders,
  isOwnMediaUrl,
} from '../api/authenticatedMedia';
import { apiFetch } from '../api/client';
import type { RecordedClip } from './audioRecorder';

export interface RecordingMeterEvent {
  amplitude: number;
  durationMs: number;
}

export interface PlaybackStatusEvent {
  uri: string;
  isLoaded: boolean;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  didJustFinish: boolean;
}

type AudioEventSubscription = { remove: () => void };

interface LabourlyAudioNativeModule {
  startRecording: () => Promise<{ recording: boolean }>;
  stopRecording: () => Promise<
    | { tooShort: true }
    | {
        tooShort: false;
        uri: string;
        mimeType: string;
        durationSec: number;
        fileSize: number;
      }
  >;
  cancelRecording: () => Promise<void>;
  playAsync: (
    uri: string,
    speed: number,
    headers?: Record<string, string> | null,
  ) => Promise<void>;
  pauseAsync: () => Promise<void>;
  resumeAsync: () => Promise<void>;
  seekAsync: (positionMs: number) => Promise<void>;
  setRateAsync: (speed: number) => Promise<void>;
  stopPlaybackAsync: () => Promise<void>;
  addListener?: (
    eventName: string,
    listener: (payload: never) => void,
  ) => AudioEventSubscription;
}

function getNativeAudio(): LabourlyAudioNativeModule | null {
  if (Platform.OS === 'web') return null;
  try {
    return requireOptionalNativeModule<LabourlyAudioNativeModule>(
      'LabourlyAudio',
    );
  } catch {
    return null;
  }
}

export function isVoiceRecordingSupported(): boolean {
  if (Platform.OS === 'web') {
    const g = globalThis as unknown as {
      navigator?: { mediaDevices?: { getUserMedia?: unknown } };
      MediaRecorder?: unknown;
    };
    return Boolean(g.navigator?.mediaDevices?.getUserMedia && g.MediaRecorder);
  }
  return Boolean(getNativeAudio());
}

export function formatAudioClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export async function ensureMicrophonePermission(): Promise<{
  granted: boolean;
  blocked: boolean;
}> {
  if (Platform.OS === 'web') {
    return { granted: true, blocked: false };
  }
  if (Platform.OS !== 'android') {
    return { granted: true, blocked: false };
  }
  const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  const already = await PermissionsAndroid.check(perm);
  if (already) return { granted: true, blocked: false };
  const result = await PermissionsAndroid.request(perm, {
    title: 'Microphone access',
    message:
      'Labourly needs microphone access to record voice messages in booking chat.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not now',
  });
  return {
    granted: result === PermissionsAndroid.RESULTS.GRANTED,
    blocked: result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
  };
}

export function openAppPermissionSettings(): void {
  void Linking.openSettings().catch(() => {});
}

// ── Web MediaRecorder / HTMLAudio fallback ───────────────────────────────────

let webRecorder: MediaRecorder | null = null;
let webStream: MediaStream | null = null;
let webChunks: BlobPart[] = [];
let webStartMs = 0;
let webMeterTimer: ReturnType<typeof setInterval> | null = null;

let nativeMeterSub: AudioEventSubscription | null = null;

export async function startChatVoiceRecording(
  onMeter?: (meter: RecordingMeterEvent) => void,
): Promise<void> {
  nativeMeterSub?.remove();
  nativeMeterSub = null;

  const native = getNativeAudio();
  if (native) {
    if (onMeter && typeof native.addListener === 'function') {
      nativeMeterSub = native.addListener(
        'onRecordingMeter',
        onMeter as (payload: never) => void,
      );
    }
    try {
      await native.startRecording();
    } catch (err) {
      nativeMeterSub?.remove();
      nativeMeterSub = null;
      throw err;
    }
    return;
  }

  if (Platform.OS === 'web') {
    const nav = globalThis.navigator;
    if (
      !nav?.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      throw new Error('Voice recording is not supported in this browser.');
    }
    const stream = await nav.mediaDevices.getUserMedia({ audio: true });
    webStream = stream;
    webChunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : 'audio/ogg';
    const recorder = new MediaRecorder(stream, { mimeType });
    webRecorder = recorder;
    webStartMs = Date.now();
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) webChunks.push(ev.data);
    };
    recorder.start(150);
    if (onMeter) {
      webMeterTimer = setInterval(() => {
        onMeter({
          amplitude: 0.35 + Math.random() * 0.45,
          durationMs: Date.now() - webStartMs,
        });
      }, 140);
    }
    return;
  }

  throw new Error(
    'Voice recording requires the updated Labourly Android build.',
  );
}

export async function stopChatVoiceRecording(): Promise<
  { tooShort: true } | { tooShort: false; clip: RecordedClip }
> {
  nativeMeterSub?.remove();
  nativeMeterSub = null;

  const native = getNativeAudio();
  if (native) {
    const res = await native.stopRecording();
    if (res.tooShort) return { tooShort: true };
    return {
      tooShort: false,
      clip: {
        uri: res.uri,
        mimeType: res.mimeType,
        durationSec: res.durationSec,
        fileSize: res.fileSize,
      },
    };
  }

  if (Platform.OS === 'web' && webRecorder) {
    if (webMeterTimer) {
      clearInterval(webMeterTimer);
      webMeterTimer = null;
    }
    const rec = webRecorder;
    const stream = webStream;
    const elapsedMs = Math.max(0, Date.now() - webStartMs);
    webRecorder = null;
    webStream = null;

    const blob = await new Promise<Blob>((resolve) => {
      rec.onstop = () => {
        const mime = rec.mimeType || 'audio/webm';
        resolve(new Blob(webChunks, { type: mime }));
        webChunks = [];
      };
      rec.stop();
    });
    stream?.getTracks().forEach((t) => t.stop());

    if (blob.size < 256 || elapsedMs < 600) {
      return { tooShort: true };
    }
    const uri = URL.createObjectURL(blob);
    return {
      tooShort: false,
      clip: {
        uri,
        mimeType: blob.type || 'audio/webm',
        durationSec: Math.max(1, Math.round(elapsedMs / 1000)),
        file: blob,
        fileSize: blob.size,
      },
    };
  }

  return { tooShort: true };
}

export async function cancelChatVoiceRecording(): Promise<void> {
  nativeMeterSub?.remove();
  nativeMeterSub = null;

  const native = getNativeAudio();
  if (native) {
    await native.cancelRecording().catch(() => {});
    return;
  }

  if (webMeterTimer) {
    clearInterval(webMeterTimer);
    webMeterTimer = null;
  }
  if (webRecorder) {
    try {
      webRecorder.stop();
    } catch {
      // ignore
    }
    webRecorder = null;
  }
  webStream?.getTracks().forEach((t) => t.stop());
  webStream = null;
  webChunks = [];
}

// ── Playback controller ──────────────────────────────────────────────────────

let webAudio: HTMLAudioElement | null = null;
let webBlobUrl: string | null = null;
let nativeStatusSub: AudioEventSubscription | null = null;

export async function playChatAudio(
  uri: string,
  speed: number,
  onStatus: (status: PlaybackStatusEvent) => void,
): Promise<void> {
  nativeStatusSub?.remove();
  nativeStatusSub = null;

  const native = getNativeAudio();
  if (native) {
    const startNative = async (headers?: Record<string, string> | null) => {
      if (typeof native.addListener === 'function') {
        nativeStatusSub?.remove();
        nativeStatusSub = native.addListener('onPlaybackStatus', ((
          ev: PlaybackStatusEvent,
        ) => {
          onStatus(ev);
          if (ev.didJustFinish) {
            nativeStatusSub?.remove();
            nativeStatusSub = null;
          }
        }) as (payload: never) => void);
      }
      await native.playAsync(uri, speed, headers ?? null);
    };
    const headers = await getOwnMediaAuthHeaders(uri);
    try {
      await startNative(headers);
    } catch (err) {
      if (!isOwnMediaUrl(uri)) throw err;
      await apiFetch('/api/v1/users/me', { method: 'GET' }, 15_000).catch(
        () => undefined,
      );
      const freshHeaders = await getOwnMediaAuthHeaders(uri);
      await startNative(freshHeaders);
    }
    return;
  }

  if (Platform.OS === 'web' && typeof Audio !== 'undefined') {
    await stopChatAudioPlayback();
    let playUri = uri;
    if (isOwnMediaUrl(uri)) {
      playUri = await fetchProtectedMediaBlobUrl(uri);
      webBlobUrl = playUri;
    }
    const audio = new Audio(playUri);
    audio.playbackRate = speed;
    webAudio = audio;
    const emit = (didJustFinish: boolean) =>
      onStatus({
        uri,
        isLoaded: true,
        isPlaying: !audio.paused && !audio.ended,
        positionMs: Math.round(audio.currentTime * 1000),
        durationMs: Math.max(
          1,
          Math.round(
            (Number.isFinite(audio.duration) ? audio.duration : 0) * 1000,
          ),
        ),
        didJustFinish,
      });
    audio.ontimeupdate = () => emit(false);
    audio.onended = () => emit(true);
    audio.onerror = () =>
      onStatus({
        uri,
        isLoaded: false,
        isPlaying: false,
        positionMs: 0,
        durationMs: 0,
        didJustFinish: true,
      });
    await audio.play();
    emit(false);
    return;
  }

  throw new Error(
    'Audio playback requires the updated Labourly Android build.',
  );
}

export async function pauseChatAudioPlayback(): Promise<void> {
  const native = getNativeAudio();
  if (native) {
    await native.pauseAsync();
    return;
  }
  webAudio?.pause();
}

export async function resumeChatAudioPlayback(): Promise<void> {
  const native = getNativeAudio();
  if (native) {
    await native.resumeAsync();
    return;
  }
  if (webAudio) {
    await webAudio.play();
  }
}

export async function seekChatAudioPlayback(positionMs: number): Promise<void> {
  const native = getNativeAudio();
  if (native) {
    await native.seekAsync(positionMs);
    return;
  }
  if (webAudio) {
    webAudio.currentTime = Math.max(0, positionMs / 1000);
  }
}

export async function setChatAudioPlaybackSpeed(speed: number): Promise<void> {
  const native = getNativeAudio();
  if (native) {
    await native.setRateAsync(speed);
    return;
  }
  if (webAudio) {
    webAudio.playbackRate = speed;
  }
}

export async function stopChatAudioPlayback(): Promise<void> {
  nativeStatusSub?.remove();
  nativeStatusSub = null;

  const native = getNativeAudio();
  if (native) {
    await native.stopPlaybackAsync().catch(() => {});
    return;
  }
  if (webAudio) {
    webAudio.pause();
    webAudio.src = '';
    webAudio = null;
  }
  if (webBlobUrl && typeof URL?.revokeObjectURL === 'function') {
    URL.revokeObjectURL(webBlobUrl);
    webBlobUrl = null;
  }
}
