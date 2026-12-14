import { useEffect, useState } from 'react';
import {
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
import { normalizePhone } from '../../auth/validation';
import {
  checkPhoneAvailability,
  loginWithEmail,
  registerWithEmail,
} from '../../api/auth';
import { LanguageStrip } from '../../components/LanguageStrip';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { openLegalDocument, type LegalDocument } from '../../utils/legalLinks';

const LEGAL_LINKS: readonly { label: string; doc: LegalDocument }[] = [
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Terms & Conditions', doc: 'terms' },
  { label: 'Delete Account', doc: 'delete-account' },
];

type AuthStep = 'choice' | 'register-phone' | 'register-auth' | 'login-auth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const { language, t } = useAppLanguage();
  const [step, setStep] = useState<AuthStep>('choice');

  // Register step 1: check the booking contact number is available.
  const [phoneInput, setPhoneInput] = useState('');
  const [checkedPhone, setCheckedPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [phoneExists, setPhoneExists] = useState(false);

  // Register/Login Auth: Email & Password + Google
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [legalError, setLegalError] = useState('');

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 'register-auth') {
        setFormError('');
        setCancelled(false);
        setStep('register-phone');
        return true;
      }
      if (step === 'register-phone' || step === 'login-auth') {
        setFormError('');
        setPhoneError('');
        setPhoneExists(false);
        setCancelled(false);
        setStep('choice');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step]);

  const phoneCheck = useMutation({
    mutationFn: async () => {
      setPhoneError('');
      setPhoneExists(false);
      let normalized: string;
      try {
        normalized = normalizePhone(phoneInput);
      } catch (err) {
        throw new Error(
          err instanceof Error
            ? err.message
            : 'Enter a valid 10-digit mobile number.',
        );
      }
      const res = await checkPhoneAvailability(normalized);
      return { res, normalized };
    },
    onSuccess: ({ res, normalized }) => {
      if (res.exists) {
        setPhoneExists(true);
        setPhoneError(
          res.message ||
            'This phone number already exists. Please log in instead.',
        );
        return;
      }
      setCheckedPhone(res.phone || normalized);
      setFormError('');
      setCancelled(false);
      setStep('register-auth');
    },
    onError: (err) => {
      setPhoneError(
        err instanceof Error
          ? err.message
          : 'Unable to check phone number. Check your connection and try again.',
      );
    },
  });

  const googleLogin = useMutation({
    mutationFn: async (registerMode: boolean) => {
      setCancelled(false);
      setFormError('');
      const tokens = await googleCredentials(
        registerMode ? { phone: checkedPhone, registerMode: true } : undefined,
      );
      if (!tokens) {
        setCancelled(true);
        return;
      }
      await useSession.getState().signIn(tokens);
      const state = useSession.getState();
      if (!state.session) {
        throw new Error(
          state.error ?? 'Unable to load your profile. Retry your connection.',
        );
      }
    },
  });

  const emailAuth = useMutation({
    mutationFn: async (registerMode: boolean) => {
      setCancelled(false);
      setFormError('');
      const trimmedEmail = email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(trimmedEmail)) {
        throw new Error('Enter a valid Gmail or email address.');
      }
      if (registerMode && password.length < 8) {
        throw new Error('Password must be at least 8 characters long.');
      }
      if (!registerMode && !password) {
        throw new Error('Enter your password to log in.');
      }
      const tokens = registerMode
        ? await registerWithEmail({
            phone: checkedPhone,
            email: trimmedEmail,
            password,
            fullName: fullName.trim() || undefined,
          })
        : await loginWithEmail({
            email: trimmedEmail,
            password,
          });
      await useSession.getState().signIn(tokens);
      const state = useSession.getState();
      if (!state.session) {
        throw new Error(
          state.error ?? 'Unable to load your profile. Retry your connection.',
        );
      }
    },
    onError: (err) => {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Authentication failed. Check your details and try again.',
      );
    },
  });

  const busy =
    phoneCheck.isPending || googleLogin.isPending || emailAuth.isPending;

  const resetForLogin = () => {
    setFormError('');
    setPhoneError('');
    setPhoneExists(false);
    setCancelled(false);
    googleLogin.reset();
    emailAuth.reset();
    setStep('login-auth');
  };

  const resetForRegister = () => {
    setFormError('');
    setPhoneError('');
    setPhoneExists(false);
    setCancelled(false);
    googleLogin.reset();
    emailAuth.reset();
    setStep('register-phone');
  };

  const renderBackBar = (target: AuthStep, badge: string) => (
    <View style={styles.topNavRow}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => {
          setFormError('');
          setPhoneError('');
          setCancelled(false);
          setStep(target);
        }}
        style={styles.backBtn}
      >
        <Ionicons name="arrow-back" size={20} color={palette.ink} />
        <Text style={styles.backBtnText}>Back</Text>
      </AnimatedPressable>
      <View style={styles.stepPill}>
        <Text style={styles.stepPillText}>{badge}</Text>
      </View>
    </View>
  );

  const renderLegalFooter = () => (
    <View style={{ gap: 6, paddingTop: 6 }}>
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
                    'Unable to open browser link right now. Visit labourly-api.onrender.com or email labourly.work@gmail.com.',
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
        <Text accessibilityRole="alert" style={styles.legalErrText}>
          {legalError}
        </Text>
      )}
    </View>
  );

  return (
    <Screen>
      <LanguageStrip compact />

      {step === 'choice' && (
        <View style={{ gap: 16 }}>
          <View style={styles.heroWrap}>
            <LabourlyLogo width={154} />
            <Text accessibilityRole="header" style={styles.heroTitle}>
              Welcome to Labourly
            </Text>
            <Text style={styles.heroSubtitle}>
              Good people. Great work. Choose how you want to continue.
            </Text>
          </View>

          <View style={styles.infoBanner}>
            <Ionicons name="shield-checkmark" size={20} color={palette.ink} />
            <Text style={styles.infoBannerText}>
              {language !== 'en'
                ? t('loginHelper')
                : 'New users register with phone number and Gmail or email. Existing users can log in directly.'}
            </Text>
          </View>

          <View style={{ gap: 12 }}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Register"
              onPress={resetForRegister}
              style={({ pressed }) => [
                styles.choiceCardPrimary,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.choiceIconYellow}>
                <Ionicons
                  name="person-add-outline"
                  size={24}
                  color={palette.ink}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.choiceTitle}>Register</Text>
                <Text style={styles.choiceSubtitle}>
                  New user · Add a contact number & create account
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={palette.ink} />
            </AnimatedPressable>

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Login"
              onPress={resetForLogin}
              style={({ pressed }) => [
                styles.choiceCardSecondary,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.choiceIconLight}>
                <Ionicons name="log-in-outline" size={24} color={palette.ink} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.choiceTitle}>Login</Text>
                <Text style={styles.choiceSubtitle}>
                  Existing user · Sign in with Google or Email & Password
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#6B7280" />
            </AnimatedPressable>
          </View>

          {renderLegalFooter()}
        </View>
      )}

      {step === 'register-phone' && (
        <View style={{ gap: 16 }}>
          {renderBackBar('choice', 'Step 1 of 2 · New User')}

          <View style={{ gap: 6 }}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Enter your mobile number
            </Text>
            <Text style={styles.sectionSub}>
              Add a number for booking contact. We check whether it is already
              used; Labourly does not send a verification code during signup.
            </Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Phone number</Text>
            <View
              style={[
                styles.phoneRow,
                Boolean(phoneError) && styles.inputBoxError,
              ]}
            >
              <View style={styles.countryBadge}>
                <Text style={styles.countryCodeText}>+91</Text>
              </View>
              <TextInput
                accessibilityLabel="Phone number"
                keyboardType="phone-pad"
                placeholder="98765 43210"
                placeholderTextColor="#9CA3AF"
                value={phoneInput}
                onChangeText={(val) => {
                  setPhoneInput(val);
                  if (phoneError) setPhoneError('');
                  if (phoneExists) setPhoneExists(false);
                }}
                maxLength={16}
                editable={!busy}
                style={styles.phoneInput}
              />
            </View>
            <Text style={styles.helperText}>
              Enter a 10-digit Indian number or include country code (e.g.
              +91...).
            </Text>
          </View>

          {!!phoneError && (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Ionicons name="alert-circle" size={20} color="#B91C1C" />
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={styles.errorBoxText}>{phoneError}</Text>
                {phoneExists && (
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Go to Login"
                    onPress={resetForLogin}
                    style={styles.inlineActionBtn}
                  >
                    <Text style={styles.inlineActionBtnText}>
                      Log in to existing account
                    </Text>
                  </AnimatedPressable>
                )}
              </View>
            </View>
          )}

          <Action
            label={phoneCheck.isPending ? 'Checking number...' : 'Continue'}
            disabled={busy || !phoneInput.trim()}
            loading={phoneCheck.isPending}
            onPress={() => phoneCheck.mutate()}
          />
        </View>
      )}

      {(step === 'register-auth' || step === 'login-auth') && (
        <View style={{ gap: 14 }}>
          {renderBackBar(
            step === 'register-auth' ? 'register-phone' : 'choice',
            step === 'register-auth'
              ? 'Step 2 of 2 · Gmail or Email'
              : 'Account Sign-In',
          )}

          {step === 'register-auth' && !!checkedPhone && (
            <View style={styles.contactBadge}>
              <Ionicons name="call-outline" size={16} color={palette.ink} />
              <Text style={styles.contactBadgeText}>
                Contact number selected: {checkedPhone}
              </Text>
            </View>
          )}

          <View style={{ gap: 4 }}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {step === 'register-auth'
                ? 'Connect Gmail or Email'
                : 'Log in with Gmail or Email'}
            </Text>
            <Text style={styles.sectionSub}>
              {step === 'register-auth'
                ? 'Continue with Google or create your account using Email ID & Password.'
                : 'Sign in using Continue with Google or your Email ID & Password.'}
            </Text>
          </View>

          <Action
            label={
              googleLogin.isPending ? 'Signing in...' : 'Continue with Google'
            }
            icon="logo-google"
            disabled={busy}
            loading={googleLogin.isPending}
            onPress={() => googleLogin.mutate(step === 'register-auth')}
          />

          <RequestProgressHint visible={googleLogin.isPending} />

          {cancelled && (
            <Text accessibilityRole="alert" style={styles.cancelNote}>
              Google sign-in cancelled. You can retry Google or enter Email &
              Password below.
            </Text>
          )}

          {googleLogin.isError && (
            <AuthErrorFeedback
              error={googleLogin.error}
              prefix="Google sign-in failed."
              onRetry={() => googleLogin.mutate(step === 'register-auth')}
            />
          )}

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR EMAIL ID & PASSWORD</Text>
            <View style={styles.dividerLine} />
          </View>

          {step === 'register-auth' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Full name (optional)</Text>
              <TextInput
                accessibilityLabel="Full name"
                placeholder="e.g. Rajesh Kumar"
                placeholderTextColor="#9CA3AF"
                value={fullName}
                onChangeText={setFullName}
                editable={!busy}
                style={styles.textInput}
              />
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Gmail / Email ID</Text>
            <TextInput
              accessibilityLabel="Email address"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="name@gmail.com"
              placeholderTextColor="#9CA3AF"
              value={email}
              onChangeText={(val) => {
                setEmail(val);
                if (formError) setFormError('');
              }}
              editable={!busy}
              style={styles.textInput}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Password</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                accessibilityLabel="Password"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                placeholder={
                  step === 'register-auth'
                    ? 'At least 8 characters'
                    : 'Enter your password'
                }
                placeholderTextColor="#9CA3AF"
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (formError) setFormError('');
                }}
                editable={!busy}
                style={styles.passwordInput}
              />
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={
                  showPassword ? 'Hide password' : 'Show password'
                }
                onPress={() => setShowPassword((prev) => !prev)}
                style={styles.eyeBtn}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#6B7280"
                />
              </AnimatedPressable>
            </View>
          </View>

          {!!formError && (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color="#B91C1C" />
              <Text style={[styles.errorBoxText, { flex: 1 }]}>
                {formError}
              </Text>
            </View>
          )}

          <Action
            label={
              emailAuth.isPending
                ? step === 'register-auth'
                  ? 'Creating account...'
                  : 'Signing in...'
                : step === 'register-auth'
                  ? 'Create Account with Email'
                  : 'Login with Email'
            }
            variant="secondary"
            disabled={busy}
            loading={emailAuth.isPending}
            onPress={() => emailAuth.mutate(step === 'register-auth')}
          />

          <AnimatedPressable
            accessibilityRole="button"
            onPress={
              step === 'register-auth' ? resetForLogin : resetForRegister
            }
            style={styles.switchModeBtn}
          >
            <Text style={styles.switchModeText}>
              {step === 'register-auth'
                ? 'Already have an account? Log in here'
                : 'New user? Register with a mobile number'}
            </Text>
          </AnimatedPressable>

          {renderLegalFooter()}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroWrap: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 4,
  },
  heroTitle: {
    color: palette.ink,
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
  },
  heroSubtitle: {
    color: '#4B5563',
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 21,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 13,
  },
  infoBannerText: {
    flex: 1,
    color: palette.ink,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  choiceCardPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFF9E6',
    borderColor: '#FFC928',
    borderWidth: 2,
    borderRadius: 18,
    padding: 16,
  },
  choiceCardSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderColor: '#D1D5DB',
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 16,
  },
  cardPressed: {
    opacity: 0.9,
  },
  choiceIconYellow: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#FFC928',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceIconLight: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: palette.ink,
  },
  choiceSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: '#4B5563',
    lineHeight: 18,
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink,
  },
  stepPill: {
    backgroundColor: '#F7F7F7',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
  },
  sectionTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: palette.ink,
  },
  sectionSub: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: 14,
    overflow: 'hidden',
  },
  countryBadge: {
    backgroundColor: '#F7F7F7',
    paddingHorizontal: 14,
    paddingVertical: 15,
    borderRightWidth: 1,
    borderRightColor: '#E5E7EB',
  },
  countryCodeText: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
  },
  phoneInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: palette.ink,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  helperText: {
    fontSize: 12,
    color: '#6B7280',
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: palette.ink,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: 14,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: palette.ink,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  inputBoxError: {
    borderColor: '#D64545',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 12,
  },
  errorBoxText: {
    color: '#991B1B',
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  inlineActionBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#202326',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  inlineActionBtnText: {
    color: '#FFC928',
    fontSize: 12.5,
    fontWeight: '700',
  },
  contactBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  contactBadgeText: {
    color: '#065F46',
    fontSize: 13.5,
    fontWeight: '700',
  },
  cancelNote: {
    color: '#92400E',
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 2,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  dividerText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6B7280',
  },
  switchModeBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  switchModeText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#374151',
    textDecorationLine: 'underline',
  },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
  },
  legalLink: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  legalErrText: {
    color: palette.ink,
    fontSize: 12.5,
    textAlign: 'center',
  },
});
