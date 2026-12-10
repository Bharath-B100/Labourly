import { AnimatedPressable } from './ui';
import { ScrollView, Text, View } from 'react-native';
import { SUPPORTED_LANGUAGES, useAppLanguage } from '../hooks/useAppLanguage';

export function LanguageStrip({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage } = useAppLanguage();

  return (
    <View
      style={{
        backgroundColor: '#FFFBEB',
        borderWidth: compact ? 1 : 0,
        borderBottomWidth: 1,
        borderColor: '#FDE68A',
        borderRadius: compact ? 14 : 0,
        paddingHorizontal: compact ? 10 : 14,
        paddingVertical: compact ? 8 : 10,
      }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, alignItems: 'center' }}
      >
        {SUPPORTED_LANGUAGES.map((lang) => {
          const active = language === lang.code;
          return (
            <AnimatedPressable
              key={lang.code}
              accessibilityRole="button"
              accessibilityLabel={`Switch language to ${lang.name}`}
              onPress={() => setLanguage(lang.code)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 20,
                backgroundColor: active ? '#202326' : '#FFFFFF',
                borderWidth: 1.5,
                borderColor: active ? '#202326' : '#D1D5DB',
                minHeight: 36,
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  color: active ? '#FFCC25' : '#202326',
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {lang.nativeName}
              </Text>
            </AnimatedPressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
