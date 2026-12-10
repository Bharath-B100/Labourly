import { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { speakJobText, stopSpeaking } from '../utils/speech';
import { AnimatedPressable } from './ui';

export interface VoiceSearchBarProps {
  onSelectTradeIntent: (tradeCode: string, cityHint: string) => void;
  enabledOverride?: boolean;
}

const VOICE_PRESETS = [
  {
    key: 'electrician',
    icon: 'flash' as const,
    tradeCode: 'ELECTRICIAN',
    cityHint: 'Coimbatore',
    labelKey: 'voiceTradeElectrician' as const,
    fallback: 'Electrician ⚡',
    tamilCity: 'கோவை',
  },
  {
    key: 'carpenter',
    icon: 'hammer' as const,
    tradeCode: 'CARPENTER',
    cityHint: 'Coimbatore',
    labelKey: 'voiceTradeCarpenter' as const,
    fallback: 'Carpenter 🪚',
    tamilCity: 'கோவை',
  },
];

export function VoiceSearchBar({
  onSelectTradeIntent,
  enabledOverride,
}: VoiceSearchBarProps) {
  const { features } = useAppConfig();
  const { language, t } = useAppLanguage();
  const enabled = enabledOverride ?? features.voiceUxEnabled;
  const [speaking, setSpeaking] = useState(false);

  if (!enabled) {
    return null;
  }

  const handleToggleSpeech = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speakJobText(
      t(
        'voiceSearchPrompt',
        'Speak trade and city (e.g. Coimbatore Electrician)',
      ),
      language,
      () => setSpeaking(false),
    );
  };

  return (
    <View
      style={{
        backgroundColor: '#FFFBEB',
        borderWidth: 1.5,
        borderColor: '#F59E0B',
        borderRadius: 16,
        padding: 12,
        gap: 10,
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
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            flex: 1,
          }}
        >
          <Ionicons name="mic" size={22} color="#B45309" />
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: '800',
              color: '#202326',
              flex: 1,
            }}
          >
            {t('voiceQuickPickHeading', 'Simple Tamil Voice & Icon Search')}
          </Text>
        </View>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={
            speaking
              ? t('voiceStopAudio', 'Stop Audio')
              : t('voiceReadAloud', 'Listen')
          }
          onPress={handleToggleSpeech}
          style={{
            minHeight: 44,
            minWidth: 44,
            paddingHorizontal: 12,
            borderRadius: 12,
            backgroundColor: speaking ? '#DC2626' : '#202326',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Ionicons
            name={speaking ? 'stop' : 'volume-high'}
            size={18}
            color="#FFFFFF"
          />
          <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
            {speaking
              ? t('voiceStopAudio', 'Stop Audio')
              : t('voiceReadAloud', 'Listen')}
          </Text>
        </AnimatedPressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {VOICE_PRESETS.map((preset) => (
          <AnimatedPressable
            key={preset.key}
            accessibilityRole="button"
            accessibilityLabel={`${t(preset.labelKey, preset.fallback)} ${preset.cityHint}`}
            onPress={() =>
              onSelectTradeIntent(preset.tradeCode, preset.cityHint)
            }
            style={{
              flex: 1,
              minHeight: 58,
              borderRadius: 14,
              backgroundColor: '#FFFFFF',
              borderWidth: 1.5,
              borderColor: '#202326',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 10,
              gap: 8,
            }}
          >
            <Ionicons name={preset.icon} size={22} color="#202326" />
            <View>
              <Text
                style={{ fontSize: 13.5, fontWeight: '800', color: '#202326' }}
              >
                {t(preset.labelKey, preset.fallback)}
              </Text>
              <Text
                style={{ fontSize: 11.5, fontWeight: '700', color: '#64748B' }}
              >
                {language === 'ta' ? preset.tamilCity : preset.cityHint}
              </Text>
            </View>
          </AnimatedPressable>
        ))}
      </View>
    </View>
  );
}
