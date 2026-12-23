import { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { Credentials } from '../auth/credentials';
import {
  AuthErrorFeedback,
  RequestProgressHint,
} from '../components/FriendlyErrorBanner';
import { GoogleWebSignInButton } from '../components/GoogleWebSignInButton';
import { LabourlyLogo, palette } from '../components/theme';
import { SUPPORTED_LANGUAGES, useAppLanguage } from '../hooks/useAppLanguage';
import { openLegalDocument, type LegalDocument } from '../utils/legalLinks';

const TEAM_IMG = require('../../assets/labourly/onboarding-team.png');

const LEGAL_LINKS: readonly { label: string; doc: LegalDocument }[] = [
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Terms & Conditions', doc: 'terms' },
  { label: 'Delete Account', doc: 'delete-account' },
];

interface WebLoginPageProps {
  retryKey: number;
  pending: boolean;
  error: Error | null;
  onCredentials: (credentials: Credentials) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
  onError: (error: Error | null) => void;
  onRetry: () => void;
}

export function WebLoginPage({
  retryKey,
  pending,
  error,
  onCredentials,
  onPendingChange,
  onError,
  onRetry,
}: WebLoginPageProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { language, setLanguage } = useAppLanguage();
  const [legalError, setLegalError] = useState('');
  const isDesktop = width >= 920;
  const isCompact = width < 480;

  return (
    <View style={[styles.root, isDesktop ? styles.row : styles.column]}>
      {/* Left Charcoal Brand Panel (desktop) */}
      {isDesktop && (
        <View style={styles.brandPanel}>
          <View style={styles.brandTop}>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.replace('/')}
              style={styles.logoBadge}
            >
              <LabourlyLogo width={152} />
            </Pressable>
          </View>

          <View style={styles.brandCenter}>
            <View style={styles.accentRule} />
            <Text style={styles.brandTitle}>
              Good people.{'\n'}
              <Text style={styles.brandTitleGold}>Great work.</Text>
            </Text>
            <Text style={styles.brandSubtitle}>
              One secure workspace to hire skilled local trades, compare fair
              quotes, manage crews, and track bookings.
            </Text>

            <View style={styles.photoFrame}>
              <Image
                source={TEAM_IMG}
                resizeMode="cover"
                style={styles.heroImg}
                accessibilityLabel="Labourly skilled workforce team"
              />
            </View>

            <View style={styles.bulletList}>
              <View style={styles.bulletRow}>
                <Ionicons
                  name="shield-checkmark"
                  size={18}
                  color={palette.yellow}
                />
                <Text style={styles.bulletText}>
                  Zero phone-number sharing with in-app calls
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={palette.yellow}
                />
                <Text style={styles.bulletText}>
                  Transparent quotes, attendance logs & disputes
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Ionicons name="globe" size={18} color={palette.yellow} />
                <Text style={styles.bulletText}>
                  Available in English, தமிழ், ಕನ್ನಡ & हिन्दी
                </Text>
              </View>
            </View>
          </View>

          <Text style={styles.brandFooter}>
            © 2026 Labourly · Local Workforce Marketplace
          </Text>
        </View>
      )}

      {/* Right Sign-In Column */}
      <ScrollView
        style={styles.formScroll}
        contentContainerStyle={[
          styles.formScrollContent,
          isCompact && styles.formScrollContentCompact,
        ]}
      >
        <View style={styles.formTopBar}>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.replace('/')}
            style={styles.backLink}
          >
            <Ionicons name="arrow-back" size={17} color={palette.ink} />
            <Text style={styles.backLinkText}>
              {isDesktop ? 'Back to website' : 'Labourly'}
            </Text>
          </Pressable>

          <View style={styles.langRow}>
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <Pressable
                  key={lang.code}
                  accessibilityRole="button"
                  accessibilityLabel={`Switch language to ${lang.name}`}
                  onPress={() => setLanguage(lang.code)}
                  style={[styles.langBtn, active && styles.langBtnActive]}
                >
                  <Text
                    style={[
                      styles.langBtnText,
                      active && styles.langBtnTextActive,
                    ]}
                  >
                    {lang.code.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.cardWrap}>
          {!isDesktop && (
            <View style={styles.mobileLogoWrap}>
              <LabourlyLogo width={160} />
            </View>
          )}

          <View style={[styles.card, isCompact && styles.cardCompact]}>
            <View style={styles.cardHeader}>
              <View style={styles.badge}>
                <Ionicons
                  name="shield-checkmark"
                  size={15}
                  color={palette.ink}
                />
                <Text style={styles.badgeText}>SECURE GOOGLE SIGN-IN</Text>
              </View>
              <Text
                accessibilityRole="header"
                style={[styles.title, isCompact && styles.titleCompact]}
              >
                Sign in to Labourly
              </Text>
              <Text style={styles.subtitle}>
                Continue with your Google account to hire workers, post
                requirements, or find local jobs.
              </Text>
            </View>

            <View style={styles.googleSlot}>
              <GoogleWebSignInButton
                key={retryKey}
                disabled={pending}
                onCredentials={onCredentials}
                onPendingChange={onPendingChange}
                onError={onError}
              />
            </View>

            <RequestProgressHint visible={pending} />

            {error !== null && (
              <AuthErrorFeedback
                error={error}
                prefix="Google sign-in failed."
                onRetry={onRetry}
              />
            )}

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <Ionicons name="call-outline" size={20} color={palette.ink} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.infoTitle}>Phone number is optional</Text>
                <Text style={styles.infoCopy}>
                  Add a contact number later for project coordination. It is not
                  used to sign in or identify your account.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.legalRow}>
            {LEGAL_LINKS.map((item) => (
              <Pressable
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
              </Pressable>
            ))}
          </View>

          {!!legalError && (
            <Text accessibilityRole="alert" style={styles.legalError}>
              {legalError}
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  row: {
    flexDirection: 'row',
  },
  column: {
    flexDirection: 'column',
  },
  brandPanel: {
    flex: 1.05,
    backgroundColor: '#181A1D',
    paddingHorizontal: 44,
    paddingVertical: 28,
    justifyContent: 'space-between',
    gap: 20,
  },
  brandTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  brandCenter: {
    gap: 18,
    maxWidth: 500,
  },
  accentRule: {
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.yellow,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 44,
    lineHeight: 52,
    fontWeight: '900',
    letterSpacing: -0.9,
  },
  brandTitleGold: {
    color: palette.yellow,
  },
  brandSubtitle: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 25,
  },
  photoFrame: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#2E3238',
    marginTop: 6,
  },
  heroImg: {
    width: '100%',
    height: 185,
  },
  bulletList: {
    gap: 10,
    paddingTop: 4,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bulletText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
  brandFooter: {
    color: '#6B7280',
    fontSize: 12.5,
  },
  formScroll: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  formScrollContent: {
    flexGrow: 1,
    paddingHorizontal: 28,
    paddingVertical: 20,
    justifyContent: 'space-between',
  },
  formScrollContentCompact: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  formTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  backLinkText: {
    color: palette.ink,
    fontSize: 13.5,
    fontWeight: '700',
  },
  langRow: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  langBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  langBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  langBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6B7280',
  },
  langBtnTextActive: {
    color: palette.ink,
  },
  cardWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  mobileLogoWrap: {
    alignItems: 'center',
    marginBottom: 4,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardCompact: {
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  cardHeader: {
    gap: 10,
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
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  badgeText: {
    color: palette.ink,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  title: {
    color: palette.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  titleCompact: {
    fontSize: 24,
  },
  subtitle: {
    color: '#4B5563',
    fontSize: 15,
    lineHeight: 22,
  },
  googleSlot: {
    paddingVertical: 6,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  infoTitle: {
    color: palette.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  infoCopy: {
    color: '#4B5563',
    fontSize: 13,
    lineHeight: 19,
  },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 20,
  },
  legalLink: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  legalError: {
    color: palette.ink,
    fontSize: 12.5,
    textAlign: 'center',
  },
});
