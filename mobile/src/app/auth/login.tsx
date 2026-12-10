import { useState } from 'react';
import { Text, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Action, AnimatedPressable, Screen } from '../../components/ui';
import {
  AuthErrorFeedback,
  RequestProgressHint,
} from '../../components/FriendlyErrorBanner';
import { palette } from '../../components/theme';
import { googleCredentials } from '../../auth/google';
import { useSession } from '../../auth/session';
import { LanguageStrip } from '../../components/LanguageStrip';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { openLegalDocument, type LegalDocument } from '../../utils/legalLinks';

const LEGAL_LINKS: readonly { label: string; doc: LegalDocument }[] = [
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Terms & Conditions', doc: 'terms' },
  { label: 'Delete Account', doc: 'delete-account' },
];

export default function LoginScreen() {
  const { language, t } = useAppLanguage();
  const [cancelled, setCancelled] = useState(false);
  const [legalError, setLegalError] = useState('');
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
            : 'Sign in with Google to find jobs and manage bookings.'}
        </Text>
      </View>

      <Action
        label={login.isPending ? 'Signing in...' : 'Continue with Google'}
        disabled={login.isPending}
        loading={login.isPending}
        onPress={() => login.mutate()}
      />
      <RequestProgressHint visible={login.isPending} />
      {cancelled && (
        <Text accessibilityRole="alert">
          Sign-in cancelled. You can try again when ready.
        </Text>
      )}
      {login.isError && (
        <AuthErrorFeedback
          error={login.error}
          prefix="Unable to sign in."
          onRetry={() => login.mutate()}
        />
      )}

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 16,
          paddingTop: 8,
          paddingBottom: 4,
        }}
      >
        {LEGAL_LINKS.map((item) => (
          <AnimatedPressable
            key={item.doc}
            accessibilityRole="link"
            accessibilityLabel={item.label}
            onPress={() => {
              setLegalError('');
              void openLegalDocument(item.doc).then((opened) => {
                if (!opened) {
                  setLegalError(
                    'Unable to open browser link right now. Visit labourly-api.onrender.com or email labourly.work@gmail.com.',
                  );
                }
              });
            }}
          >
            <Text
              style={{
                color: '#475569',
                fontSize: 13,
                fontWeight: '700',
                textDecorationLine: 'underline',
              }}
            >
              {item.label}
            </Text>
          </AnimatedPressable>
        ))}
      </View>
      {!!legalError && (
        <Text
          accessibilityRole="alert"
          style={{ color: palette.ink, fontSize: 12.5, textAlign: 'center' }}
        >
          {legalError}
        </Text>
      )}
    </Screen>
  );
}
