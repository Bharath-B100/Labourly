import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '../auth/session';
import { normalizePhone } from '../auth/validation';
import { apiJson } from '../api/client';
import { formatNetworkError } from '../utils/networkError';
import { Action, AnimatedPressable, Input } from '../components/ui';
import { ONBOARDING_COLORS, OnboardingBottomSheet } from './onboardingTheme';

const COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+1', label: 'US / Canada (+1)' },
] as const;

function splitCountryPrefix(saved?: string | null): {
  prefix: string;
  local: string;
} {
  if (!saved) return { prefix: '+91', local: '' };
  const match = COUNTRY_CODES.find((c) => saved.startsWith(c.code));
  if (match) {
    return { prefix: match.code, local: saved.slice(match.code.length) };
  }
  return { prefix: '+91', local: saved };
}

export function ContactPhoneField() {
  const account = useSession((state) => state.session);
  const initial = splitCountryPrefix(account?.contactPhone);
  const [countryCode, setCountryCode] = useState(initial.prefix);
  const [phone, setPhone] = useState(initial.local);
  const [countrySheetOpen, setCountrySheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeKind, setNoticeKind] = useState<'saved' | 'error' | ''>('');
  const pending = useRef(false);

  const savedContact = account?.contactPhone ?? null;

  const submitPhone = async (rawValue: string) => {
    if (pending.current || !account) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    setNoticeKind('');
    try {
      const trimmed = rawValue.trim();
      let normalized: string | null = null;
      if (trimmed) {
        const candidate = trimmed.startsWith('+')
          ? trimmed
          : `${countryCode === '+91' && /^[6-9][0-9]{9}$/.test(trimmed.replace(/[\s()-]/g, '')) ? '' : countryCode}${trimmed}`;
        normalized = normalizePhone(candidate);
      }
      await apiJson('/api/v1/users/me/contact', {
        method: 'PUT',
        body: JSON.stringify({ phone: normalized }),
      });
      if (useSession.getState().session?.userId !== account.userId) return;
      useSession.setState((state) => ({
        session: state.session
          ? { ...state.session, contactPhone: normalized }
          : null,
      }));
      const nextParts = splitCountryPrefix(normalized);
      setCountryCode(nextParts.prefix);
      setPhone(nextParts.local);
      setNotice(
        normalized
          ? 'Contact saved. This number remains unverified.'
          : 'Optional contact number removed.',
      );
      setNoticeKind('saved');
    } catch (err) {
      if (useSession.getState().session?.userId !== account?.userId) return;
      const isFormatError =
        err instanceof Error &&
        /valid phone number|country code/i.test(err.message);
      setNotice(
        isFormatError
          ? 'Could not save the contact number. Enter a valid 10-digit mobile number or include a country code.'
          : `Could not save the contact number. ${formatNetworkError(err, 'Check your connection and retry.')}`,
      );
      setNoticeKind('error');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.labelGroup}>
          <Text style={styles.title}>Contact number</Text>
          <View style={styles.optionalPill}>
            <Text style={styles.optionalText}>Optional</Text>
          </View>
        </View>
        {savedContact ? (
          <View style={styles.statusSavedPill}>
            <Ionicons
              name="call-outline"
              size={12}
              color={ONBOARDING_COLORS.success}
            />
            <Text style={styles.statusSavedText}>Saved · Unverified</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.helperCopy}>
        {account?.phone
          ? `Shown to customers for work updates. Separate from sign-in number (${account.phone}).`
          : 'Shown on your work profile for project coordination. Separate from your Google sign-in.'}
      </Text>

      <View style={styles.inputRow}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Country code ${countryCode}`}
          disabled={busy}
          onPress={() => setCountrySheetOpen(true)}
          style={styles.countryBtn}
        >
          <Text style={styles.countryBtnText}>{countryCode}</Text>
          <Ionicons
            name="chevron-down"
            size={14}
            color={ONBOARDING_COLORS.ink}
          />
        </AnimatedPressable>

        <View style={styles.phoneInputWrap}>
          <Input
            label="Contact number (unverified)"
            value={phone}
            onChangeText={(value) => {
              setPhone(value);
              if (noticeKind === 'error') {
                setNotice('');
                setNoticeKind('');
              }
            }}
            placeholder={
              countryCode === '+91' ? '98765 43210' : 'Enter phone number'
            }
            keyboardType="phone-pad"
            maxLength={16}
            editable={!busy}
          />
        </View>
      </View>

      {!!notice && noticeKind === 'error' && (
        <View accessibilityRole="alert" style={styles.errorBanner}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={ONBOARDING_COLORS.error}
          />
          <Text style={styles.errorBannerText}>{notice}</Text>
        </View>
      )}

      <View style={styles.actionsRow}>
        <View style={styles.saveBtnFlex}>
          <Action
            label={busy ? 'Saving contact…' : 'Save contact number'}
            variant="secondary"
            loading={busy}
            onPress={() => {
              void submitPhone(phone);
            }}
          />
        </View>
        {(Boolean(phone.trim()) || Boolean(savedContact)) && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Clear contact number"
            disabled={busy}
            onPress={() => {
              setPhone('');
              void submitPhone('');
            }}
            style={styles.clearBtn}
          >
            <Text style={styles.clearBtnText}>Clear</Text>
          </AnimatedPressable>
        )}
      </View>

      {!!notice && noticeKind === 'saved' && (
        <View accessibilityRole="alert" style={styles.savedBanner}>
          <Ionicons
            name="checkmark-circle-outline"
            size={16}
            color={ONBOARDING_COLORS.success}
          />
          <Text style={styles.savedBannerText}>{notice}</Text>
        </View>
      )}

      <OnboardingBottomSheet
        visible={countrySheetOpen}
        onClose={() => setCountrySheetOpen(false)}
        title="Country calling code"
        subtitle="Or enter any +country code directly in the field."
        closeLabel="Close country codes"
      >
        {COUNTRY_CODES.map((item) => {
          const selected = item.code === countryCode;
          return (
            <AnimatedPressable
              key={item.code}
              accessibilityRole="radio"
              accessibilityLabel={item.label}
              accessibilityState={{ checked: selected }}
              onPress={() => {
                setCountryCode(item.code);
                setCountrySheetOpen(false);
              }}
              style={[
                styles.countryOption,
                selected && styles.countryOptionSelected,
              ]}
            >
              <Text style={styles.countryOptionText}>{item.label}</Text>
              {selected && (
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={ONBOARDING_COLORS.ink}
                />
              )}
            </AnimatedPressable>
          );
        })}
      </OnboardingBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  labelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  optionalPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
  },
  optionalText: {
    fontSize: 11,
    fontWeight: '700',
    color: ONBOARDING_COLORS.secondary,
  },
  statusSavedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.successSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.successBorder,
  },
  statusSavedText: {
    fontSize: 11,
    fontWeight: '700',
    color: ONBOARDING_COLORS.success,
  },
  helperCopy: {
    fontSize: 12.5,
    lineHeight: 18,
    color: ONBOARDING_COLORS.secondary,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  countryBtn: {
    minHeight: 58,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  countryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  phoneInputWrap: {
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveBtnFlex: {
    flex: 1,
  },
  clearBtn: {
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.secondary,
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.successSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.successBorder,
  },
  savedBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.success,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.errorSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.error,
  },
  countryOption: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countryOptionSelected: {
    borderColor: ONBOARDING_COLORS.yellow,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
  },
  countryOptionText: {
    fontSize: 15,
    fontWeight: '600',
    color: ONBOARDING_COLORS.ink,
  },
});
