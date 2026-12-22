import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  answerCallSession,
  declineCallSession,
  endCallSession,
  getCallIceServers,
  getCallSessionState,
  getIncomingCall,
  sendCallSignal,
  startCallSession,
  type CallSessionView,
  type CallSignalView,
  type CallType,
  type IceServerConfig,
} from '../../api/calls';
import { readCredentials } from '../../auth/credentials';
import { useSession } from '../../auth/session';
import {
  formatAudioClock,
  openAppPermissionSettings,
} from '../../utils/chatAudio';
import { subscribeChatStream } from '../../utils/chatStream';
import {
  acceptRtcOffer,
  addRtcIceCandidate,
  applyRtcRemoteAnswer,
  createRtcOffer,
  endRtcSession,
  ensureCallPermissions,
  getWebMediaStreams,
  isRtcCallingSupported,
  RtcVideoSurface,
  setRtcCameraEnabled,
  setRtcMuted,
  setRtcSpeaker,
  subscribeWebMediaStreams,
  switchRtcCamera,
  type RtcIceCandidateEvent,
} from '../../utils/webrtcCall';
import { palette } from '../theme';
import { AnimatedPressable } from '../ui';

export interface StartCallInput {
  threadId: string;
  peerName: string;
  requirementTitle: string;
  callType: CallType;
}

export type CallPhase =
  'idle' | 'outgoing_ringing' | 'incoming_ringing' | 'connecting' | 'active';

export interface CallControllerValue {
  phase: CallPhase;
  activeCall: CallSessionView | null;
  streamConnected: boolean;
  initiateCall: (input: StartCallInput) => Promise<void>;
  receiveIncomingCall: (incoming: CallSessionView) => void;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  hangUpCall: () => Promise<void>;
  muted: boolean;
  speakerOn: boolean;
  cameraEnabled: boolean;
  elapsedSec: number;
  connectionNote: string;
  toggleMute: () => Promise<void>;
  toggleSpeaker: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  flipCamera: () => Promise<void>;
}

const CallControllerContext = createContext<CallControllerValue | null>(null);

const FALLBACK_ICE: IceServerConfig[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

function parseIcePayload(payload: string): RtcIceCandidateEvent | null {
  try {
    const parsed = JSON.parse(payload) as Partial<RtcIceCandidateEvent>;
    if (typeof parsed.candidate === 'string') {
      return {
        sdpMid: typeof parsed.sdpMid === 'string' ? parsed.sdpMid : '',
        sdpMLineIndex:
          typeof parsed.sdpMLineIndex === 'number' ? parsed.sdpMLineIndex : 0,
        candidate: parsed.candidate,
      };
    }
  } catch {
    // ignore malformed ICE JSON
  }
  return null;
}

function WebAudioPlayback({ stream }: { stream: MediaStream | null }) {
  const audioRef = useRef<{
    srcObject?: MediaStream | null;
    muted?: boolean;
    play?: () => Promise<void>;
  } | null>(null);
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = false;
    if (stream && typeof el.play === 'function') {
      void el.play().catch(() => undefined);
    }
  }, [stream]);

  if (Platform.OS !== 'web' || !stream) return null;
  return React.createElement('audio', {
    ref: audioRef,
    autoPlay: true,
    playsInline: true,
    style: {
      position: 'absolute',
      width: 1,
      height: 1,
      opacity: 0,
      pointerEvents: 'none',
    },
  });
}

function WebVideoPreview({
  stream,
  muted,
  mirror,
  style,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  style?: Record<string, unknown>;
}) {
  const videoRef = useRef<{
    srcObject?: MediaStream | null;
    muted?: boolean;
    play?: () => Promise<void>;
  } | null>(null);
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = Boolean(muted);
    if (stream && typeof el.play === 'function') {
      void el.play().catch(() => undefined);
    }
  }, [stream, muted]);

  if (Platform.OS !== 'web' || !stream) return null;
  return React.createElement('video', {
    ref: videoRef,
    autoPlay: true,
    playsInline: true,
    muted: Boolean(muted),
    style: {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      transform: mirror ? 'scaleX(-1)' : undefined,
      ...style,
    },
  });
}

function useCallControllerState(): CallControllerValue {
  const queryClient = useQueryClient();
  const session = useSession((s) => s.session);
  const accountId = session?.userId;
  const completed = session?.onboardingState === 'COMPLETED';
  const isJest =
    typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [activeCall, setActiveCall] = useState<CallSessionView | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [connectionNote, setConnectionNote] = useState('');

  const phaseRef = useRef<CallPhase>('idle');
  const callRef = useRef<CallSessionView | null>(null);
  const callIdRef = useRef<string | null>(null);
  const remoteAnswerApplied = useRef(false);
  const lastSignalId = useRef(0);
  const seenSignals = useRef<Set<number>>(new Set());
  const pendingOutgoingIce = useRef<RtcIceCandidateEvent[]>([]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    callRef.current = activeCall;
    callIdRef.current = activeCall?.id ?? null;
  }, [activeCall]);

  const invalidateThreadQueries = useCallback(
    (threadId?: string) => {
      if (!accountId) return;
      void queryClient.invalidateQueries({
        queryKey: ['chat-threads', accountId],
      });
      if (threadId) {
        void queryClient.invalidateQueries({
          queryKey: ['chat-thread', accountId, threadId],
        });
      }
    },
    [accountId, queryClient],
  );

  const cleanupCallLocally = useCallback(
    async (endedThreadId?: string) => {
      await endRtcSession();
      callRef.current = null;
      callIdRef.current = null;
      remoteAnswerApplied.current = false;
      lastSignalId.current = 0;
      seenSignals.current.clear();
      pendingOutgoingIce.current = [];
      setMuted(false);
      setSpeakerOn(false);
      setCameraEnabled(true);
      setElapsedSec(0);
      setConnectionNote('');
      setActiveCall(null);
      setPhase('idle');
      invalidateThreadQueries(endedThreadId);
    },
    [invalidateThreadQueries],
  );

  // Immediately clear any ringing/active call UI if the user logs out mid-call
  useEffect(() => {
    if (
      !accountId &&
      (phaseRef.current !== 'idle' || callIdRef.current !== null)
    ) {
      void cleanupCallLocally();
    }
  }, [accountId, cleanupCallLocally]);

  const applySignalList = useCallback(
    async (signals: CallSignalView[] | undefined) => {
      if (!signals || signals.length === 0) return;
      for (const sig of signals) {
        if (sig.id > lastSignalId.current) {
          lastSignalId.current = sig.id;
        }
        if (seenSignals.current.has(sig.id)) continue;
        seenSignals.current.add(sig.id);
        if (sig.senderId === accountId) continue;
        if (sig.signalType === 'ICE_CANDIDATE') {
          const parsed = parseIcePayload(sig.payload);
          if (parsed) {
            await addRtcIceCandidate(parsed).catch(() => {});
          }
        }
      }
    },
    [accountId],
  );

  const handleSignalSync = useCallback(
    async (updated: CallSessionView) => {
      if (updated.id !== callIdRef.current) return;
      setActiveCall(updated);
      if (
        updated.status === 'ENDED' ||
        updated.status === 'DECLINED' ||
        updated.status === 'MISSED' ||
        updated.status === 'CANCELLED'
      ) {
        await cleanupCallLocally(updated.threadId);
        return;
      }
      if (
        updated.status === 'ACTIVE' &&
        updated.answerSdp &&
        !remoteAnswerApplied.current &&
        updated.callerId === accountId
      ) {
        remoteAnswerApplied.current = true;
        setPhase('connecting');
        setConnectionNote('Connecting audio/video…');
        try {
          await applyRtcRemoteAnswer(updated.answerSdp);
        } catch {
          setConnectionNote(
            'Could not finish call handshake. Check your network and retry.',
          );
        }
      }
      await applySignalList(updated.signals);
    },
    [accountId, applySignalList, cleanupCallLocally],
  );

  const pushLocalIce = useCallback(async (ice: RtcIceCandidateEvent) => {
    if (!ice.candidate) return;
    const id = callIdRef.current;
    if (!id) {
      pendingOutgoingIce.current.push(ice);
      return;
    }
    await sendCallSignal(id, 'ICE_CANDIDATE', JSON.stringify(ice)).catch(
      () => {},
    );
  }, []);

  const handleIceConnectionState = useCallback((state: string) => {
    const upper = state.toUpperCase();
    if (upper === 'CONNECTED' || upper === 'COMPLETED') {
      setPhase('active');
      setConnectionNote('');
    } else if (upper === 'CHECKING' || upper === 'CONNECTING') {
      setPhase((prev) => (prev === 'active' ? prev : 'connecting'));
      setConnectionNote('Connecting audio/video…');
    } else if (upper === 'FAILED') {
      setPhase('connecting');
      setConnectionNote(
        'Audio/video blocked by network. Try Wi-Fi or configure a TURN relay server.',
      );
    } else if (upper === 'DISCONNECTED') {
      setConnectionNote('Reconnecting audio/video…');
    }
  }, []);

  const initiateCall = useCallback(
    async ({
      threadId,
      peerName,
      requirementTitle,
      callType,
    }: StartCallInput) => {
      if (phaseRef.current !== 'idle') {
        Alert.alert(
          'Call in progress',
          'Finish your current call before starting a new one.',
        );
        return;
      }
      if (!isRtcCallingSupported()) {
        Alert.alert(
          'Calling requires the updated Android build',
          'This build does not include the native WebRTC calling engine. Install the latest Labourly APK to place voice and video calls.',
        );
        return;
      }
      const perm = await ensureCallPermissions(callType);
      if (!perm.granted) {
        Alert.alert(
          callType === 'VIDEO'
            ? 'Camera & microphone permission required'
            : 'Microphone permission required',
          perm.blocked
            ? 'Permission was denied permanently. Open App Settings to enable access for calls.'
            : 'Allow access to place private in-app calls.',
          perm.blocked
            ? [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: openAppPermissionSettings },
              ]
            : undefined,
        );
        return;
      }

      remoteAnswerApplied.current = false;
      lastSignalId.current = 0;
      seenSignals.current.clear();
      pendingOutgoingIce.current = [];
      setMuted(false);
      setSpeakerOn(callType === 'VIDEO');
      setCameraEnabled(callType === 'VIDEO');
      setElapsedSec(0);
      setConnectionNote('Ringing…');

      try {
        const iceServers = await getCallIceServers().catch(() => FALLBACK_ICE);
        const offerSdp = await createRtcOffer(callType, iceServers, {
          onIceCandidate: (ice) => {
            void pushLocalIce(ice);
          },
          onConnectionState: handleIceConnectionState,
        });
        const created = await startCallSession(threadId, callType, offerSdp);
        const enriched = {
          ...created,
          peerName: created.peerName || peerName,
          requirementTitle: created.requirementTitle || requirementTitle,
        };
        // Set refs synchronously so ICE candidates emitted before React commits never get dropped.
        callRef.current = enriched;
        callIdRef.current = created.id;
        setActiveCall(enriched);
        setPhase('outgoing_ringing');

        const queued = pendingOutgoingIce.current.splice(0);
        for (const ice of queued) {
          await sendCallSignal(
            created.id,
            'ICE_CANDIDATE',
            JSON.stringify(ice),
          ).catch(() => {});
        }
      } catch (err) {
        await cleanupCallLocally();
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to start the call right now. Check your connection and try again.';
        Alert.alert('Could not start call', msg);
      }
    },
    [cleanupCallLocally, handleIceConnectionState, pushLocalIce],
  );

  const receiveIncomingCall = useCallback((incoming: CallSessionView) => {
    if (phaseRef.current !== 'idle') return;
    lastSignalId.current = 0;
    seenSignals.current.clear();
    callRef.current = incoming;
    callIdRef.current = incoming.id;
    setActiveCall(incoming);
    setPhase('incoming_ringing');
  }, []);

  const acceptIncomingCall = useCallback(async () => {
    const incoming = callRef.current;
    if (!incoming || !incoming.offerSdp) return;
    if (!isRtcCallingSupported()) {
      Alert.alert(
        'Calling requires the updated Android build',
        'Please update Labourly to answer in-app voice and video calls.',
      );
      await declineCallSession(incoming.id).catch(() => {});
      await cleanupCallLocally(incoming.threadId);
      return;
    }

    const perm = await ensureCallPermissions(incoming.callType);
    if (!perm.granted) {
      Alert.alert(
        incoming.callType === 'VIDEO'
          ? 'Camera & microphone permission needed'
          : 'Microphone permission needed',
        perm.blocked
          ? 'Enable permissions in App Settings to answer calls.'
          : 'Permission is required to answer this call.',
        perm.blocked
          ? [
              {
                text: 'Decline',
                style: 'cancel',
                onPress: () => void declineCallSession(incoming.id),
              },
              { text: 'Open Settings', onPress: openAppPermissionSettings },
            ]
          : undefined,
      );
      return;
    }

    try {
      callRef.current = incoming;
      callIdRef.current = incoming.id;
      setPhase('connecting');
      setConnectionNote('Connecting audio/video…');
      setMuted(false);
      setSpeakerOn(incoming.callType === 'VIDEO');
      setCameraEnabled(incoming.callType === 'VIDEO');
      remoteAnswerApplied.current = true;

      const iceServers = await getCallIceServers().catch(() => FALLBACK_ICE);
      const answerSdp = await acceptRtcOffer(
        incoming.callType,
        incoming.offerSdp,
        iceServers,
        {
          onIceCandidate: (ice) => {
            void pushLocalIce(ice);
          },
          onConnectionState: handleIceConnectionState,
        },
      );
      await applySignalList(incoming.signals);

      const answered = await answerCallSession(incoming.id, answerSdp);
      callRef.current = answered;
      callIdRef.current = answered.id;
      setActiveCall(answered);
      await applySignalList(answered.signals);

      const queued = pendingOutgoingIce.current.splice(0);
      for (const ice of queued) {
        await sendCallSignal(
          incoming.id,
          'ICE_CANDIDATE',
          JSON.stringify(ice),
        ).catch(() => {});
      }
    } catch (err) {
      await endCallSession(incoming.id).catch(() => {});
      await cleanupCallLocally(incoming.threadId);
      const msg =
        err instanceof Error ? err.message : 'Unable to connect the call.';
      Alert.alert('Call failed', msg);
    }
  }, [
    applySignalList,
    cleanupCallLocally,
    handleIceConnectionState,
    pushLocalIce,
  ]);

  const declineIncomingCall = useCallback(async () => {
    const incoming = callRef.current;
    if (!incoming) return;
    await declineCallSession(incoming.id).catch(() => {});
    await cleanupCallLocally(incoming.threadId);
  }, [cleanupCallLocally]);

  const hangUpCall = useCallback(async () => {
    const current = callRef.current;
    if (!current) {
      await cleanupCallLocally();
      return;
    }
    await endCallSession(current.id).catch(() => {});
    await cleanupCallLocally(current.threadId);
  }, [cleanupCallLocally]);

  const toggleMute = useCallback(async () => {
    const next = !muted;
    setMuted(next);
    await setRtcMuted(next);
  }, [muted]);

  const toggleSpeaker = useCallback(async () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    await setRtcSpeaker(next);
  }, [speakerOn]);

  const toggleCamera = useCallback(async () => {
    const next = !cameraEnabled;
    setCameraEnabled(next);
    await setRtcCameraEnabled(next);
  }, [cameraEnabled]);

  const flipCamera = useCallback(async () => {
    await switchRtcCamera();
  }, []);

  // Live duration clock only when active call is connected
  useEffect(() => {
    if (phase !== 'active') return;
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  // Global SSE stream for instant messages + incoming/answered/ended calls
  useEffect(() => {
    if (isJest || !completed || !accountId) return;
    let cleanupStream: (() => void) | undefined;
    let cancelled = false;

    void readCredentials().then((creds) => {
      if (cancelled || !creds?.accessToken) return;
      cleanupStream = subscribeChatStream(
        creds.accessToken,
        (ev) => {
          if (ev.eventType === 'chat_message') {
            invalidateThreadQueries(ev.threadId);
          } else if (ev.eventType === 'call_invite') {
            receiveIncomingCall(ev.call);
          } else if (ev.eventType === 'call_answered') {
            void handleSignalSync(ev.call);
          } else if (ev.eventType === 'call_signal') {
            if (ev.callId === callIdRef.current) {
              void applySignalList([ev.signal]);
            }
          } else if (ev.eventType === 'call_ended') {
            if (ev.call.id === callIdRef.current) {
              void cleanupCallLocally(ev.call.threadId);
            }
          }
        },
        (connected) => setStreamConnected(connected),
      );
    });

    return () => {
      cancelled = true;
      cleanupStream?.();
    };
  }, [
    accountId,
    applySignalList,
    cleanupCallLocally,
    completed,
    handleSignalSync,
    invalidateThreadQueries,
    receiveIncomingCall,
    isJest,
  ]);

  // Fallback incoming call check (also wakes immediately on app foreground)
  useEffect(() => {
    if (isJest || !completed || !accountId || phase !== 'idle') return;
    let active = true;
    const pollIncoming = async () => {
      try {
        const incoming = await getIncomingCall();
        if (active && incoming) {
          receiveIncomingCall(incoming);
        }
      } catch {
        // non-fatal poll failure
      }
    };
    void pollIncoming();
    const interval = setInterval(() => {
      void pollIncoming();
    }, 3500);
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void pollIncoming();
      }
    });
    return () => {
      active = false;
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [accountId, completed, isJest, phase, receiveIncomingCall]);

  // Active/ringing call state + ICE candidate catch-up sync
  useEffect(() => {
    if (isJest || !completed || phase === 'idle' || !activeCall?.id) return;
    let active = true;
    const interval = setInterval(() => {
      if (!active || !callIdRef.current) return;
      void getCallSessionState(callIdRef.current, lastSignalId.current)
        .then((latest) => {
          if (active) return handleSignalSync(latest);
        })
        .catch(() => {});
    }, 1500);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [activeCall?.id, completed, handleSignalSync, isJest, phase]);

  return {
    phase,
    activeCall,
    streamConnected:
      !isJest && completed && Boolean(accountId) && streamConnected,
    initiateCall,
    receiveIncomingCall,
    acceptIncomingCall,
    declineIncomingCall,
    hangUpCall,
    muted,
    speakerOn,
    cameraEnabled,
    elapsedSec: phase === 'active' ? elapsedSec : 0,
    connectionNote,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    flipCamera,
  };
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const value = useCallControllerState();
  return (
    <CallControllerContext.Provider value={value}>
      {children}
      <CallOverlayModal controller={value} />
    </CallControllerContext.Provider>
  );
}

export function useOptionalCallController(): CallControllerValue | null {
  return useContext(CallControllerContext);
}

export function StandaloneCallHost({
  children,
}: {
  children: (controller: CallControllerValue) => React.ReactNode;
}) {
  const existing = useContext(CallControllerContext);
  if (existing) {
    return <>{children(existing)}</>;
  }
  return <LocalCallWrapper>{children}</LocalCallWrapper>;
}

function LocalCallWrapper({
  children,
}: {
  children: (controller: CallControllerValue) => React.ReactNode;
}) {
  const value = useCallControllerState();
  return (
    <>
      {children(value)}
      <CallOverlayModal controller={value} />
    </>
  );
}

function CallOverlayModal({ controller }: { controller: CallControllerValue }) {
  const {
    phase,
    activeCall,
    acceptIncomingCall,
    declineIncomingCall,
    hangUpCall,
    muted,
    speakerOn,
    cameraEnabled,
    elapsedSec,
    connectionNote,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    flipCamera,
  } = controller;

  const webStreams = useSyncExternalStore(
    subscribeWebMediaStreams,
    getWebMediaStreams,
    getWebMediaStreams,
  );

  if (phase === 'idle' || !activeCall) return null;

  const isVideo = activeCall.callType === 'VIDEO';
  const statusLabel =
    phase === 'incoming_ringing'
      ? isVideo
        ? 'Incoming private video call'
        : 'Incoming private voice call'
      : phase === 'outgoing_ringing'
        ? 'Ringing…'
        : phase === 'connecting'
          ? connectionNote || 'Connecting…'
          : `${formatAudioClock(elapsedSec)}${connectionNote ? ` · ${connectionNote}` : ''}`;

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (phase === 'incoming_ringing') {
          void declineIncomingCall();
        } else {
          void hangUpCall();
        }
      }}
    >
      <View style={styles.root}>
        {/* Dedicated remote audio sink for both voice and video calls on web */}
        {Platform.OS === 'web' && phase !== 'incoming_ringing' && (
          <WebAudioPlayback stream={webStreams.remote} />
        )}

        {/* Video surfaces behind overlays during video calls */}
        {isVideo && phase !== 'incoming_ringing' && (
          <View style={StyleSheet.absoluteFill}>
            {Platform.OS === 'web' ? (
              <WebVideoPreview stream={webStreams.remote} muted />
            ) : (
              <RtcVideoSurface role="remote" style={StyleSheet.absoluteFill} />
            )}
            {cameraEnabled && (
              <View style={styles.pipContainer}>
                {Platform.OS === 'web' ? (
                  <WebVideoPreview stream={webStreams.local} muted mirror />
                ) : (
                  <RtcVideoSurface
                    role="local"
                    mirror
                    style={StyleSheet.absoluteFill}
                  />
                )}
              </View>
            )}
          </View>
        )}

        {/* Top header */}
        <View style={styles.topBar}>
          <View style={styles.privacyChip}>
            <Ionicons name="shield-checkmark" size={14} color="#FFC928" />
            <Text style={styles.privacyText}>
              Zero-Number Sharing · Encrypted in-app
            </Text>
          </View>
          <Text style={styles.jobSubtitle} numberOfLines={1}>
            {activeCall.requirementTitle}
          </Text>
        </View>

        {/* Center Identity Area (hidden when remote video fills screen unless voice/ringing) */}
        {(!isVideo ||
          phase === 'incoming_ringing' ||
          phase === 'outgoing_ringing') && (
          <View style={styles.centerStage}>
            <View style={styles.avatarRing}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarInitial}>
                  {activeCall.peerName.charAt(0).toUpperCase() || 'L'}
                </Text>
              </View>
            </View>
            <Text style={styles.peerName}>{activeCall.peerName}</Text>
            <View style={styles.statusRow}>
              {phase === 'connecting' && (
                <ActivityIndicator size="small" color="#FFC928" />
              )}
              <Text style={styles.statusText}>{statusLabel}</Text>
            </View>
          </View>
        )}

        {isVideo && (phase === 'active' || phase === 'connecting') && (
          <View style={styles.videoStatusPill}>
            <Text style={styles.videoPeerText}>{activeCall.peerName}</Text>
            <Text style={styles.videoClockText}>{statusLabel}</Text>
          </View>
        )}

        {/* Bottom Controls */}
        {phase === 'incoming_ringing' ? (
          <View style={styles.incomingActions}>
            <View style={styles.actionColumn}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Decline call"
                onPress={() => void declineIncomingCall()}
                style={[styles.roundBtn, styles.declineBtn]}
              >
                <Ionicons name="close" size={30} color="#FFFFFF" />
              </AnimatedPressable>
              <Text style={styles.controlLabel}>Decline</Text>
            </View>
            <View style={styles.actionColumn}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Accept call"
                onPress={() => void acceptIncomingCall()}
                style={[styles.roundBtn, styles.acceptBtn]}
              >
                <Ionicons
                  name={isVideo ? 'videocam' : 'call'}
                  size={28}
                  color="#FFFFFF"
                />
              </AnimatedPressable>
              <Text style={styles.controlLabel}>Answer</Text>
            </View>
          </View>
        ) : (
          <View style={styles.activeDock}>
            <View style={styles.actionColumn}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={
                  muted ? 'Unmute microphone' : 'Mute microphone'
                }
                onPress={() => void toggleMute()}
                style={[styles.smallBtn, muted && styles.activeToggleBtn]}
              >
                <Ionicons
                  name={muted ? 'mic-off' : 'mic'}
                  size={22}
                  color={muted ? '#111827' : '#FFFFFF'}
                />
              </AnimatedPressable>
              <Text style={styles.controlLabel}>
                {muted ? 'Unmute' : 'Mute'}
              </Text>
            </View>

            <View style={styles.actionColumn}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={
                  speakerOn ? 'Earpiece audio' : 'Speakerphone'
                }
                onPress={() => void toggleSpeaker()}
                style={[styles.smallBtn, speakerOn && styles.activeToggleBtn]}
              >
                <Ionicons
                  name={speakerOn ? 'volume-high' : 'volume-medium'}
                  size={22}
                  color={speakerOn ? '#111827' : '#FFFFFF'}
                />
              </AnimatedPressable>
              <Text style={styles.controlLabel}>Speaker</Text>
            </View>

            {isVideo && (
              <>
                <View style={styles.actionColumn}>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      cameraEnabled ? 'Turn camera off' : 'Turn camera on'
                    }
                    onPress={() => void toggleCamera()}
                    style={[
                      styles.smallBtn,
                      !cameraEnabled && styles.activeToggleBtn,
                    ]}
                  >
                    <Ionicons
                      name={cameraEnabled ? 'videocam' : 'videocam-off'}
                      size={22}
                      color={!cameraEnabled ? '#111827' : '#FFFFFF'}
                    />
                  </AnimatedPressable>
                  <Text style={styles.controlLabel}>Camera</Text>
                </View>

                <View style={styles.actionColumn}>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Switch camera"
                    onPress={() => void flipCamera()}
                    style={styles.smallBtn}
                  >
                    <Ionicons name="camera-reverse" size={22} color="#FFFFFF" />
                  </AnimatedPressable>
                  <Text style={styles.controlLabel}>Flip</Text>
                </View>
              </>
            )}

            <View style={styles.actionColumn}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="End Call"
                onPress={() => void hangUpCall()}
                style={[styles.smallBtn, styles.declineBtn]}
              >
                <Ionicons
                  name="call"
                  size={24}
                  color="#FFFFFF"
                  style={{ transform: [{ rotate: '135deg' }] }}
                />
              </AnimatedPressable>
              <Text style={styles.controlLabel}>End</Text>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'space-between',
    paddingTop: 52,
    paddingBottom: 42,
    paddingHorizontal: 20,
  },
  pipContainer: {
    position: 'absolute',
    top: 108,
    right: 16,
    width: 112,
    height: 158,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: palette.yellow,
    backgroundColor: '#1F2937',
    elevation: 6,
  },
  topBar: {
    alignItems: 'center',
    gap: 6,
  },
  privacyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 201, 40, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  privacyText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
  },
  jobSubtitle: {
    color: '#D1D5DB',
    fontSize: 13,
    fontWeight: '600',
    maxWidth: '85%',
  },
  centerStage: {
    alignItems: 'center',
    gap: 14,
  },
  avatarRing: {
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: 'rgba(255, 201, 40, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 201, 40, 0.45)',
  },
  avatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 38,
    fontWeight: '800',
    color: palette.ink,
  },
  peerName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#E5E7EB',
  },
  videoStatusPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  videoPeerText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  videoClockText: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '700',
  },
  incomingActions: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
  },
  activeDock: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: 'rgba(31, 41, 55, 0.9)',
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  actionColumn: {
    alignItems: 'center',
    gap: 6,
  },
  roundBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeToggleBtn: {
    backgroundColor: '#FFFFFF',
  },
  acceptBtn: {
    backgroundColor: '#16A34A',
  },
  declineBtn: {
    backgroundColor: '#DC2626',
  },
  controlLabel: {
    color: '#E5E7EB',
    fontSize: 11.5,
    fontWeight: '600',
  },
});
