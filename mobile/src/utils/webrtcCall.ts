import React from 'react';
import {
  PermissionsAndroid,
  Platform,
  View,
  type ViewStyle,
} from 'react-native';
import {
  requireNativeViewManager,
  requireOptionalNativeModule,
} from 'expo-modules-core';
import type { CallType, IceServerConfig } from '../api/calls';

export interface RtcIceCandidateEvent {
  sdpMid: string;
  sdpMLineIndex: number;
  candidate: string;
}

type RtcEventSub = { remove: () => void };

interface LabourlyRtcNativeModule {
  createOffer: (
    callType: CallType,
    iceServers: IceServerConfig[],
  ) => Promise<{ sdp: string }>;
  acceptOffer: (
    callType: CallType,
    offerSdp: string,
    iceServers: IceServerConfig[],
  ) => Promise<{ sdp: string }>;
  setRemoteAnswer: (answerSdp: string) => Promise<void>;
  addIceCandidate: (
    sdpMid: string,
    sdpMLineIndex: number,
    candidate: string,
  ) => Promise<void>;
  setMuted: (muted: boolean) => Promise<void>;
  setSpeakerEnabled: (enabled: boolean) => Promise<void>;
  setCameraEnabled: (enabled: boolean) => Promise<void>;
  switchCamera: () => Promise<void>;
  endSession: () => Promise<void>;
  addListener?: (
    eventName: string,
    listener: (payload: never) => void,
  ) => RtcEventSub;
}

type NativeVideoProps = {
  role: 'local' | 'remote';
  mirror?: boolean;
  style?: ViewStyle;
};

let cachedVideoView: React.ComponentType<NativeVideoProps> | null | undefined;

function getNativeRtc(): LabourlyRtcNativeModule | null {
  if (Platform.OS === 'web') return null;
  try {
    return requireOptionalNativeModule<LabourlyRtcNativeModule>('LabourlyRtc');
  } catch {
    return null;
  }
}

export function getNativeRtcVideoView(): React.ComponentType<NativeVideoProps> | null {
  if (Platform.OS === 'web') return null;
  if (cachedVideoView !== undefined) return cachedVideoView;
  try {
    cachedVideoView = requireNativeViewManager<NativeVideoProps>('LabourlyRtc');
  } catch {
    cachedVideoView = null;
  }
  return cachedVideoView;
}

export function isRtcCallingSupported(): boolean {
  if (Platform.OS === 'web') {
    const g = globalThis as unknown as {
      RTCPeerConnection?: unknown;
      navigator?: { mediaDevices?: { getUserMedia?: unknown } };
    };
    return Boolean(
      g.RTCPeerConnection && g.navigator?.mediaDevices?.getUserMedia,
    );
  }
  return Boolean(getNativeRtc());
}

export async function ensureCallPermissions(callType: CallType): Promise<{
  granted: boolean;
  blocked: boolean;
}> {
  if (Platform.OS !== 'android') {
    return { granted: true, blocked: false };
  }
  const perms =
    callType === 'VIDEO'
      ? [
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          PermissionsAndroid.PERMISSIONS.CAMERA,
        ]
      : [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];

  const statuses = await Promise.all(
    perms.map((p) => PermissionsAndroid.check(p)),
  );
  if (statuses.every(Boolean)) return { granted: true, blocked: false };

  const results = await PermissionsAndroid.requestMultiple(perms);
  const values = perms.map((p) => results[p]);
  return {
    granted: values.every((v) => v === PermissionsAndroid.RESULTS.GRANTED),
    blocked: values.some(
      (v) => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
    ),
  };
}

// ── Web RTCPeerConnection fallback ───────────────────────────────────────────

let webPc: RTCPeerConnection | null = null;
let webLocalStream: MediaStream | null = null;
let webRemoteStream: MediaStream | null = null;
let webStreamsSnapshot: {
  local: MediaStream | null;
  remote: MediaStream | null;
} = { local: null, remote: null };
let webRemoteSet = false;
let webPendingIce: RTCIceCandidateInit[] = [];
const webStreamListeners = new Set<() => void>();

let nativeIceSub: RtcEventSub | null = null;
let nativeConnSub: RtcEventSub | null = null;

export function getWebMediaStreams(): {
  local: MediaStream | null;
  remote: MediaStream | null;
} {
  return webStreamsSnapshot;
}

export function subscribeWebMediaStreams(cb: () => void): () => void {
  webStreamListeners.add(cb);
  return () => {
    webStreamListeners.delete(cb);
  };
}

function notifyWebStreams() {
  webStreamsSnapshot = { local: webLocalStream, remote: webRemoteStream };
  webStreamListeners.forEach((cb) => cb());
}

function setupWebPeerConnection(
  iceServers: IceServerConfig[],
  handlers: {
    onIceCandidate: (ice: RtcIceCandidateEvent) => void;
    onConnectionState: (state: string) => void;
  },
): RTCPeerConnection {
  const pc = new RTCPeerConnection({
    iceCandidatePoolSize: 4,
    iceServers: iceServers.map((s) => ({
      urls: s.urls,
      ...(s.username ? { username: s.username } : {}),
      ...(s.credential ? { credential: s.credential } : {}),
    })),
  });
  const remoteTracks: MediaStreamTrack[] = [];

  pc.onicecandidate = (ev) => {
    if (ev.candidate && ev.candidate.candidate) {
      handlers.onIceCandidate({
        sdpMid: ev.candidate.sdpMid ?? '',
        sdpMLineIndex: ev.candidate.sdpMLineIndex ?? 0,
        candidate: ev.candidate.candidate,
      });
    }
  };
  pc.oniceconnectionstatechange = () => {
    handlers.onConnectionState(pc.iceConnectionState.toUpperCase());
  };
  pc.onconnectionstatechange = () => {
    handlers.onConnectionState(pc.connectionState.toUpperCase());
  };
  pc.ontrack = (ev) => {
    const incomingStream = ev.streams?.[0];
    if (ev.track && !remoteTracks.some((t) => t.id === ev.track.id)) {
      remoteTracks.push(ev.track);
    }
    if (incomingStream) {
      incomingStream.getTracks().forEach((track) => {
        if (!remoteTracks.some((t) => t.id === track.id)) {
          remoteTracks.push(track);
        }
      });
    }
    // Emit a fresh MediaStream instance so React effects re-bind when audio + video arrive separately.
    if (typeof MediaStream !== 'undefined' && remoteTracks.length > 0) {
      webRemoteStream = new MediaStream(remoteTracks);
    } else if (incomingStream) {
      webRemoteStream = incomingStream;
    }
    notifyWebStreams();
  };
  return pc;
}

export async function createRtcOffer(
  callType: CallType,
  iceServers: IceServerConfig[],
  handlers: {
    onIceCandidate: (ice: RtcIceCandidateEvent) => void;
    onConnectionState: (state: string) => void;
  },
): Promise<string> {
  await endRtcSession();

  const native = getNativeRtc();
  if (native) {
    if (typeof native.addListener === 'function') {
      nativeIceSub = native.addListener('onIceCandidate', ((
        ev: Partial<RtcIceCandidateEvent> | null | undefined,
      ) => {
        if (ev && typeof ev.candidate === 'string') {
          handlers.onIceCandidate({
            sdpMid: typeof ev.sdpMid === 'string' ? ev.sdpMid : '',
            sdpMLineIndex:
              typeof ev.sdpMLineIndex === 'number' ? ev.sdpMLineIndex : 0,
            candidate: ev.candidate,
          });
        }
      }) as (payload: never) => void);
      nativeConnSub = native.addListener('onConnectionState', ((
        ev: { state?: string } | null | undefined,
      ) => {
        if (ev && typeof ev.state === 'string') {
          handlers.onConnectionState(ev.state);
        }
      }) as (payload: never) => void);
    }
    const res = await native.createOffer(callType, iceServers);
    return res.sdp;
  }

  if (Platform.OS === 'web') {
    const stream = await globalThis.navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === 'VIDEO',
    });
    webLocalStream = stream;
    webPc = setupWebPeerConnection(iceServers, handlers);
    stream.getTracks().forEach((t) => webPc?.addTrack(t, stream));
    notifyWebStreams();
    const offer = await webPc.createOffer();
    await webPc.setLocalDescription(offer);
    return offer.sdp ?? '';
  }

  throw new Error(
    'Voice and video calling requires the updated Labourly Android build.',
  );
}

export async function acceptRtcOffer(
  callType: CallType,
  offerSdp: string,
  iceServers: IceServerConfig[],
  handlers: {
    onIceCandidate: (ice: RtcIceCandidateEvent) => void;
    onConnectionState: (state: string) => void;
  },
): Promise<string> {
  await endRtcSession();

  const native = getNativeRtc();
  if (native) {
    if (typeof native.addListener === 'function') {
      nativeIceSub = native.addListener('onIceCandidate', ((
        ev: Partial<RtcIceCandidateEvent> | null | undefined,
      ) => {
        if (ev && typeof ev.candidate === 'string') {
          handlers.onIceCandidate({
            sdpMid: typeof ev.sdpMid === 'string' ? ev.sdpMid : '',
            sdpMLineIndex:
              typeof ev.sdpMLineIndex === 'number' ? ev.sdpMLineIndex : 0,
            candidate: ev.candidate,
          });
        }
      }) as (payload: never) => void);
      nativeConnSub = native.addListener('onConnectionState', ((
        ev: { state?: string } | null | undefined,
      ) => {
        if (ev && typeof ev.state === 'string') {
          handlers.onConnectionState(ev.state);
        }
      }) as (payload: never) => void);
    }
    const res = await native.acceptOffer(callType, offerSdp, iceServers);
    return res.sdp;
  }

  if (Platform.OS === 'web') {
    const stream = await globalThis.navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === 'VIDEO',
    });
    webLocalStream = stream;
    webPc = setupWebPeerConnection(iceServers, handlers);
    stream.getTracks().forEach((t) => webPc?.addTrack(t, stream));
    notifyWebStreams();
    await webPc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
    webRemoteSet = true;
    for (const c of webPendingIce) {
      await webPc.addIceCandidate(c).catch(() => {});
    }
    webPendingIce = [];
    const answer = await webPc.createAnswer();
    await webPc.setLocalDescription(answer);
    return answer.sdp ?? '';
  }

  throw new Error(
    'Voice and video calling requires the updated Labourly Android build.',
  );
}

export async function applyRtcRemoteAnswer(answerSdp: string): Promise<void> {
  const native = getNativeRtc();
  if (native) {
    await native.setRemoteAnswer(answerSdp);
    return;
  }
  if (webPc) {
    await webPc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    webRemoteSet = true;
    for (const c of webPendingIce) {
      await webPc.addIceCandidate(c).catch(() => {});
    }
    webPendingIce = [];
  }
}

export async function addRtcIceCandidate(
  ice: RtcIceCandidateEvent,
): Promise<void> {
  if (!ice.candidate) return;
  const normalizedMid = ice.sdpMid || null;
  const native = getNativeRtc();
  if (native) {
    await native.addIceCandidate(
      normalizedMid ?? '',
      ice.sdpMLineIndex,
      ice.candidate,
    );
    return;
  }
  if (webPc) {
    const candidateInit: RTCIceCandidateInit = {
      sdpMid: normalizedMid,
      sdpMLineIndex: ice.sdpMLineIndex,
      candidate: ice.candidate,
    };
    if (!webRemoteSet) {
      webPendingIce.push(candidateInit);
    } else {
      await webPc.addIceCandidate(candidateInit).catch(() => {});
    }
  }
}

export async function setRtcMuted(muted: boolean): Promise<void> {
  const native = getNativeRtc();
  if (native) {
    await native.setMuted(muted);
    return;
  }
  webLocalStream?.getAudioTracks().forEach((t) => {
    t.enabled = !muted;
  });
}

export async function setRtcSpeaker(enabled: boolean): Promise<void> {
  const native = getNativeRtc();
  if (native) {
    await native.setSpeakerEnabled(enabled);
  }
}

export async function setRtcCameraEnabled(enabled: boolean): Promise<void> {
  const native = getNativeRtc();
  if (native) {
    await native.setCameraEnabled(enabled);
    return;
  }
  webLocalStream?.getVideoTracks().forEach((t) => {
    t.enabled = enabled;
  });
}

export async function switchRtcCamera(): Promise<void> {
  const native = getNativeRtc();
  if (native) {
    await native.switchCamera();
  }
}

export async function endRtcSession(): Promise<void> {
  nativeIceSub?.remove();
  nativeIceSub = null;
  nativeConnSub?.remove();
  nativeConnSub = null;

  const native = getNativeRtc();
  if (native) {
    await native.endSession().catch(() => {});
  }
  if (webPc) {
    webPc.close();
    webPc = null;
  }
  webRemoteSet = false;
  webPendingIce = [];
  webLocalStream?.getTracks().forEach((t) => t.stop());
  webLocalStream = null;
  webRemoteStream = null;
  notifyWebStreams();
}

export function RtcVideoSurface({
  role,
  mirror,
  style,
}: {
  role: 'local' | 'remote';
  mirror?: boolean;
  style?: ViewStyle;
}) {
  const NativeView = getNativeRtcVideoView();
  if (NativeView) {
    return React.createElement(NativeView, { role, mirror, style });
  }
  return React.createElement(View, { style });
}
