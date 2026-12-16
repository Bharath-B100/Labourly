import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { Action, AnimatedPressable, Screen } from '../../components/ui';
import {
  AuthErrorFeedback,
  RequestProgressHint,
} from '../../components/FriendlyErrorBanner';
import { palette, LabourlyLogo } from '../../components/theme';
import { googleCredentials } from '../../auth/google';
import { useSession } from '../../auth/session';
import { LanguageStrip } from '../../components/LanguageStrip';
import { openLegalDocument, type LegalDocument } from '../../utils/legalLinks';

const LEGAL_LINKS: readonly { label: string; doc: LegalDocument }[] = [
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Terms & Conditions', doc: 'terms' },
  { label: 'Delete Account', doc: 'delete-account' },
];

export default function LoginScreen() {
  const [cancelled, setCancelled] = useState(false);
  const [legalError, setLegalError] = useState('');

  const googleLogin = useMutation({
    mutationFn: async () => {
      setCancelled(false);
      const credentials = await googleCredentials();
      if (!credentials) {
        setCancelled(true);
        return;
      }
      await useSession.getState().signIn(credentials);
      const state = useSession.getState();
      if (!state.session) {
        throw new Error(
          state.error ??
            'Unable to load your profile. Check your connection and try again.',
        );
      }
    },
  });

  return (
    <Screen>
      <LanguageStrip compact />
      <View style={styles.content}>
        <View style={styles.hero}>
          <LabourlyLogo width={154} />
          <Text accessibilityRole="header" style={styles.title}>
            Welcome to Labourly
          </Text>
          <Text style={styles.subtitle}>Good people. Great work.</Text>
        </View>

        <View style={styles.infoBanner}>
          <Ionicons name="shield-checkmark" size={21} color={palette.ink} />
          <Text style={styles.infoText}>
            Sign in or create your account securely with Google.
          </Text>
        </View>

        <Action
          label={
            googleLogin.isPending
              ? 'Connecting to Google…'
              : 'Continue with Google'
          }
          icon="logo-google"
          disabled={googleLogin.isPending}
          loading={googleLogin.isPending}
          onPress={() => googleLogin.mutate()}
        />

        <RequestProgressHint visible={googleLogin.isPending} />

        {cancelled && (
          <Text accessibilityRole="alert" style={styles.cancelNote}>
            Google sign-in was cancelled. You can try again whenever you’re
            ready.
          </Text>
        )}

        {googleLogin.isError && (
          <AuthErrorFeedback
            error={googleLogin.error}
            prefix="Google sign-in failed."
            onRetry={() => googleLogin.mutate()}
          />
        )}

        <View style={styles.contactCard}>
          <Ionicons name="call-outline" size={20} color={palette.ink} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.contactTitle}>Phone number is optional</Text>
            <Text style={styles.contactCopy}>
              Add a contact number later for project coordination. It is not
              used to sign in or identify your account.
            </Text>
          </View>
        </View>

        <View style={styles.legalRow}>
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
                      'Unable to open the page. Email labourly.work@gmail.com for help.',
                    );
                  }
                });
              }}
            >
              <Text style={styles.legalLink}>{item.label}</Text>
            </AnimatedPressable>
          ))}
        </View>
        {!!legalError && (
          <Text accessibilityRole="alert" style={styles.legalError}>
            {legalError}
          </Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18, paddingBottom: 16 },
  hero: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 28,
    paddingBottom: 10,
  },
  title: {
    color: palette.ink,
    fontSize: 27,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: '#4B5563',
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
  },
  infoText: {
    flex: 1,
    color: palette.ink,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  cancelNote: {
    color: '#92400E',
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 11,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    borderColor: '#E5E7EB',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    backgroundColor: '#FFFFFF',
  },
  contactTitle: { color: palette.ink, fontSize: 14, fontWeight: '800' },
  contactCopy: { color: '#4B5563', fontSize: 13, lineHeight: 18 },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 18,
    paddingTop: 4,
  },
  legalLink: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  legalError: { color: palette.ink, fontSize: 12.5, textAlign: 'center' },
});
