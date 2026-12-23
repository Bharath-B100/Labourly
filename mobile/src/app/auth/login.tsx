import { useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { Action, AnimatedPressable } from '../../components/ui';
import {
  AuthErrorFeedback,
  RequestProgressHint,
} from '../../components/FriendlyErrorBanner';
import { WebLoginPage } from '../../web/WebLoginPage';
import { palette, LabourlyLogo } from '../../components/theme';
import { googleCredentials } from '../../auth/google';
import type { Credentials } from '../../auth/credentials';
import { useSession } from '../../auth/session';
import { LanguageStrip } from '../../components/LanguageStrip';
import { openLegalDocument, type LegalDocument } from '../../utils/legalLinks';

const TEAM_IMG = require('../../../assets/labourly/onboarding-team.png');

const LEGAL_LINKS: readonly { label: string; doc: LegalDocument }[] = [
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Terms & Conditions', doc: 'terms' },
  { label: 'Delete Account', doc: 'delete-account' },
];

export default function LoginScreen() {
  const [cancelled, setCancelled] = useState(false);
  const [legalError, setLegalError] = useState('');
  const [webPending, setWebPending] = useState(false);
  const [webError, setWebError] = useState<Error | null>(null);
  const [webRetryKey, setWebRetryKey] = useState(0);
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isCompact = width < 400;
  const showHeroImage = height >= 680;

  const completeSignIn = async (credentials: Credentials) => {
    await useSession.getState().signIn(credentials);
    const state = useSession.getState();
    if (!state.session) {
      throw new Error(
        state.error ??
          'Unable to load your profile. Check your connection and try again.',
      );
    }
  };

  const googleLogin = useMutation({
    mutationFn: async () => {
      setCancelled(false);
      const credentials = await googleCredentials();
      if (!credentials) {
        setCancelled(true);
        return;
      }
      await completeSignIn(credentials);
    },
  });

  const retrySignIn = () => {
    if (isWeb) {
      setWebError(null);
      setWebRetryKey((k) => k + 1);
    } else {
      googleLogin.mutate();
    }
  };

  if (isWeb) {
    return (
      <WebLoginPage
        retryKey={webRetryKey}
        pending={webPending}
        error={webError}
        onCredentials={completeSignIn}
        onPendingChange={setWebPending}
        onError={setWebError}
        onRetry={retrySignIn}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isCompact && styles.scrollContentCompact,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.inner}>
          <LanguageStrip compact />

          {/* Mobile Charcoal Brand Hero matching WebLoginPage */}
          <View style={[styles.heroCard, isCompact && styles.heroCardCompact]}>
            <View style={styles.heroTopRow}>
              <View style={styles.logoBadge}>
                <LabourlyLogo width={128} />
              </View>
              <View style={styles.accentRule} />
            </View>

            <View style={styles.heroTextBlock}>
              <Text
                style={[
                  styles.heroTagline,
                  isCompact && styles.heroTaglineCompact,
                ]}
              >
                Good people.{' '}
                <Text style={styles.heroTaglineGold}>Great work.</Text>
              </Text>
              <Text style={styles.heroSubcopy}>
                Hire skilled local trades, compare fair quotes, and track work
                securely in one app.
              </Text>
            </View>

            {showHeroImage && (
              <View style={styles.photoFrame}>
                <Image
                  source={TEAM_IMG}
                  resizeMode="cover"
                  style={styles.heroImg}
                  accessibilityLabel="Labourly skilled workforce team"
                />
              </View>
            )}
          </View>

          {/* Sign-In Action Card */}
          <View style={[styles.card, isCompact && styles.cardCompact]}>
            <View style={styles.badge}>
              <Ionicons name="shield-checkmark" size={14} color={palette.ink} />
              <Text style={styles.badgeText}>SECURE GOOGLE SIGN-IN</Text>
            </View>

            <View style={styles.cardHeader}>
              <Text accessibilityRole="header" style={styles.title}>
                Welcome to Labourly
              </Text>
              <Text style={styles.subtitle}>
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
                onRetry={retrySignIn}
              />
            )}

            <View style={styles.divider} />

            <View style={styles.contactRow}>
              <Ionicons name="call-outline" size={19} color={palette.ink} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.contactTitle}>
                  Phone number is optional
                </Text>
                <Text style={styles.contactCopy}>
                  Add a contact number later for project coordination. It is not
                  used to sign in or identify your account.
                </Text>
              </View>
            </View>

            <View style={styles.trustList}>
              <View style={styles.trustRow}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={15}
                  color="#168A55"
                />
                <Text style={styles.trustText}>
                  In-app calls without exposing phone numbers
                </Text>
              </View>
              <View style={styles.trustRow}>
                <Ionicons name="globe-outline" size={15} color="#168A55" />
                <Text style={styles.trustText}>
                  English, தமிழ், ಕನ್ನಡ & हिन्दी
                </Text>
              </View>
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    paddingBottom: 28,
    alignItems: 'center',
  },
  scrollContentCompact: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inner: {
    width: '100%',
    maxWidth: 460,
    gap: 14,
  },
  heroCard: {
    backgroundColor: '#181A1D',
    borderRadius: 22,
    padding: 18,
    gap: 12,
    overflow: 'hidden',
  },
  heroCardCompact: {
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  logoBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  accentRule: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.yellow,
  },
  heroTextBlock: {
    gap: 4,
  },
  heroTagline: {
    color: '#FFFFFF',
    fontSize: 25,
    lineHeight: 30,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  heroTaglineCompact: {
    fontSize: 22,
    lineHeight: 27,
  },
  heroTaglineGold: {
    color: palette.yellow,
  },
  heroSubcopy: {
    color: '#CBD5E1',
    fontSize: 13.5,
    lineHeight: 19,
  },
  photoFrame: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#2E3238',
  },
  heroImg: {
    width: '100%',
    height: 118,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    gap: 14,
  },
  cardCompact: {
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  badgeText: {
    color: palette.ink,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  cardHeader: {
    gap: 4,
  },
  title: {
    color: palette.ink,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: '#4B5563',
    fontSize: 14,
    lineHeight: 20,
  },
  cancelNote: {
    color: '#92400E',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 11,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  contactTitle: {
    color: palette.ink,
    fontSize: 13.5,
    fontWeight: '800',
  },
  contactCopy: {
    color: '#4B5563',
    fontSize: 12.5,
    lineHeight: 18,
  },
  trustList: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 11,
    gap: 6,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  trustText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#374151',
  },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
    paddingTop: 2,
  },
  legalLink: {
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  legalError: {
    color: palette.ink,
    fontSize: 12.5,
    textAlign: 'center',
  },
});
