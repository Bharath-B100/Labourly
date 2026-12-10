import { AnimatedPressable } from './ui';
import { useState } from 'react';
import { View, Text, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { glassSurface, GlassRim, palette } from './theme';
import type { RequirementView } from '../api/marketplace';
import { formatRequirementLocation } from '../location/formatLocation';
import { getDefaultWorkerAvatar } from '../assets/defaultAvatars';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { speakJobText, stopSpeaking } from '../utils/speech';

function tradeVisualTag(trade?: string | null): string {
  const norm = (trade || '').toLowerCase();
  if (norm.includes('carpent')) return '🪵';
  if (norm.includes('plumb')) return '🔧';
  if (norm.includes('electr')) return '⚡';
  if (norm.includes('mason') || norm.includes('brick')) return '🧱';
  if (norm.includes('paint')) return '🎨';
  if (norm.includes('weld')) return '🔥';
  return '🛠️';
}

export function RequirementCard({
  requirement,
  onPress,
  embedded = false,
  statusLabel,
}: {
  requirement: RequirementView;
  onPress?: () => void;
  embedded?: boolean;
  statusLabel?: string;
}) {
  const router = useRouter();
  const { language, t } = useAppLanguage();
  const [readingAloud, setReadingAloud] = useState(false);

  const date = (value: string) =>
    new Date(value).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const locationText = formatRequirementLocation(
    requirement.city,
    requirement.district,
    requirement.state,
  );

  const spokenSummary =
    language === 'ta'
      ? `${requirement.title}. ${requirement.trade} வேலை. இடம்: ${locationText}. தேவைப்படும் ஆட்கள்: ${requirement.workerCount}.`
      : language === 'kn'
        ? `${requirement.title}. ${requirement.trade} ಕೆಲಸ. ಸ್ಥಳ: ${locationText}. ಬೇಕಾದ ಕಾರ್ಮಿಕರು: ${requirement.workerCount}.`
        : language === 'hi'
          ? `${requirement.title}. ${requirement.trade} का काम। स्थान: ${locationText}। आवश्यक श्रमिक: ${requirement.workerCount}।`
          : `${requirement.title}. ${requirement.trade} work at ${locationText}. ${requirement.workerCount} worker${requirement.workerCount > 1 ? 's' : ''} needed.`;

  const handleToggleListen = () => {
    const next = !readingAloud;
    setReadingAloud(next);
    if (next) {
      speakJobText(spokenSummary, language, () => setReadingAloud(false));
    } else {
      stopSpeaking();
    }
  };

  const rows: [React.ComponentProps<typeof Ionicons>['name'], string][] = [
    ['location-outline', locationText],
    [
      'people-outline',
      `${requirement.workerCount} worker${requirement.workerCount > 1 ? 's' : ''} needed`,
    ],
    [
      'calendar-outline',
      `${date(requirement.startsAt)} – ${date(requirement.endsAt)}`,
    ],
  ];

  return (
    <AnimatedPressable
      onPress={onPress ?? (() => router.push(`/requirement/${requirement.id}`))}
      accessibilityRole="button"
      accessibilityLabel={`View ${requirement.title}`}
      className="active:opacity-80"
      style={[
        !embedded && glassSurface,
        {
          padding: embedded ? 4 : 18,
          marginBottom: embedded ? 4 : 16,
          borderWidth: embedded ? 0 : 1.5,
          borderColor: '#D1D5DB',
        },
      ]}
    >
      {!embedded && <GlassRim />}

      {/* Top Row: Visual Trade Photo + Title + Arrow */}
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        {!embedded && (
          <Image
            source={getDefaultWorkerAvatar(requirement.trade)}
            style={{
              width: 64,
              height: 64,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: '#FFCC25',
              backgroundColor: '#F3F4F6',
            }}
            accessibilityIgnoresInvertColors
          />
        )}

        <View style={{ flex: 1, gap: 6 }}>
          <Text
            style={{
              fontSize: 19,
              fontWeight: '800',
              color: palette.ink,
              lineHeight: 24,
            }}
          >
            {requirement.title}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Text
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 16,
                fontSize: 12,
                fontWeight: '700',
                color:
                  requirement.status === 'CANCELLED' ? '#202326' : palette.ink,
                backgroundColor:
                  requirement.status === 'OPEN' ? '#FFCC25' : '#E5E7EB',
              }}
            >
              {statusLabel ??
                {
                  DRAFT: 'Draft — not published',
                  OPEN: 'Accepting quotes',
                  CLOSED: 'Closed to new quotes',
                  CANCELLED: 'Cancelled',
                }[requirement.status] ??
                requirement.status}
            </Text>

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#F3F4F6',
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 16,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '700',
                  color: palette.ink,
                }}
              >
                {tradeVisualTag(requirement.trade)} {requirement.trade}
              </Text>
            </View>
          </View>
        </View>

        <View
          style={[
            glassSurface,
            {
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <Ionicons name="chevron-forward" size={24} color={palette.ink} />
        </View>
      </View>

      {/* High-Contrast Info Rows */}
      <View style={{ marginTop: 12 }}>
        {rows.map(([icon, text]) => (
          <View
            key={icon}
            style={{
              flexDirection: 'row',
              gap: 10,
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <View
              style={{
                backgroundColor: '#FFFBEB',
                borderWidth: 1,
                borderColor: '#FDE68A',
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={icon} size={18} color={palette.ink} />
            </View>
            <Text
              style={{
                flex: 1,
                fontSize: 15,
                fontWeight: '600',
                color: palette.ink,
              }}
            >
              {text}
            </Text>
          </View>
        ))}
      </View>

      {/* Villager-Friendly Bottom Action Strip: Listen Aloud + Payment Escrow Shield */}
      {!embedded && (
        <View
          style={{
            marginTop: 6,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: '#E5E7EB',
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={`Listen to ${requirement.title}`}
              onPress={(e) => {
                e?.stopPropagation?.();
                handleToggleListen();
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: readingAloud ? '#16A34A' : '#202326',
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 12,
                minHeight: 44,
              }}
            >
              <Ionicons
                name={readingAloud ? 'stop-circle' : 'volume-high'}
                size={18}
                color="#FFFFFF"
              />
              <Text
                style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}
              >
                {readingAloud
                  ? language === 'ta'
                    ? 'நிறுத்து (Stop)'
                    : 'Stop Audio'
                  : t('listenToJob', 'Listen to Job')}
              </Text>
            </AnimatedPressable>

            {requirement.status === 'OPEN' && (
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 4,
                  backgroundColor: '#FFFBEB',
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: '#FDE68A',
                }}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={16}
                  color="#B45309"
                />
                <Text
                  numberOfLines={1}
                  style={{
                    color: '#92400E',
                    fontSize: 12,
                    fontWeight: '700',
                    flexShrink: 1,
                  }}
                >
                  {t(
                    'paymentUnavailable',
                    'Payment handling is not available in Labourly yet',
                  )}
                </Text>
              </View>
            )}
          </View>

          {readingAloud && (
            <View
              style={{
                backgroundColor: '#FEF9C3',
                borderWidth: 1.5,
                borderColor: '#EAB308',
                borderRadius: 12,
                padding: 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Ionicons name="radio" size={20} color="#854D0E" />
              <Text
                style={{
                  flex: 1,
                  color: '#202326',
                  fontSize: 14,
                  fontWeight: '700',
                  lineHeight: 20,
                }}
              >
                {spokenSummary}
              </Text>
            </View>
          )}
        </View>
      )}
    </AnimatedPressable>
  );
}
