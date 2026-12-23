import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getChatThread,
  getChatThreads,
  openChatForBooking,
  sendChatMessage,
  type SendChatMessageOptions,
} from '../api/chat';
import { type MediaAssetView } from '../api/media';
import { AuthImage } from './AuthImage';
import { getMyBookings } from '../api/quotations';
import { useSession } from '../auth/session';
import { useWebShellActive } from '../web/WebShellContext';
import { uploadVoiceNote, type RecordedClip } from '../utils/audioRecorder';
import {
  cancelChatVoiceRecording,
  ensureMicrophonePermission,
  formatAudioClock,
  openAppPermissionSettings,
  pauseChatAudioPlayback,
  playChatAudio,
  startChatVoiceRecording,
  stopChatAudioPlayback,
  stopChatVoiceRecording,
} from '../utils/chatAudio';
import { pickAndUploadPhoto } from '../utils/imagePicker';
import { formatNetworkError } from '../utils/networkError';
import { ChatSafetyControls } from './ChatSafetyControls';
import {
  StandaloneCallHost,
  type CallControllerValue,
} from './chat/CallContext';
import { MessageFeedItem } from './chat/MessageFeedItem';
import { GlassCard, palette } from './theme';
import { Action, AnimatedPressable, KeyboardAvoidView } from './ui';

export interface LabourlyLiveChatProps {
  initialBookingId?: string;
  role?: 'CUSTOMER' | 'WORKER';
  onBack?: () => void;
  onGoToJobs?: () => void;
  onGoToWorkers?: () => void;
  onGoToBookings?: () => void;
  onGoToSavedWorkers?: () => void;
  onOpenBooking?: (bookingId: string) => void;
}

interface AssistantMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  action?: {
    label: string;
    onPress: () => void;
  };
}

const QUICK_REPLIES = [
  'Work location confirmed',
  'What time will you arrive?',
  'Tools & materials ready',
  'When can you start?',
  'Sharing site photo',
];

const METER_SLOTS = 12;

export function LabourlyLiveChat(props: LabourlyLiveChatProps) {
  const userId = useSession((state) => state.session?.userId);
  const webShellActive = useWebShellActive();
  return (
    <SafeAreaView
      edges={webShellActive ? ['left', 'right'] : ['top', 'left', 'right']}
      style={{
        flex: 1,
        width: '100%',
        backgroundColor: webShellActive ? '#F8FAFC' : '#FFFFFF',
      }}
    >
      <StandaloneCallHost>
        {(callController) => (
          <AccountChat
            key={userId || 'signed-out'}
            {...props}
            accountId={userId}
            callController={callController}
          />
        )}
      </StandaloneCallHost>
    </SafeAreaView>
  );
}

function makeClientMessageId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
}

function AccountChat({
  initialBookingId,
  role = 'CUSTOMER',
  accountId,
  callController,
  onBack,
  onGoToJobs,
  onGoToWorkers,
  onGoToBookings,
  onGoToSavedWorkers,
  onOpenBooking,
}: LabourlyLiveChatProps & {
  accountId?: string;
  callController: CallControllerValue;
}) {
  const isWorker = role === 'WORKER';
  const webShellActive = useWebShellActive();
  const { width } = useWindowDimensions();
  const isDesktopWeb = webShellActive && width >= 980;
  const isCompact = width < 560;
  const [activeTab, setActiveTab] = useState<'messages' | 'assistant'>(
    'messages',
  );
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [previewModal, setPreviewModal] = useState<{
    uri: string;
    caption?: string;
  } | null>(null);

  // Voice recording + staged clip state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [meterBars, setMeterBars] = useState<number[]>(() =>
    Array.from({ length: METER_SLOTS }, () => 0.25),
  );
  const [stagedVoiceClip, setStagedVoiceClip] = useState<RecordedClip | null>(
    null,
  );
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);

  // Staged photo attachment state
  const [stagedPhoto, setStagedPhoto] = useState<MediaAssetView | null>(null);
  const [photoProgress, setPhotoProgress] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState<{
    threadId: string;
    message: string;
  } | null>(null);
  const activePhotoError =
    photoError?.threadId === activeThreadId ? photoError.message : '';

  const queryClient = useQueryClient();
  const scrollViewRef = useRef<ScrollView>(null);
  const sending = useRef(false);
  const retryMessage = useRef<{
    threadId: string;
    body: string;
    clientMessageId: string;
    options?: SendChatMessageOptions;
  } | null>(null);
  const currentThread = useRef(activeThreadId);

  useEffect(() => {
    currentThread.current = activeThreadId;
  }, [activeThreadId]);

  useEffect(() => {
    return () => {
      void cancelChatVoiceRecording();
      void stopChatAudioPlayback();
    };
  }, []);

  // Assistant State
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantMessages, setAssistantMessages] = useState<
    AssistantMessage[]
  >([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Ask quick questions about locations, quotations, bookings, or private in-app calls and voice notes.',
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  ]);

  const threadsQuery = useQuery({
    enabled: !!accountId,
    queryKey: ['chat-threads', accountId],
    queryFn: getChatThreads,
    refetchInterval: callController.streamConnected ? 15_000 : 5_000,
  });

  const bookingsQuery = useQuery({
    enabled: !!accountId,
    queryKey: ['chat-available-bookings', accountId],
    queryFn: getMyBookings,
    staleTime: 30_000,
  });

  const threadDetailQuery = useQuery({
    queryKey: ['chat-thread', accountId, activeThreadId],
    queryFn: () => (activeThreadId ? getChatThread(activeThreadId) : null),
    enabled: !!accountId && !!activeThreadId,
    refetchInterval: callController.streamConnected ? 8_000 : 2_500,
  });

  // Auto-open thread if initialBookingId is provided
  useEffect(() => {
    let cancelled = false;
    if (initialBookingId && accountId) {
      void (async () => {
        try {
          const detail = await openChatForBooking(initialBookingId);
          if (cancelled || useSession.getState().session?.userId !== accountId)
            return;
          setActiveThreadId(detail.threadId);
          setActiveTab('messages');
        } catch {
          if (!cancelled)
            Alert.alert(
              'Unable to open chat',
              'The booking may be unavailable or the connection failed. Return to bookings and try again.',
            );
        }
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [initialBookingId, accountId]);

  const sendMutation = useMutation({
    mutationFn: async ({
      threadId,
      body,
      clientMessageId,
      options,
    }: {
      threadId: string;
      body: string;
      clientMessageId: string;
      options?: SendChatMessageOptions;
    }) => {
      return sendChatMessage(threadId, body, clientMessageId, options);
    },
    onSuccess: (_response, variables) => {
      if (useSession.getState().session?.userId !== accountId) return;
      if (retryMessage.current?.clientMessageId === variables.clientMessageId) {
        retryMessage.current = null;
      }
      if (currentThread.current === variables.threadId) {
        if (variables.options?.messageType === 'VOICE_NOTE') {
          setStagedVoiceClip(null);
          setPreviewPlaying(false);
        } else if (variables.options?.messageType === 'IMAGE') {
          setStagedPhoto(null);
          setMessageInput('');
        } else {
          setMessageInput((current) =>
            current.trim() === variables.body ? '' : current,
          );
        }
      }
      void queryClient.invalidateQueries({
        queryKey: ['chat-thread', accountId, variables.threadId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['chat-threads', accountId],
      });
    },
    onError: (err) => {
      if (useSession.getState().session?.userId === accountId) {
        const reason = formatNetworkError(
          err,
          'Could not confirm delivery. Check your connection before retrying.',
        );
        Alert.alert(
          'Message not confirmed',
          `Reason: ${reason}\n\nYour draft is kept. Check the conversation before retrying because the message may have reached the server.`,
        );
      }
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  const dispatchMessage = (body: string, options?: SendChatMessageOptions) => {
    if (!activeThreadId || sending.current || !threadDetailQuery.data) return;
    if (body.trim().length > 2000) {
      Alert.alert('Message too long', 'Please use 2000 characters or fewer.');
      return;
    }
    sending.current = true;
    const trimmed = body.trim();
    const sameRetry =
      retryMessage.current?.threadId === activeThreadId &&
      retryMessage.current.body === trimmed &&
      retryMessage.current.options?.messageType === options?.messageType &&
      retryMessage.current.options?.mediaUrl === options?.mediaUrl;

    if (!sameRetry) {
      retryMessage.current = {
        threadId: activeThreadId,
        body: trimmed,
        clientMessageId: makeClientMessageId(),
        options,
      };
    }
    sendMutation.mutate(retryMessage.current!);
  };

  const handleSendMessage = () => {
    if (!threadDetailQuery.data || threadDetailQuery.isError) return;
    if (stagedPhoto) {
      const caption = messageInput.trim() || 'Photo';
      dispatchMessage(caption, {
        messageType: 'IMAGE',
        mediaUrl: stagedPhoto.url,
      });
      return;
    }
    if (!messageInput.trim()) return;
    dispatchMessage(messageInput.trim());
  };

  const handleStartVoiceRecord = async () => {
    if (isRecordingVoice || uploadingVoice) return;
    const perm = await ensureMicrophonePermission();
    if (!perm.granted) {
      Alert.alert(
        'Microphone permission required',
        perm.blocked
          ? 'Microphone access was denied permanently. Open App Settings to record voice messages.'
          : 'Allow microphone access to record voice notes.',
        perm.blocked
          ? [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: openAppPermissionSettings },
            ]
          : undefined,
      );
      return;
    }
    try {
      await stopChatAudioPlayback();
      setStagedVoiceClip(null);
      setPreviewPlaying(false);
      setVoiceSeconds(0);
      setIsRecordingVoice(true);
      await startChatVoiceRecording((meter) => {
        setVoiceSeconds(Math.max(0, Math.floor(meter.durationMs / 1000)));
        setMeterBars((prev) => [...prev.slice(1), meter.amplitude]);
      });
    } catch (err) {
      setIsRecordingVoice(false);
      Alert.alert(
        'Voice recording unavailable',
        err instanceof Error
          ? err.message
          : 'Could not access microphone right now.',
      );
    }
  };

  const handleStopVoiceRecord = async (sendImmediately = false) => {
    if (!isRecordingVoice) return;
    setIsRecordingVoice(false);
    try {
      const result = await stopChatVoiceRecording();
      if (result.tooShort) {
        Alert.alert(
          'Recording too short',
          'Record for at least 1 second to send a voice note.',
        );
        return;
      }
      setStagedVoiceClip(result.clip);
      if (sendImmediately) {
        await handleSendVoiceClip(result.clip);
      }
    } catch (err) {
      Alert.alert(
        'Recording error',
        err instanceof Error ? err.message : 'Unable to save audio recording.',
      );
    }
  };

  const handleCancelVoiceRecord = async () => {
    setIsRecordingVoice(false);
    setVoiceSeconds(0);
    await cancelChatVoiceRecording();
  };

  const handleSendVoiceClip = async (clipOverride?: RecordedClip) => {
    const clip = clipOverride ?? stagedVoiceClip;
    if (!clip || !activeThreadId || uploadingVoice) return;
    setUploadingVoice(true);
    try {
      await stopChatAudioPlayback();
      setPreviewPlaying(false);
      const uploadedUrl = await uploadVoiceNote(clip, activeThreadId);
      const label = `Voice note (${formatAudioClock(clip.durationSec)})`;
      dispatchMessage(label, {
        messageType: 'VOICE_NOTE',
        mediaUrl: uploadedUrl,
        mediaDurationSec: clip.durationSec,
      });
    } catch (err) {
      Alert.alert(
        'Voice upload failed',
        err instanceof Error
          ? err.message
          : 'Could not upload your voice note. Tap Send to retry.',
      );
    } finally {
      setUploadingVoice(false);
    }
  };

  const handleTogglePreviewPlayback = async () => {
    if (!stagedVoiceClip) return;
    if (previewPlaying) {
      setPreviewPlaying(false);
      await pauseChatAudioPlayback().catch(() => {});
      return;
    }
    try {
      setPreviewPlaying(true);
      await playChatAudio(stagedVoiceClip.uri, 1, (status) => {
        if (status.didJustFinish || !status.isPlaying) {
          setPreviewPlaying(false);
        }
      });
    } catch {
      setPreviewPlaying(false);
    }
  };

  const handlePickPhotoAttachment = async () => {
    if (!activeThreadId || photoProgress !== null) return;
    const targetThreadId = activeThreadId;
    setPhotoError(null);
    setPhotoProgress(5);
    try {
      const uploaded = await pickAndUploadPhoto({
        entityType: 'CHAT_IMAGE',
        entityId: targetThreadId,
        onProgress: (pct) => setPhotoProgress(pct),
      });
      if (uploaded) {
        if (!uploaded.url) {
          throw new Error(
            'Upload completed without a valid photo URL. Please try again.',
          );
        }
        if (currentThread.current === targetThreadId) {
          setStagedPhoto(uploaded);
        }
      }
    } catch (err) {
      const reason = formatNetworkError(
        err,
        'Unable to upload photo right now. Please try again.',
      );
      setPhotoError({ threadId: targetThreadId, message: reason });
      Alert.alert('Photo upload failed', `Reason: ${reason}`);
    } finally {
      setPhotoProgress(null);
    }
  };

  const handleStartBookingChat = async (bookingId: string) => {
    try {
      const detail = await openChatForBooking(bookingId);
      if (useSession.getState().session?.userId !== accountId) return;
      setActiveThreadId(detail.threadId);
      void queryClient.invalidateQueries({
        queryKey: ['chat-threads', accountId],
      });
    } catch {
      Alert.alert(
        'Unable to open chat',
        'Please check your connection and try again.',
      );
    }
  };

  const startCall = (type: 'VOICE' | 'VIDEO') => {
    if (!activeThreadId) return;
    const thread = threadDetailQuery.data;
    const summary = (threadsQuery.data ?? []).find(
      (t) => t.threadId === activeThreadId,
    );
    void callController.initiateCall({
      threadId: activeThreadId,
      peerName:
        thread?.otherUserName || summary?.otherUserName || 'Project Contact',
      requirementTitle:
        thread?.requirementTitle || summary?.requirementTitle || 'Booking',
      callType: type,
    });
  };

  const handleAssistantSend = useCallback(
    (customPrompt?: string) => {
      const prompt = (customPrompt || assistantInput).trim();
      if (!prompt) return;

      const userMsg: AssistantMessage = {
        id: String(Date.now()),
        sender: 'user',
        text: prompt,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setAssistantMessages((prev) => [...prev, userMsg]);
      setAssistantInput('');

      setTimeout(() => {
        const lower = prompt.toLowerCase();
        let replyText = '';
        let action: { label: string; onPress: () => void } | undefined;

        if (
          lower.includes('bengaluru') ||
          lower.includes('coimbatore') ||
          lower.includes('location') ||
          lower.includes('tamil nadu')
        ) {
          replyText =
            'Choose a search location to find workers within their declared service coverage. GPS and city-centre searches do not prove district boundaries or identity verification.';
          action = onGoToWorkers
            ? { label: 'Explore Workers by Location', onPress: onGoToWorkers }
            : undefined;
        } else if (
          lower.includes('call') ||
          lower.includes('phone') ||
          lower.includes('video') ||
          lower.includes('number') ||
          lower.includes('voice')
        ) {
          replyText =
            'Use the mic button in any booking chat to record real voice notes, or tap the Voice / Video call icons in the chat header for private in-app calls without sharing phone numbers.';
          action = onGoToBookings
            ? {
                label: isWorker ? 'Check My Quotes' : 'View My Bookings',
                onPress: onGoToBookings,
              }
            : onGoToJobs
              ? {
                  label: isWorker ? 'View My Bookings' : 'View My Jobs',
                  onPress: onGoToJobs,
                }
              : undefined;
        } else if (
          lower.includes('team') ||
          lower.includes('crew') ||
          lower.includes('workers')
        ) {
          replyText =
            'Chat shows the saved team name and size when provided. Tap the contact header inside any conversation to review booking and safety details.';
          action = onGoToWorkers
            ? {
                label: isWorker
                  ? 'Browse Open Jobs'
                  : 'Explore Workers & Teams',
                onPress: onGoToWorkers,
              }
            : undefined;
        } else if (
          lower.includes('price') ||
          lower.includes('rate') ||
          lower.includes('cost') ||
          lower.includes('quotation')
        ) {
          replyText =
            'Workers provide transparent quotations. You can request fixed project pricing, per-day rates, or per-worker-per-day rates. Compare quotes freely before accepting!';
          action = onGoToJobs
            ? { label: 'Check My Jobs & Quotes', onPress: onGoToJobs }
            : undefined;
        } else {
          replyText =
            'This help guide answers common questions about locations, quotations, voice notes, and in-app calls.';
          action = onGoToWorkers
            ? {
                label: isWorker ? 'Browse Open Jobs' : 'Find & Book Workers',
                onPress: onGoToWorkers,
              }
            : undefined;
        }

        const botMsg: AssistantMessage = {
          id: String(Date.now() + 1),
          sender: 'assistant',
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          action,
        };

        setAssistantMessages((prev) => [...prev, botMsg]);
      }, 350);
    },
    [assistantInput, isWorker, onGoToBookings, onGoToJobs, onGoToWorkers],
  );

  // Filtered inbox collections (must stay above early return!)
  const rawThreads = threadsQuery.data;
  const rawBookings = bookingsQuery.data;
  const threads = useMemo(() => rawThreads ?? [], [rawThreads]);
  const bookings = useMemo(() => rawBookings ?? [], [rawBookings]);
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredThreads = useMemo(() => {
    if (!normalizedSearch) return threads;
    return threads.filter(
      (th) =>
        th.otherUserName.toLowerCase().includes(normalizedSearch) ||
        th.requirementTitle.toLowerCase().includes(normalizedSearch) ||
        (th.lastMessage ?? '').toLowerCase().includes(normalizedSearch),
    );
  }, [normalizedSearch, threads]);

  const filteredBookings = useMemo(() => {
    if (!normalizedSearch) return bookings;
    return bookings.filter(
      (b) =>
        b.requirementTitle.toLowerCase().includes(normalizedSearch) ||
        b.workerName.toLowerCase().includes(normalizedSearch),
    );
  }, [bookings, normalizedSearch]);

  const totalUnread = useMemo(
    () => threads.reduce((sum, th) => sum + (Number(th.unreadCount) || 0), 0),
    [threads],
  );

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER: Active Thread View
  // ─────────────────────────────────────────────────────────────────────────────
  if (activeThreadId) {
    const thread = threadDetailQuery.data;
    const messages = thread?.messages || [];
    const isTeam = thread?.workerType === 'TEAM' || Boolean(thread?.teamName);
    const teamSize = thread?.teamSize;
    const canSubmitComposer =
      Boolean(thread) &&
      !threadDetailQuery.isError &&
      !sendMutation.isPending &&
      !uploadingVoice &&
      (Boolean(stagedPhoto) || Boolean(messageInput.trim()));

    return (
      <KeyboardAvoidView
        style={{
          backgroundColor: '#FFFFFF',
          width: '100%',
          maxWidth: isDesktopWeb ? 1160 : 960,
          alignSelf: 'center',
          borderLeftWidth: isDesktopWeb ? 1 : 0,
          borderRightWidth: isDesktopWeb ? 1 : 0,
          borderColor: '#E5E7EB',
        }}
      >
        {/* Header */}
        <View style={styles.threadHeader}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Back to messages"
            onPress={() => {
              void handleCancelVoiceRecord();
              void stopChatAudioPlayback();
              setStagedVoiceClip(null);
              setStagedPhoto(null);
              setActiveThreadId(null);
            }}
            style={styles.headerCircleBtn}
          >
            <Ionicons name="arrow-back" size={20} color={palette.ink} />
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => setShowTeamModal(true)}
            style={styles.headerAvatar}
          >
            {isTeam ? (
              <Ionicons name="people" size={20} color={palette.ink} />
            ) : (
              <Text style={styles.headerAvatarLetter}>
                {thread?.otherUserName?.charAt(0)?.toUpperCase() || 'W'}
              </Text>
            )}
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => setShowTeamModal(true)}
            style={styles.headerTitleCol}
          >
            <View style={styles.headerNameRow}>
              <Text style={styles.headerName} numberOfLines={1}>
                {thread?.otherUserName || 'Project Contact'}
              </Text>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: callController.streamConnected
                      ? '#168A55'
                      : palette.yellow,
                  },
                ]}
              />
            </View>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {isTeam
                ? `${teamSize ? `Team of ${teamSize}` : 'Team size not provided'} · ${thread?.requirementTitle || 'Job'}`
                : `${thread?.tradeName || 'Worker'} · ${thread?.requirementTitle || 'Job'}`}
            </Text>
          </AnimatedPressable>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Voice Call"
            onPress={() => startCall('VOICE')}
            style={[styles.headerCircleBtn, { backgroundColor: '#ECFDF5' }]}
          >
            <Ionicons name="call" size={19} color="#168A55" />
          </AnimatedPressable>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Video Call"
            onPress={() => startCall('VIDEO')}
            style={[styles.headerCircleBtn, { backgroundColor: '#EFF6FF' }]}
          >
            <Ionicons name="videocam" size={20} color="#2563EB" />
          </AnimatedPressable>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="View Team & Project Details"
            onPress={() => setShowTeamModal(true)}
            style={styles.headerCircleBtn}
          >
            <Ionicons
              name="information-circle-outline"
              size={22}
              color={palette.ink}
            />
          </AnimatedPressable>
        </View>

        {/* Privacy Banner */}
        <View style={styles.privacyBanner}>
          <Ionicons name="shield-checkmark" size={13} color="#854D0E" />
          <Text style={styles.privacyBannerText} numberOfLines={1}>
            Private booking chat · Zero phone-number sharing
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Open safety options"
            onPress={() => setShowTeamModal(true)}
            style={styles.safetyPill}
          >
            <Text style={styles.safetyPillText}>Safety</Text>
          </AnimatedPressable>
        </View>

        {/* Message Feed */}
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.feedContent}
          style={styles.feedScroll}
          onContentSizeChange={() =>
            scrollViewRef.current?.scrollToEnd({ animated: true })
          }
        >
          {threadDetailQuery.isPending && (
            <ActivityIndicator
              size="small"
              color={palette.ink}
              style={{ marginTop: 20 }}
            />
          )}

          {threadDetailQuery.isError && (
            <View style={{ gap: 12, paddingTop: 12 }}>
              <Text accessibilityRole="alert" style={styles.errorAlertText}>
                Unable to load this conversation. Check your connection and
                booking access.
              </Text>
              <Action
                label="Retry conversation"
                onPress={() => {
                  void threadDetailQuery.refetch();
                }}
              />
            </View>
          )}

          {messages.length === 0 && !!thread && !threadDetailQuery.isError && (
            <View style={styles.emptyThreadBox}>
              <View style={styles.emptyThreadIcon}>
                <Ionicons
                  name="chatbubbles-outline"
                  size={34}
                  color={palette.ink}
                />
              </View>
              <Text style={styles.emptyThreadTitle}>
                Connected with {thread.otherUserName || 'your contact'}
              </Text>
              <Text style={styles.emptyThreadBody}>
                Send text messages, record voice notes, share job-site photos,
                or start an encrypted in-app voice or video call.
              </Text>
            </View>
          )}

          {messages.map((msg, idx) => (
            <MessageFeedItem
              key={msg.id}
              msg={msg}
              previousSentAt={idx > 0 ? messages[idx - 1]?.sentAt : undefined}
              isMe={msg.senderId === accountId}
              onCallBack={startCall}
              onPreviewImage={(uri, caption) =>
                setPreviewModal({ uri, caption })
              }
            />
          ))}
        </ScrollView>

        {/* Collapsible Quick Replies Strip */}
        {showSuggestions && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsContent}
            style={styles.chipsScroll}
          >
            {QUICK_REPLIES.map((chip) => (
              <AnimatedPressable
                key={chip}
                onPress={() => {
                  setMessageInput((cur) => (cur ? `${cur} ${chip}` : chip));
                  setShowSuggestions(false);
                }}
                style={styles.suggestionChip}
              >
                <Text style={styles.suggestionChipText}>{chip}</Text>
              </AnimatedPressable>
            ))}
          </ScrollView>
        )}

        {/* Staged Photo Preview */}
        {stagedPhoto && (
          <View style={styles.stagedStrip}>
            <AuthImage uri={stagedPhoto.url} style={styles.stagedPhotoThumb} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.stagedTitle}>Photo ready to send</Text>
              <Text style={styles.stagedSubtitle}>
                Add an optional caption below or tap Send
              </Text>
            </View>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Remove staged photo"
              onPress={() => setStagedPhoto(null)}
              style={styles.stagedDismissBtn}
            >
              <Ionicons name="close" size={18} color="#737373" />
            </AnimatedPressable>
          </View>
        )}

        {/* Photo Upload Progress Bar */}
        {photoProgress !== null && (
          <View style={styles.uploadBanner}>
            <ActivityIndicator size="small" color={palette.ink} />
            <Text style={styles.uploadBannerText}>
              {photoProgress >= 95
                ? 'Saving photo on server…'
                : `Uploading photo… ${photoProgress}%`}
            </Text>
          </View>
        )}

        {/* Photo Upload Failure Banner */}
        {!!activePhotoError && photoProgress === null && (
          <View
            accessibilityRole="alert"
            style={[
              styles.uploadBanner,
              {
                backgroundColor: '#FEF2F2',
                borderTopColor: '#FCA5A5',
                gap: 8,
              },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={18} color="#B91C1C" />
            <Text
              style={{
                flex: 1,
                fontSize: 12.5,
                fontWeight: '700',
                color: '#991B1B',
              }}
            >
              Photo upload failed: {activePhotoError}
            </Text>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Retry photo upload"
              onPress={() => void handlePickPhotoAttachment()}
              style={{
                backgroundColor: '#FFFFFF',
                borderColor: '#FCA5A5',
                borderWidth: 1,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Text
                style={{ fontSize: 12, fontWeight: '800', color: '#B91C1C' }}
              >
                Retry
              </Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss photo upload error"
              onPress={() => setPhotoError(null)}
            >
              <Ionicons name="close" size={18} color="#991B1B" />
            </AnimatedPressable>
          </View>
        )}

        {/* Live Voice Recording Banner */}
        {isRecordingVoice && (
          <View style={styles.recordingBanner}>
            <View style={styles.recordingLeft}>
              <View style={styles.recDot} />
              <Text style={styles.recClock}>
                {formatAudioClock(voiceSeconds)}
              </Text>
              <View style={styles.liveWaveRow}>
                {meterBars.map((amp, i) => (
                  <View
                    key={i}
                    style={[
                      styles.liveWaveBar,
                      { height: Math.round(6 + amp * 18) },
                    ]}
                  />
                ))}
              </View>
            </View>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Cancel voice recording"
              onPress={() => void handleCancelVoiceRecord()}
              style={styles.recCancelBtn}
            >
              <Ionicons name="trash-outline" size={17} color="#DC2626" />
              <Text style={styles.recCancelText}>Cancel</Text>
            </AnimatedPressable>
          </View>
        )}

        {/* Staged Recorded Voice Clip Preview (Play / Discard / Send) */}
        {stagedVoiceClip && !isRecordingVoice && (
          <View style={styles.stagedStrip}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={
                previewPlaying ? 'Pause recorded voice' : 'Play recorded voice'
              }
              onPress={() => void handleTogglePreviewPlayback()}
              style={styles.previewPlayBtn}
            >
              <Ionicons
                name={previewPlaying ? 'pause' : 'play'}
                size={16}
                color={palette.ink}
              />
            </AnimatedPressable>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.stagedTitle}>
                Voice note ({formatAudioClock(stagedVoiceClip.durationSec)})
              </Text>
              <Text style={styles.stagedSubtitle}>
                {uploadingVoice
                  ? 'Uploading & sending voice message…'
                  : 'Tap play to preview or tap Send'}
              </Text>
            </View>
            {!uploadingVoice && (
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Discard recorded voice"
                onPress={() => {
                  void stopChatAudioPlayback();
                  setPreviewPlaying(false);
                  setStagedVoiceClip(null);
                }}
                style={styles.stagedDismissBtn}
              >
                <Ionicons name="trash-outline" size={18} color="#D64545" />
              </AnimatedPressable>
            )}
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Send voice note"
              disabled={uploadingVoice || sendMutation.isPending}
              onPress={() => void handleSendVoiceClip()}
              style={styles.voiceSendPill}
            >
              {uploadingVoice ? (
                <ActivityIndicator size="small" color={palette.ink} />
              ) : (
                <>
                  <Ionicons name="send" size={15} color={palette.ink} />
                  <Text style={styles.voiceSendText}>Send</Text>
                </>
              )}
            </AnimatedPressable>
          </View>
        )}

        {/* Composer Bar */}
        <View style={styles.composerBar}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={
              isRecordingVoice ? 'Stop voice note' : 'Record voice note'
            }
            disabled={uploadingVoice}
            onPress={() => {
              if (isRecordingVoice) {
                void handleStopVoiceRecord(false);
              } else {
                void handleStartVoiceRecord();
              }
            }}
            style={[
              styles.composerRoundBtn,
              {
                backgroundColor: isRecordingVoice ? '#DC2626' : '#ECFDF5',
                borderWidth: isRecordingVoice ? 0 : 1,
                borderColor: '#A7F3D0',
              },
            ]}
          >
            <Ionicons
              name={isRecordingVoice ? 'stop' : 'mic'}
              size={20}
              color={isRecordingVoice ? '#FFFFFF' : '#168A55'}
            />
          </AnimatedPressable>

          {!isRecordingVoice && (
            <>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Attach photo"
                disabled={photoProgress !== null || sendMutation.isPending}
                onPress={() => void handlePickPhotoAttachment()}
                style={styles.composerIconBtn}
              >
                <Ionicons name="image-outline" size={21} color={palette.ink} />
              </AnimatedPressable>

              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Quick suggestions"
                onPress={() => setShowSuggestions((v) => !v)}
                style={[
                  styles.composerIconBtn,
                  showSuggestions && { backgroundColor: '#FFFBEB' },
                ]}
              >
                <Ionicons
                  name="flash-outline"
                  size={20}
                  color={showSuggestions ? '#B45309' : palette.muted}
                />
              </AnimatedPressable>
            </>
          )}

          <TextInput
            accessibilityLabel="Message text"
            maxLength={2000}
            placeholder={
              stagedPhoto ? 'Add a caption...' : 'Message or tap mic...'
            }
            placeholderTextColor={palette.muted}
            value={messageInput}
            onChangeText={setMessageInput}
            editable={!isRecordingVoice}
            style={styles.composerInput}
            multiline
          />

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            disabled={!isRecordingVoice && !canSubmitComposer}
            onPress={() => {
              if (isRecordingVoice) {
                void handleStopVoiceRecord(true);
              } else {
                handleSendMessage();
              }
            }}
            style={[
              styles.composerRoundBtn,
              {
                backgroundColor:
                  isRecordingVoice || canSubmitComposer
                    ? palette.yellow
                    : '#E8E8E8',
              },
            ]}
          >
            {sendMutation.isPending || uploadingVoice ? (
              <ActivityIndicator size="small" color={palette.ink} />
            ) : (
              <Ionicons
                name="send"
                size={18}
                color={
                  isRecordingVoice || canSubmitComposer
                    ? palette.ink
                    : palette.muted
                }
              />
            )}
          </AnimatedPressable>
        </View>

        {/* Full-screen photo lightbox */}
        {previewModal && (
          <Modal
            visible
            transparent
            animationType="fade"
            onRequestClose={() => setPreviewModal(null)}
          >
            <View style={styles.lightboxBackdrop}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Close photo preview"
                onPress={() => setPreviewModal(null)}
                style={styles.lightboxClose}
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </AnimatedPressable>
              <AuthImage
                uri={previewModal.uri}
                style={styles.lightboxImage}
                resizeMode="contain"
              />
              {!!previewModal.caption && (
                <Text style={styles.lightboxCaption}>
                  {previewModal.caption}
                </Text>
              )}
            </View>
          </Modal>
        )}

        {/* Team, Project & Conversation Safety Bottom Sheet */}
        {showTeamModal && (
          <View style={styles.modalScrim}>
            <View style={styles.bottomSheet}>
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>
                    {isTeam ? 'Team & Work Info' : 'Craftsman Info'}
                  </Text>
                  <Text style={styles.sheetSubtitle}>
                    {thread?.requirementTitle}
                  </Text>
                </View>
                <AnimatedPressable
                  onPress={() => setShowTeamModal(false)}
                  style={styles.headerCircleBtn}
                >
                  <Ionicons name="close" size={20} color={palette.ink} />
                </AnimatedPressable>
              </View>

              <ScrollView contentContainerStyle={{ gap: 14 }}>
                <View style={styles.sheetCard}>
                  <Text style={styles.sheetSectionLabel}>PRIMARY CONTACT</Text>
                  <View style={styles.sheetContactRow}>
                    <View style={styles.sheetAvatar}>
                      <Text style={styles.sheetAvatarText}>
                        {thread?.otherUserName?.charAt(0)?.toUpperCase() || 'W'}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sheetContactName}>
                        {thread?.otherUserName}
                      </Text>
                      <Text style={styles.sheetContactRole}>
                        {isTeam
                          ? `Lead Contractor · ${thread?.tradeName || 'Specialist'}`
                          : `${thread?.tradeName || 'Craftsman'}`}
                      </Text>
                    </View>
                    <View style={styles.verifiedBadge}>
                      <Text style={styles.verifiedBadgeText}>VERIFIED</Text>
                    </View>
                  </View>
                </View>

                {isTeam && (
                  <View style={styles.sheetCard}>
                    <Text style={styles.sheetSectionLabel}>
                      {teamSize
                        ? `TEAM SIZE (${teamSize} Workers)`
                        : 'Team size not provided'}
                    </Text>
                    <Text style={{ color: palette.ink, fontSize: 13.5 }}>
                      Individual team member details have not been provided.
                    </Text>
                  </View>
                )}

                <View style={styles.privacySheetCard}>
                  <View style={styles.privacySheetHead}>
                    <Ionicons
                      name="shield-checkmark"
                      size={16}
                      color="#854D0E"
                    />
                    <Text style={styles.privacySheetTitle}>
                      Zero-Number Sharing Security
                    </Text>
                  </View>
                  <Text style={styles.privacySheetBody}>
                    Personal phone numbers stay hidden by default. Send text
                    messages, voice notes, photos, or start private in-app voice
                    and video calls directly inside this booking thread.
                  </Text>
                </View>

                {!!thread && (
                  <View style={styles.sheetCard}>
                    <ChatSafetyControls threadId={activeThreadId} />
                  </View>
                )}
              </ScrollView>

              <Action
                label="Close Details"
                variant="secondary"
                onPress={() => setShowTeamModal(false)}
              />
            </View>
          </View>
        )}
      </KeyboardAvoidView>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER: Main Chat Hub (Inbox & Help Guide)
  // ─────────────────────────────────────────────────────────────────────────────
  const hubQuickLinks = [
    onGoToWorkers && {
      label: isWorker ? 'Find Jobs' : 'Find Workers',
      icon: 'search-outline' as const,
      onPress: onGoToWorkers,
    },
    onGoToJobs && {
      label: isWorker ? 'My Bookings' : 'My Jobs & Quotes',
      icon: 'briefcase-outline' as const,
      onPress: onGoToJobs,
    },
    onGoToBookings && {
      label: isWorker ? 'My Quotes' : 'Bookings',
      icon: 'calendar-outline' as const,
      onPress: onGoToBookings,
    },
    onGoToSavedWorkers && {
      label: 'Saved Workers',
      icon: 'heart-outline' as const,
      onPress: onGoToSavedWorkers,
    },
  ].filter(Boolean) as {
    label: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
    onPress: () => void;
  }[];

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: webShellActive ? '#F8FAFC' : '#FFFFFF',
      }}
    >
      <View style={[styles.hubOuter, isDesktopWeb && styles.hubOuterDesktop]}>
        <View
          style={[styles.hubHeader, isDesktopWeb && styles.hubHeaderDesktop]}
        >
          <View style={styles.hubTopLine}>
            <View style={styles.hubTitleRow}>
              {onBack && !webShellActive && (
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={onBack}
                  style={styles.headerCircleBtn}
                >
                  <Ionicons name="arrow-back" size={22} color={palette.ink} />
                </AnimatedPressable>
              )}
              <View style={{ flex: 1 }}>
                {!webShellActive && (
                  <Text accessibilityRole="header" style={styles.hubTitle}>
                    Messages
                  </Text>
                )}
                {isDesktopWeb && (
                  <Text
                    accessibilityRole="header"
                    style={styles.hubDesktopTitle}
                  >
                    Messages
                  </Text>
                )}
                <View style={styles.syncRow}>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor: callController.streamConnected
                          ? '#168A55'
                          : '#9CA3AF',
                      },
                    ]}
                  />
                  <Text style={styles.syncLabel}>
                    {callController.streamConnected
                      ? 'Live sync & calling active'
                      : 'Private booking chat & calling'}
                  </Text>
                </View>
              </View>
            </View>

            <View
              style={[
                styles.segmentBar,
                isDesktopWeb && styles.segmentBarDesktop,
              ]}
            >
              <AnimatedPressable
                onPress={() => setActiveTab('messages')}
                style={[
                  styles.segmentBtn,
                  activeTab === 'messages' && styles.segmentBtnActive,
                ]}
              >
                <View style={styles.segmentInner}>
                  <Text
                    style={[
                      styles.segmentText,
                      activeTab === 'messages' && styles.segmentTextActive,
                    ]}
                  >
                    Work Messages
                  </Text>
                  {totalUnread > 0 && (
                    <View style={styles.tabUnreadBadge}>
                      <Text style={styles.tabUnreadText}>{totalUnread}</Text>
                    </View>
                  )}
                </View>
              </AnimatedPressable>

              <AnimatedPressable
                onPress={() => setActiveTab('assistant')}
                style={[
                  styles.segmentBtn,
                  activeTab === 'assistant' && styles.segmentBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    activeTab === 'assistant' && styles.segmentTextActive,
                  ]}
                >
                  Help guide
                </Text>
              </AnimatedPressable>
            </View>
          </View>

          {hubQuickLinks.length > 0 && (
            <View style={styles.quickLinksRow}>
              {hubQuickLinks.map((item) => (
                <AnimatedPressable
                  key={item.label}
                  accessibilityRole="link"
                  onPress={item.onPress}
                  style={styles.quickLinkChip}
                >
                  <Ionicons name={item.icon} size={14} color={palette.ink} />
                  <Text style={styles.quickLinkText}>{item.label}</Text>
                </AnimatedPressable>
              ))}
            </View>
          )}
        </View>
      </View>

      {activeTab === 'messages' && (
        <ScrollView
          contentContainerStyle={[
            styles.inboxScrollContent,
            isDesktopWeb && styles.inboxScrollContentDesktop,
          ]}
          style={{
            flex: 1,
            backgroundColor: webShellActive ? '#F8FAFC' : '#F7F7F7',
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: isDesktopWeb ? 1160 : 960,
              alignSelf: 'center',
              gap: 14,
            }}
          >
            {(threads.length > 0 || bookings.length > 0) && (
              <View style={styles.searchWrap}>
                <Ionicons name="search" size={18} color={palette.muted} />
                <TextInput
                  accessibilityLabel="Search conversations"
                  placeholder="Search conversations or jobs..."
                  placeholderTextColor={palette.muted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={styles.searchInput}
                />
                {!!searchQuery && (
                  <AnimatedPressable onPress={() => setSearchQuery('')}>
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={palette.muted}
                    />
                  </AnimatedPressable>
                )}
              </View>
            )}

            {threadsQuery.isPending && (
              <ActivityIndicator
                size="large"
                color={palette.ink}
                style={{ marginTop: 24 }}
              />
            )}

            {filteredThreads.length > 0 && (
              <View style={{ gap: 10 }}>
                <Text style={styles.sectionHeading}>ACTIVE CONVERSATIONS</Text>
                {filteredThreads.map((thread) => {
                  const isTeam =
                    thread.workerType === 'TEAM' || Boolean(thread.teamName);
                  return (
                    <AnimatedPressable
                      key={thread.threadId}
                      accessibilityRole="button"
                      accessibilityLabel={`Chat with ${thread.otherUserName}`}
                      onPress={() => setActiveThreadId(thread.threadId)}
                      style={styles.threadCard}
                    >
                      <View style={styles.threadAvatar}>
                        {isTeam ? (
                          <Ionicons
                            name="people"
                            size={22}
                            color={palette.ink}
                          />
                        ) : (
                          <Text style={styles.threadAvatarLetter}>
                            {thread.otherUserName.charAt(0).toUpperCase()}
                          </Text>
                        )}
                      </View>

                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={styles.threadTopRow}>
                          <Text style={styles.threadName} numberOfLines={1}>
                            {thread.otherUserName}
                          </Text>
                          <Text style={styles.threadDate}>
                            {new Date(thread.lastMessageAt).toLocaleDateString(
                              [],
                              {
                                month: 'short',
                                day: 'numeric',
                              },
                            )}
                          </Text>
                        </View>
                        <View style={styles.jobBadgeRow}>
                          <View style={styles.jobTag}>
                            <Text style={styles.jobTagText} numberOfLines={1}>
                              {isTeam ? 'Team · ' : ''}
                              {thread.requirementTitle}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.threadPreview} numberOfLines={1}>
                          {thread.lastMessage ||
                            'No messages yet. Tap to start.'}
                        </Text>
                      </View>

                      {thread.unreadCount > 0 && (
                        <View style={styles.unreadCircle}>
                          <Text style={styles.unreadText}>
                            {thread.unreadCount > 9 ? '9+' : thread.unreadCount}
                          </Text>
                        </View>
                      )}
                    </AnimatedPressable>
                  );
                })}
              </View>
            )}

            {filteredBookings.length > 0 && (
              <View
                style={{
                  gap: 10,
                  marginTop: filteredThreads.length > 0 ? 8 : 0,
                }}
              >
                <Text style={styles.sectionHeading}>
                  START CHAT FOR BOOKED PROJECTS
                </Text>
                {filteredBookings.map((booking) => (
                  <GlassCard key={booking.id} style={styles.bookingChatCard}>
                    <View style={styles.bookingCardTop}>
                      <Text style={styles.bookingTitle} numberOfLines={2}>
                        {booking.requirementTitle}
                      </Text>
                      <View style={styles.bookingStatusPill}>
                        <Text style={styles.bookingStatusText}>
                          {booking.status}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.bookingSub}>
                      {isWorker
                        ? 'Project booking'
                        : `Worker: ${booking.workerName}`}{' '}
                      · ₹{Number(booking.amount).toLocaleString('en-IN')}
                    </Text>
                    <View style={styles.bookingChatActions}>
                      <View style={{ flex: 1 }}>
                        <Action
                          label={`Open chat · ${booking.workerName}`}
                          variant="secondary"
                          onPress={() => handleStartBookingChat(booking.id)}
                        />
                      </View>
                      {onOpenBooking && (
                        <AnimatedPressable
                          accessibilityRole="button"
                          accessibilityLabel={`View booking ${booking.requirementTitle}`}
                          onPress={() => onOpenBooking(booking.id)}
                          style={styles.bookingViewLinkBtn}
                        >
                          <Text style={styles.bookingViewLinkText}>
                            Booking
                          </Text>
                          <Ionicons
                            name="arrow-forward"
                            size={14}
                            color={palette.ink}
                          />
                        </AnimatedPressable>
                      )}
                    </View>
                  </GlassCard>
                ))}
              </View>
            )}

            {threads.length === 0 &&
              bookings.length === 0 &&
              !threadsQuery.isPending && (
                <GlassCard style={styles.emptyInboxCard}>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons
                      name="chatbubbles-outline"
                      size={30}
                      color={palette.ink}
                    />
                  </View>
                  <Text style={styles.emptyInboxTitle}>
                    No active job conversations yet
                  </Text>
                  <Text style={styles.emptyInboxBody}>
                    {isWorker
                      ? 'Once a quotation is accepted and a project is booked, you can send messages, voice notes, and private calls to your customer directly here.'
                      : 'Once a quotation is accepted and a project is booked, you can send messages, voice notes, and private calls to your workers or team directly here.'}
                  </Text>
                  <View
                    style={[
                      styles.emptyActionsRow,
                      isCompact && styles.emptyActionsRowCompact,
                    ]}
                  >
                    {onGoToWorkers && (
                      <AnimatedPressable
                        accessibilityRole="button"
                        onPress={onGoToWorkers}
                        style={[
                          styles.emptyPrimaryBtn,
                          isCompact && styles.btnFull,
                        ]}
                      >
                        <Ionicons
                          name="search-outline"
                          size={17}
                          color={palette.ink}
                        />
                        <Text style={styles.emptyPrimaryBtnText}>
                          {isWorker
                            ? 'Browse Open Opportunities'
                            : 'Find & Book Workers'}
                        </Text>
                      </AnimatedPressable>
                    )}
                    {onGoToJobs && (
                      <AnimatedPressable
                        accessibilityRole="button"
                        onPress={onGoToJobs}
                        style={[
                          styles.emptySecondaryBtn,
                          isCompact && styles.btnFull,
                        ]}
                      >
                        <Ionicons
                          name="briefcase-outline"
                          size={17}
                          color={palette.ink}
                        />
                        <Text style={styles.emptySecondaryBtnText}>
                          {isWorker
                            ? 'View My Bookings'
                            : 'View My Jobs & Quotes'}
                        </Text>
                      </AnimatedPressable>
                    )}
                  </View>
                </GlassCard>
              )}

            {(threads.length > 0 || bookings.length > 0) &&
              filteredThreads.length === 0 &&
              filteredBookings.length === 0 && (
                <View style={{ padding: 24, alignItems: 'center', gap: 6 }}>
                  <Text style={styles.emptyInboxTitle}>No matching chats</Text>
                  <Text style={styles.emptyInboxBody}>
                    Try another name or clear your search filter.
                  </Text>
                </View>
              )}
          </View>
        </ScrollView>
      )}

      {activeTab === 'assistant' && (
        <KeyboardAvoidView
          style={{
            width: '100%',
            maxWidth: isDesktopWeb ? 1160 : 960,
            alignSelf: 'center',
          }}
        >
          <ScrollView
            contentContainerStyle={styles.feedContent}
            style={{ flex: 1, backgroundColor: '#F7F7F7' }}
          >
            {assistantMessages.map((msg) => {
              const isMe = msg.sender === 'user';
              return (
                <View
                  key={msg.id}
                  style={{
                    alignSelf: isMe ? 'flex-end' : 'flex-start',
                    maxWidth: '85%',
                  }}
                >
                  <View
                    style={[
                      styles.assistantBubble,
                      {
                        backgroundColor: isMe ? palette.ink : palette.white,
                        borderBottomRightRadius: isMe ? 4 : 18,
                        borderBottomLeftRadius: !isMe ? 4 : 18,
                        borderWidth: isMe ? 0 : 1,
                        borderColor: '#E8E8E8',
                      },
                    ]}
                  >
                    {!isMe && (
                      <View style={styles.assistantHeaderRow}>
                        <Ionicons name="sparkles" size={14} color="#D97706" />
                        <Text style={styles.assistantLabel}>
                          Labourly Help Guide
                        </Text>
                      </View>
                    )}
                    <Text
                      style={{
                        color: isMe ? palette.white : palette.ink,
                        fontSize: 14.5,
                        lineHeight: 21,
                      }}
                    >
                      {msg.text}
                    </Text>
                    {msg.action && (
                      <AnimatedPressable
                        onPress={msg.action.onPress}
                        style={styles.assistantActionBtn}
                      >
                        <Text style={styles.assistantActionText}>
                          {msg.action.label} →
                        </Text>
                      </AnimatedPressable>
                    )}
                  </View>
                  <Text
                    style={{
                      fontSize: 10.5,
                      color: palette.muted,
                      marginTop: 3,
                      alignSelf: isMe ? 'flex-end' : 'flex-start',
                      marginHorizontal: 4,
                    }}
                  >
                    {msg.timestamp}
                  </Text>
                </View>
              );
            })}
          </ScrollView>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsContent}
            style={styles.chipsScroll}
          >
            {[
              'How do voice notes & private calls work?',
              'How does location matching work?',
              'How do team bookings work?',
              'How are quotations calculated?',
            ].map((prompt) => (
              <AnimatedPressable
                key={prompt}
                onPress={() => handleAssistantSend(prompt)}
                style={styles.suggestionChip}
              >
                <Text style={styles.suggestionChipText}>{prompt}</Text>
              </AnimatedPressable>
            ))}
          </ScrollView>

          <View style={styles.composerBar}>
            <TextInput
              placeholder="Ask the Labourly Help Guide..."
              placeholderTextColor={palette.muted}
              value={assistantInput}
              onChangeText={setAssistantInput}
              onSubmitEditing={() => handleAssistantSend()}
              style={styles.composerInput}
            />
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Ask assistant"
              disabled={!assistantInput.trim()}
              onPress={() => handleAssistantSend()}
              style={[
                styles.composerRoundBtn,
                {
                  backgroundColor: assistantInput.trim()
                    ? palette.yellow
                    : '#E8E8E8',
                },
              ]}
            >
              <Ionicons
                name="send"
                size={18}
                color={assistantInput.trim() ? palette.ink : palette.muted}
              />
            </AnimatedPressable>
          </View>
        </KeyboardAvoidView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  threadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E8E8E8',
    gap: 8,
  },
  headerCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: palette.ink,
  },
  headerAvatarLetter: {
    fontWeight: '800',
    color: palette.ink,
    fontSize: 16,
  },
  headerTitleCol: {
    flex: 1,
    gap: 1,
  },
  headerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerName: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
    flexShrink: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: palette.muted,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    gap: 6,
  },
  privacyBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#854D0E',
  },
  safetyPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  safetyPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  feedScroll: {
    flex: 1,
    backgroundColor: '#F7F7F7',
  },
  feedContent: {
    padding: 14,
    gap: 12,
    paddingBottom: 22,
  },
  errorAlertText: {
    color: '#D64545',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyThreadBox: {
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  emptyThreadIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyThreadTitle: {
    color: palette.ink,
    fontWeight: '800',
    fontSize: 16.5,
    textAlign: 'center',
  },
  emptyThreadBody: {
    color: palette.muted,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  chipsScroll: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E8E8E8',
    maxHeight: 48,
  },
  chipsContent: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  suggestionChip: {
    backgroundColor: '#F7F7F7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  suggestionChipText: {
    fontSize: 12,
    color: palette.ink,
    fontWeight: '600',
  },
  stagedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderTopWidth: 1,
    borderTopColor: '#FDE68A',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stagedPhotoThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
  },
  stagedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink,
  },
  stagedSubtitle: {
    fontSize: 11.5,
    color: palette.muted,
  },
  stagedDismissBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  previewPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceSendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.yellow,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  voiceSendText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: palette.ink,
  },
  uploadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F7F7F7',
    borderTopWidth: 1,
    borderTopColor: '#E8E8E8',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  uploadBannerText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: palette.ink,
  },
  recordingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderTopWidth: 1,
    borderTopColor: '#FECACA',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  recordingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
  },
  recClock: {
    color: '#991B1B',
    fontWeight: '800',
    fontSize: 14,
    minWidth: 38,
  },
  liveWaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 24,
  },
  liveWaveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: '#DC2626',
  },
  recCancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  recCancelText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 13,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E8E8E8',
    gap: 6,
  },
  composerRoundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerIconBtn: {
    width: 36,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 104,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#E8E8E8',
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: palette.ink,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  lightboxClose: {
    position: 'absolute',
    top: 46,
    right: 18,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  lightboxImage: {
    width: '100%',
    height: '78%',
  },
  lightboxCaption: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 12,
    textAlign: 'center',
  },
  modalScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 14,
    maxHeight: '86%',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: palette.ink,
  },
  sheetSubtitle: {
    fontSize: 13,
    color: palette.muted,
  },
  sheetCard: {
    backgroundColor: '#F7F7F7',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    gap: 8,
  },
  sheetSectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: palette.muted,
  },
  sheetContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sheetAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetAvatarText: {
    fontSize: 17,
    fontWeight: '800',
    color: palette.ink,
  },
  sheetContactName: {
    fontSize: 15.5,
    fontWeight: '700',
    color: palette.ink,
  },
  sheetContactRole: {
    fontSize: 12.5,
    color: palette.muted,
  },
  verifiedBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  verifiedBadgeText: {
    color: '#168A55',
    fontWeight: '700',
    fontSize: 11,
  },
  privacySheetCard: {
    backgroundColor: '#FFFBEB',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 6,
  },
  privacySheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  privacySheetTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#854D0E',
  },
  privacySheetBody: {
    fontSize: 12,
    color: '#854D0E',
    lineHeight: 18,
  },
  hubOuter: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  hubOuterDesktop: {
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 0,
    paddingHorizontal: 28,
    paddingTop: 24,
  },
  hubHeader: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 12,
  },
  hubHeaderDesktop: {
    maxWidth: 1160,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 18,
    gap: 14,
  },
  hubTopLine: {
    gap: 12,
  },
  hubTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hubTitle: {
    fontSize: 25,
    fontWeight: '800',
    color: palette.ink,
  },
  hubDesktopTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: -0.5,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  syncLabel: {
    fontSize: 12.5,
    color: '#6B7280',
    fontWeight: '600',
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBarDesktop: {
    alignSelf: 'flex-start',
    minWidth: 320,
    maxWidth: 420,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  segmentBtnActive: {
    backgroundColor: palette.ink,
  },
  segmentInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segmentText: {
    fontWeight: '700',
    fontSize: 13.5,
    color: '#4B5563',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  quickLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickLinkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 36,
  },
  quickLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: palette.ink,
  },
  tabUnreadBadge: {
    backgroundColor: palette.yellow,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  tabUnreadText: {
    color: palette.ink,
    fontSize: 10.5,
    fontWeight: '800',
  },
  inboxScrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 40,
  },
  inboxScrollContentDesktop: {
    paddingHorizontal: 28,
    paddingVertical: 18,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8E8E8',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: palette.ink,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.muted,
    letterSpacing: 0.4,
  },
  threadCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  threadAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadAvatarLetter: {
    fontSize: 18,
    fontWeight: '800',
    color: palette.ink,
  },
  threadTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  threadName: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
    flex: 1,
  },
  threadDate: {
    fontSize: 11,
    color: palette.muted,
  },
  jobBadgeRow: {
    flexDirection: 'row',
  },
  jobTag: {
    backgroundColor: '#FFF8E1',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  jobTagText: {
    fontSize: 11.5,
    color: '#8D5B00',
    fontWeight: '700',
  },
  threadPreview: {
    fontSize: 13,
    color: palette.muted,
  },
  unreadCircle: {
    backgroundColor: palette.ink,
    borderRadius: 999,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    color: palette.white,
    fontSize: 11,
    fontWeight: '800',
  },
  bookingChatCard: {
    gap: 8,
    padding: 14,
  },
  bookingCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  bookingTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: palette.ink,
    flex: 1,
  },
  bookingStatusPill: {
    backgroundColor: '#ECFDF5',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  bookingStatusText: {
    fontSize: 11,
    color: '#168A55',
    fontWeight: '800',
  },
  bookingSub: {
    fontSize: 13,
    color: palette.muted,
  },
  bookingChatActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bookingViewLinkBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bookingViewLinkText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
  },
  emptyInboxCard: {
    gap: 12,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 38,
    borderRadius: 20,
    borderColor: '#E5E7EB',
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyInboxTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: palette.ink,
    textAlign: 'center',
  },
  emptyInboxBody: {
    color: '#6B7280',
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 460,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 6,
  },
  emptyActionsRowCompact: {
    width: '100%',
    flexDirection: 'column',
  },
  emptyPrimaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: palette.yellow,
    borderWidth: 1,
    borderColor: '#E5B400',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  emptyPrimaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink,
  },
  emptySecondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  emptySecondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink,
  },
  btnFull: {
    width: '100%',
  },
  assistantBubble: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    gap: 8,
  },
  assistantHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assistantLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.muted,
  },
  assistantActionBtn: {
    backgroundColor: palette.yellow,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  assistantActionText: {
    fontWeight: '700',
    fontSize: 13,
    color: palette.ink,
  },
});
