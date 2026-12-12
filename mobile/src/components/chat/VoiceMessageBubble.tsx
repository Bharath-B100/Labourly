import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { resolveMediaUrl } from '../../api/media';
import {
  formatAudioClock,
  pauseChatAudioPlayback,
  playChatAudio,
  resumeChatAudioPlayback,
  seekChatAudioPlayback,
  setChatAudioPlaybackSpeed,
  stopChatAudioPlayback,
} from '../../utils/chatAudio';
import { palette } from '../theme';
import { AnimatedPressable } from '../ui';

const WAVE_BARS = [
  0.35, 0.65, 0.9, 0.5, 0.78, 0.42, 0.95, 0.68, 0.55, 0.85, 0.48, 0.72, 0.88,
  0.4, 0.62, 0.8, 0.45, 0.92, 0.58, 0.7, 0.52, 0.84, 0.6, 0.38,
];

const SPEEDS = [1, 1.5, 2] as const;

let activeVoiceUri: string | null = null;
const activeSwitchListeners = new Set<(uri: string | null) => void>();

function notifyVoiceOwner(uri: string | null) {
  activeVoiceUri = uri;
  activeSwitchListeners.forEach((fn) => fn(uri));
}

export function VoiceMessageBubble({
  mediaUrl,
  durationSec,
  isMe,
}: {
  mediaUrl?: string | null;
  durationSec?: number | null;
  isMe: boolean;
}) {
  const resolvedUrl = resolveMediaUrl(mediaUrl);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [totalMs, setTotalMs] = useState(
    Math.max(1000, (durationSec ?? 1) * 1000),
  );
  const [speedIdx, setSpeedIdx] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const onOwnerChange = (owner: string | null) => {
      if (owner !== resolvedUrl && mounted.current) {
        setIsPlaying(false);
        setIsLoaded(false);
        setLoading(false);
      }
    };
    activeSwitchListeners.add(onOwnerChange);
    return () => {
      mounted.current = false;
      activeSwitchListeners.delete(onOwnerChange);
      if (activeVoiceUri === resolvedUrl) {
        notifyVoiceOwner(null);
        void stopChatAudioPlayback();
      }
    };
  }, [resolvedUrl]);

  const handleTogglePlay = async () => {
    if (!resolvedUrl) {
      Alert.alert(
        'Voice note unavailable',
        'Audio attachment link is missing for this message.',
      );
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      await pauseChatAudioPlayback().catch(() => {});
      return;
    }
    if (
      isLoaded &&
      activeVoiceUri === resolvedUrl &&
      positionMs < totalMs - 200
    ) {
      setIsPlaying(true);
      await resumeChatAudioPlayback().catch(() => {});
      return;
    }

    notifyVoiceOwner(resolvedUrl);
    setLoading(true);
    try {
      await playChatAudio(resolvedUrl, SPEEDS[speedIdx]!, (status) => {
        if (!mounted.current) return;
        setLoading(false);
        setIsLoaded(status.isLoaded);
        setIsPlaying(status.isPlaying);
        setPositionMs(status.positionMs);
        if (status.durationMs > 0) {
          setTotalMs(status.durationMs);
        }
        if (status.didJustFinish) {
          setIsPlaying(false);
          setPositionMs(0);
        }
      });
    } catch (err) {
      if (!mounted.current) return;
      setLoading(false);
      setIsPlaying(false);
      setIsLoaded(false);
      notifyVoiceOwner(null);
      Alert.alert(
        'Could not play voice note',
        err instanceof Error
          ? err.message
          : 'Unable to stream audio right now.',
      );
    }
  };

  const handleCycleSpeed = async () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (activeVoiceUri === resolvedUrl && isLoaded) {
      await setChatAudioPlaybackSpeed(SPEEDS[nextIdx]!).catch(() => {});
    }
  };

  const handleSeekBar = async (barIndex: number) => {
    const targetMs = Math.round(
      ((barIndex + 0.5) / WAVE_BARS.length) * totalMs,
    );
    setPositionMs(targetMs);
    if (activeVoiceUri === resolvedUrl && isLoaded) {
      await seekChatAudioPlayback(targetMs).catch(() => {});
    }
  };

  const progress =
    totalMs > 0 ? Math.min(1, Math.max(0, positionMs / totalMs)) : 0;
  const activeBars = Math.round(progress * WAVE_BARS.length);
  const displaySec =
    isPlaying || positionMs > 0
      ? Math.round(positionMs / 1000)
      : Math.max(1, durationSec ?? Math.round(totalMs / 1000));

  return (
    <View style={styles.container}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause voice note' : 'Play voice note'}
        onPress={() => void handleTogglePlay()}
        style={[
          styles.playBtn,
          { backgroundColor: isMe ? palette.yellow : palette.ink },
        ]}
      >
        {loading ? (
          <ActivityIndicator
            size="small"
            color={isMe ? palette.ink : palette.white}
          />
        ) : (
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={18}
            color={isMe ? palette.ink : palette.white}
          />
        )}
      </AnimatedPressable>

      <View style={styles.middle}>
        <View style={styles.waveform}>
          {WAVE_BARS.map((height, idx) => {
            const played = idx < activeBars;
            return (
              <AnimatedPressable
                key={idx}
                onPress={() => void handleSeekBar(idx)}
                style={styles.barHitbox}
              >
                <View
                  style={[
                    styles.bar,
                    {
                      height: Math.round(6 + height * 16),
                      backgroundColor: played
                        ? isMe
                          ? palette.yellow
                          : palette.ink
                        : isMe
                          ? 'rgba(255,255,255,0.36)'
                          : '#D1D5DB',
                    },
                  ]}
                />
              </AnimatedPressable>
            );
          })}
        </View>
        <View style={styles.metaRow}>
          <Text
            style={[
              styles.durationText,
              { color: isMe ? '#D1D5DB' : palette.muted },
            ]}
          >
            {formatAudioClock(displaySec)}
            {durationSec && (isPlaying || positionMs > 0)
              ? ` / ${formatAudioClock(durationSec)}`
              : ''}
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`Playback speed ${SPEEDS[speedIdx]}x`}
            onPress={() => void handleCycleSpeed()}
            style={[
              styles.speedBadge,
              {
                backgroundColor: isMe ? 'rgba(255,255,255,0.16)' : '#F3F4F6',
              },
            ]}
          >
            <Text
              style={[
                styles.speedText,
                { color: isMe ? '#FFFFFF' : palette.ink },
              ]}
            >
              {SPEEDS[speedIdx]}x
            </Text>
          </AnimatedPressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 215,
    paddingVertical: 2,
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {
    flex: 1,
    gap: 5,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 24,
  },
  barHitbox: {
    paddingHorizontal: 1,
    paddingVertical: 3,
    justifyContent: 'center',
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  durationText: {
    fontSize: 11,
    fontWeight: '700',
  },
  speedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  speedText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
});
