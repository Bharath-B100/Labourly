import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { Action, Screen } from '../../components/ui';
import { palette } from '../../components/theme';
import { googleCredentials } from '../../auth/google';
import { useSession } from '../../auth/session';
import { LanguageStrip } from '../../components/LanguageStrip';
import { useAppLanguage } from '../../hooks/useAppLanguage';

export default function LoginScreen() {
  const router = useRouter();
  const { language, t } = useAppLanguage();
  const [cancelled, setCancelled] = useState(false);
  const login = useMutation({
    mutationFn: async () => {
      setCancelled(false);
      const tokens = await googleCredentials();
      if (!tokens) {
        setCancelled(true);
        return;
      }
      await useSession.getState().signIn(tokens);
      const state = useSession.getState();
      if (!state.session)
        throw new Error(
          state.error ?? 'Unable to load your profile. Retry your connection.',
        );
    },
  });
  return (
    <Screen>
      <LanguageStrip compact />
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 20 }}>
        <Text
          accessibilityRole="header"
          style={{
            color: palette.ink,
            fontSize: 30,
            fontWeight: '800',
            textAlign: 'center',
          }}
        >
          Welcome to Labourly
        </Text>
        <Text
          style={{
            color: palette.ink,
            fontSize: 15,
            fontWeight: '600',
            textAlign: 'center',
          }}
        >
          Good people. Great work.
        </Text>
      </View>

      <View
        style={{
          backgroundColor: '#FFFBEB',
          borderColor: '#FDE68A',
          borderWidth: 1.5,
          borderRadius: 14,
          padding: 14,
          marginBottom: 4,
        }}
      >
        <Text
          style={{
            color: palette.ink,
            fontSize: 14.5,
            fontWeight: '700',
            lineHeight: 21,
          }}
        >
          {language !== 'en'
            ? t('loginHelper')
            : 'Sign in easily with Google or your 10-digit mobile number to find jobs and manage bookings.'}
        </Text>
      </View>

      <Action
        label={login.isPending ? 'Signing in...' : 'Continue with Google'}
        disabled={login.isPending}
        loading={login.isPending}
        onPress={() => login.mutate()}
      />
      {cancelled && (
        <Text accessibilityRole="alert">
          Sign-in cancelled. You can try again when ready.
        </Text>
      )}
      {login.isError && (
        <Text accessibilityRole="alert">
          Unable to sign in. {login.error.message}
        </Text>
      )}

      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderColor: '#D1D5DB',
          borderWidth: 1.5,
          borderRadius: 14,
          padding: 14,
          gap: 10,
          marginTop: 4,
        }}
      >
        <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 15 }}>
          📱{' '}
          {language === 'ta'
            ? 'மொபைல் எண் மூலம் உள்நுழைய (Phone Number OTP)'
            : 'Use Mobile Number (OTP)'}
        </Text>
        <Action
          label="Existing phone account"
          variant="secondary"
          disabled={login.isPending}
          onPress={() => router.push('/auth/phone-login')}
        />
        <Text style={{ color: '#4B5563', fontSize: 13, lineHeight: 19 }}>
          Already used a phone account? Use that account to keep your existing
          bookings. Google does not automatically merge accounts.
        </Text>
      </View>
    </Screen>
  );
}
