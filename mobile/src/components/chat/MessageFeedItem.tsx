import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ChatMessageView } from '../../api/chat';
import type { CallType } from '../../api/calls';
import { resolveMediaUrl } from '../../api/media';
import { AuthImage } from '../AuthImage';
import { palette } from '../theme';
import { AnimatedPressable } from '../ui';
import { VoiceMessageBubble } from './VoiceMessageBubble';

export function formatMessageDayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round(
    (startOfDay(now) - startOfDay(date)) / 86_400_000,
  );
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export function MessageFeedItem({
  msg,
  previousSentAt,
  isMe,
  onCallBack,
  onPreviewImage,
}: {
  msg: ChatMessageView;
  previousSentAt?: string;
  isMe: boolean;
  onCallBack: (type: CallType) => void;
  onPreviewImage: (uri: string, caption?: string) => void;
}) {
  const showDayDivider =
    !previousSentAt ||
    new Date(previousSentAt).toDateString() !==
      new Date(msg.sentAt).toDateString();

  const resolvedType =
    msg.messageType ??
    (msg.body.startsWith('📞') || msg.body.startsWith('📹')
      ? 'CALL_LOG'
      : 'TEXT');

  const isCallRecord = resolvedType === 'CALL_LOG';
  const isVoiceNote = resolvedType === 'VOICE_NOTE';
  const isImage = resolvedType === 'IMAGE';
  const timeText = new Date(msg.sentAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isVideoCall = msg.callType === 'VIDEO' || msg.body.startsWith('📹');
  const isMissedOrDeclined =
    msg.callStatus === 'MISSED' || msg.callStatus === 'DECLINED';
  const resolvedMedia = resolveMediaUrl(msg.mediaUrl);

  return (
    <View style={styles.rowWrap}>
      {showDayDivider && (
        <View style={styles.dayPillWrap}>
          <View style={styles.dayPill}>
            <Text style={styles.dayText}>
              {formatMessageDayLabel(msg.sentAt)}
            </Text>
          </View>
        </View>
      )}

      {isCallRecord ? (
        <View style={styles.callCard}>
          <View
            style={[
              styles.callIconCircle,
              {
                backgroundColor: isMissedOrDeclined
                  ? '#FEF2F2'
                  : isVideoCall
                    ? '#EFF6FF'
                    : '#F0FDF4',
              },
            ]}
          >
            <Ionicons
              name={isVideoCall ? 'videocam' : 'call'}
              size={18}
              color={
                isMissedOrDeclined
                  ? '#DC2626'
                  : isVideoCall
                    ? '#2563EB'
                    : '#16A34A'
              }
            />
          </View>
          <View style={styles.callInfo}>
            <Text style={styles.callTitle}>{msg.body}</Text>
            <Text style={styles.callMeta}>
              In-app private call · {timeText}
            </Text>
          </View>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={
              isVideoCall ? 'Video call back' : 'Voice call back'
            }
            onPress={() => onCallBack(isVideoCall ? 'VIDEO' : 'VOICE')}
            style={styles.callBackBtn}
          >
            <Text style={styles.callBackText}>Call back</Text>
          </AnimatedPressable>
        </View>
      ) : (
        <View
          style={[
            styles.bubbleWrap,
            { alignSelf: isMe ? 'flex-end' : 'flex-start' },
          ]}
        >
          {!isMe && <Text style={styles.senderLabel}>{msg.senderName}</Text>}

          <View
            style={[
              styles.bubble,
              isMe ? styles.myBubble : styles.peerBubble,
              isImage && styles.imageBubble,
            ]}
          >
            {isVoiceNote ? (
              <VoiceMessageBubble
                mediaUrl={msg.mediaUrl}
                durationSec={msg.mediaDurationSec}
                isMe={isMe}
              />
            ) : isImage && resolvedMedia ? (
              <View style={styles.imageStack}>
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="View photo full screen"
                  onPress={() =>
                    onPreviewImage(
                      resolvedMedia,
                      msg.body && msg.body !== 'Photo' ? msg.body : undefined,
                    )
                  }
                >
                  <AuthImage
                    uri={resolvedMedia}
                    style={styles.photoThumb}
                    resizeMode="cover"
                  />
                </AnimatedPressable>
                {!!msg.body && msg.body !== 'Photo' && (
                  <Text
                    style={[
                      styles.bubbleText,
                      styles.photoCaption,
                      { color: isMe ? palette.white : palette.ink },
                    ]}
                  >
                    {msg.body}
                  </Text>
                )}
              </View>
            ) : (
              <Text
                style={[
                  styles.bubbleText,
                  { color: isMe ? palette.white : palette.ink },
                ]}
              >
                {msg.body}
              </Text>
            )}
          </View>

          <View
            style={[
              styles.metaRow,
              { alignSelf: isMe ? 'flex-end' : 'flex-start' },
            ]}
          >
            <Text style={styles.timeText}>{timeText}</Text>
            {isMe && (
              <Ionicons
                name={msg.readAt ? 'checkmark-done' : 'checkmark'}
                size={13}
                color={msg.readAt ? '#168A55' : palette.muted}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rowWrap: {
    gap: 8,
  },
  dayPillWrap: {
    alignItems: 'center',
    marginVertical: 4,
  },
  dayPill: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dayText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  callCard: {
    alignSelf: 'center',
    marginVertical: 2,
    width: '92%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  callIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callInfo: {
    flex: 1,
    gap: 2,
  },
  callTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
  },
  callMeta: {
    fontSize: 11,
    color: palette.muted,
  },
  callBackBtn: {
    backgroundColor: palette.yellow,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  callBackText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: palette.ink,
  },
  bubbleWrap: {
    maxWidth: '84%',
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: palette.muted,
    marginBottom: 3,
    marginLeft: 4,
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  myBubble: {
    backgroundColor: palette.ink,
    borderBottomRightRadius: 4,
  },
  peerBubble: {
    backgroundColor: palette.white,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  imageBubble: {
    padding: 6,
    overflow: 'hidden',
  },
  imageStack: {
    gap: 6,
  },
  photoThumb: {
    width: 224,
    height: 172,
    borderRadius: 13,
    backgroundColor: '#E5E7EB',
  },
  photoCaption: {
    paddingHorizontal: 6,
    paddingBottom: 4,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
    marginHorizontal: 4,
  },
  timeText: {
    fontSize: 10.5,
    color: palette.muted,
  },
});
