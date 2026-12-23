import { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { selectOnboardingRole } from '../api/auth';
import {
  openDeviceAppSettings,
  requestLocationPermissionAndResolve,
  requestNotificationPermission,
  saveOnboardingPermissions,
  type SavedUserLocation,
} from '../auth/permissions';
import { useSession } from '../auth/session';
import { LabourlyLogo, palette } from '../components/theme';
import { AnimatedPressable, Select } from '../components/ui';
import { citiesForState, indiaStates } from '../location/indiaCities';
import { formatNetworkError } from '../utils/networkError';

interface QuickRoleChoiceStepProps {
  userId?: string;
  fullName?: string | null;
  location?: SavedUserLocation;
  initialLocationStatus?: 'pending' | 'granted' | 'denied' | 'unknown';
  initialNotificationStatus?: 'pending' | 'granted' | 'denied' | 'unknown';
  onChangePermissions?: () => void;
}

const HIRE_BENEFITS = [
  'Post a job in under two minutes',
  'Compare real quotes from skilled pros',
  'Chat & call safely without sharing numbers',
] as const;

const WORK_BENEFITS = [
  'Browse open jobs near your area instantly',
  'Send quotes solo or as a crew team',
  'Build a verified Work Passport over time',
] as const;

function firstNameOf(fullName?: string | null): string {
  const trimmed = fullName?.trim();
  if (!trimmed) return '';
  return trimmed.split(/\s+/)[0] ?? '';
}

export function QuickRoleChoiceStep({
  userId,
  fullName,
  location: initialLocation,
  initialLocationStatus = 'pending',
  initialNotificationStatus = 'pending',
}: QuickRoleChoiceStepProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 760;
  const isCompact = width < 480;

  const [selectedRole, setSelectedRole] = useState<
    'CUSTOMER' | 'WORKER' | null
  >(null);
  const [resolvedLocation, setResolvedLocation] = useState<
    SavedUserLocation | undefined
  >(initialLocation);
  const [locationStatus, setLocationStatus] = useState<
    'pending' | 'granted' | 'denied' | 'unknown'
  >(initialLocationStatus);
  const [notificationStatus, setNotificationStatus] = useState<
    'pending' | 'granted' | 'denied' | 'unknown'
  >(initialNotificationStatus);
  const [locationBlocked, setLocationBlocked] = useState(false);
  const [notificationBlocked, setNotificationBlocked] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [stateCode, setStateCode] = useState(initialLocation?.stateCode ?? '');
  const [cityId, setCityId] = useState(initialLocation?.cityId ?? '');
  const [setupBusy, setSetupBusy] = useState<
    null | 'location' | 'notifications'
  >(null);
  const [setupNotice, setSetupNotice] = useState('');

  const cities = citiesForState(stateCode);
  const selectedCity = cities.find((c) => c.id === cityId);
  const selectedState = indiaStates.find((s) => s.code === stateCode);

  const effectiveLocation: SavedUserLocation | undefined =
    resolvedLocation ??
    (selectedCity && selectedState
      ? {
          latitude: selectedCity.latitude,
          longitude: selectedCity.longitude,
          stateCode: selectedState.code,
          stateName: selectedState.name,
          district: selectedCity.name,
          city: selectedCity.name,
          cityId: selectedCity.id,
          label: `${selectedCity.name}, ${selectedState.name}`,
        }
      : undefined);

  const handleEnableLocation = async () => {
    if (setupBusy) return;
    setSetupBusy('location');
    setSetupNotice('');
    try {
      const res = await requestLocationPermissionAndResolve();
      if (res.granted && res.location) {
        setLocationStatus('granted');
        setLocationBlocked(false);
        setResolvedLocation(res.location);
        setManualOpen(false);
        if (userId) {
          await saveOnboardingPermissions(userId, {
            locationStatus: 'granted',
            location: res.location,
          });
        }
      } else {
        setLocationStatus('denied');
        setLocationBlocked(res.blocked);
        setManualOpen(true);
        setSetupNotice(
          res.message ||
            'Location was not enabled. You can pick your city manually below or continue anytime.',
        );
        if (userId) {
          await saveOnboardingPermissions(userId, { locationStatus: 'denied' });
        }
      }
    } catch (err) {
      setSetupNotice(
        formatNetworkError(
          err,
          'Could not detect location right now. You can pick your city manually.',
        ),
      );
      setManualOpen(true);
    } finally {
      setSetupBusy(null);
    }
  };

  const handleEnableNotifications = async () => {
    if (setupBusy) return;
    setSetupBusy('notifications');
    setSetupNotice('');
    try {
      const res = await requestNotificationPermission();
      if (res.granted) {
        setNotificationStatus('granted');
        setNotificationBlocked(false);
        if (userId) {
          await saveOnboardingPermissions(userId, {
            notificationStatus: 'granted',
          });
        }
      } else {
        setNotificationStatus('denied');
        setNotificationBlocked(res.blocked);
        setSetupNotice(
          res.message ||
            'Notifications were not enabled. You can turn them on later in settings.',
        );
        if (userId) {
          await saveOnboardingPermissions(userId, {
            notificationStatus: 'denied',
          });
        }
      }
    } catch (err) {
      setSetupNotice(
        formatNetworkError(
          err,
          'Could not enable notifications right now. You can continue and enable them later.',
        ),
      );
    } finally {
      setSetupBusy(null);
    }
  };

  const chooseRole = useMutation({
    mutationFn: async (role: 'CUSTOMER' | 'WORKER') => {
      setSelectedRole(role);
      setSetupNotice('');
      if (userId) {
        await saveOnboardingPermissions(userId, {
          acknowledged: true,
          locationStatus:
            locationStatus === 'pending' ? 'unknown' : locationStatus,
          notificationStatus:
            notificationStatus === 'pending' ? 'unknown' : notificationStatus,
          location: effectiveLocation,
        }).catch(() => undefined);
      }
      await selectOnboardingRole({
        role,
        browseReady: true,
        state: effectiveLocation?.stateCode,
        district: effectiveLocation?.district,
        city: effectiveLocation?.city,
        postalCode: effectiveLocation?.postalCode,
      });
      await useSession.getState().loadSession();
    },
  });

  const handleSignOut = () => {
    void useSession
      .getState()
      .logout()
      .catch(() => undefined)
      .finally(() => {
        if (!useSession.getState().session) {
          router.replace('/');
        }
      });
  };

  const busy = chooseRole.isPending;
  const firstName = firstNameOf(fullName);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[
        styles.pageContent,
        !isWide && styles.pageContentMobile,
        isCompact && styles.pageContentCompact,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.container}>
        {/* Minimal top bar */}
        <View style={styles.topBar}>
          <LabourlyLogo width={138} />
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            disabled={busy}
            onPress={handleSignOut}
            style={styles.signOutBtn}
          >
            <Ionicons name="log-out-outline" size={16} color="#4B5563" />
            <Text style={styles.signOutText}>Sign out</Text>
          </AnimatedPressable>
        </View>

        {/* Warm optimistic hero */}
        <View style={styles.hero}>
          <View style={styles.stepPill}>
            <Ionicons name="sparkles" size={13} color={palette.ink} />
            <Text style={styles.stepPillText}>
              1 quick step · Ready in seconds
            </Text>
          </View>
          <Text
            accessibilityRole="header"
            style={[styles.title, isCompact && styles.titleCompact]}
          >
            {firstName ? `Welcome, ${firstName}!` : 'Welcome to Labourly!'}
          </Text>
          <Text style={styles.subtitle}>
            Pick how you want to start today. You can browse right away and
            switch modes anytime.
          </Text>
        </View>

        {/* Primary choice cards */}
        <View style={[styles.cardsGrid, isWide && styles.cardsGridRow]}>
          {/* Hire card */}
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="I came to Hire"
            disabled={busy}
            onPress={() => chooseRole.mutate('CUSTOMER')}
            style={({ pressed }) => [
              styles.roleCard,
              isCompact && styles.roleCardCompact,
              isWide && styles.roleCardFlex,
              selectedRole === 'CUSTOMER' && styles.roleCardSelected,
              busy && selectedRole !== 'CUSTOMER' && styles.roleCardMuted,
              pressed && !busy && styles.roleCardPressed,
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.hireIconBox}>
                <Ionicons name="briefcase" size={24} color={palette.ink} />
              </View>
              <View style={styles.tagHire}>
                <Text style={styles.tagHireText}>CUSTOMERS</Text>
              </View>
            </View>

            <View style={styles.cardCopy}>
              <Text style={styles.roleTitle}>I came to Hire</Text>
              <Text style={styles.roleDesc}>
                Find skilled local workers and trusted crews for any project.
              </Text>
            </View>

            <View style={styles.benefitList}>
              {HIRE_BENEFITS.map((item) => (
                <View key={item} style={styles.benefitRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#168A55" />
                  <Text style={styles.benefitText}>{item}</Text>
                </View>
              ))}
            </View>

            <View style={styles.hireCta}>
              {busy && selectedRole === 'CUSTOMER' ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.hireCtaText}>Opening workspace…</Text>
                </>
              ) : (
                <>
                  <Text style={styles.hireCtaText}>Start Hiring</Text>
                  <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                </>
              )}
            </View>
          </AnimatedPressable>

          {/* Work card */}
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="I came to Work"
            disabled={busy}
            onPress={() => chooseRole.mutate('WORKER')}
            style={({ pressed }) => [
              styles.roleCard,
              styles.workCard,
              isCompact && styles.roleCardCompact,
              isWide && styles.roleCardFlex,
              selectedRole === 'WORKER' && styles.roleCardSelected,
              busy && selectedRole !== 'WORKER' && styles.roleCardMuted,
              pressed && !busy && styles.roleCardPressed,
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.workIconBox}>
                <Ionicons name="construct" size={24} color={palette.ink} />
              </View>
              <View style={styles.tagWork}>
                <Text style={styles.tagWorkText}>WORKERS & CREWS</Text>
              </View>
            </View>

            <View style={styles.cardCopy}>
              <Text style={styles.roleTitle}>I came to Work</Text>
              <Text style={styles.roleDesc}>
                Discover nearby jobs, quote fairly, and grow your reputation.
              </Text>
            </View>

            <View style={styles.benefitList}>
              {WORK_BENEFITS.map((item) => (
                <View key={item} style={styles.benefitRow}>
                  <Ionicons
                    name="checkmark-circle"
                    size={16}
                    color={palette.ink}
                  />
                  <Text style={styles.benefitText}>{item}</Text>
                </View>
              ))}
            </View>

            <View style={styles.workCta}>
              {busy && selectedRole === 'WORKER' ? (
                <>
                  <ActivityIndicator size="small" color={palette.ink} />
                  <Text style={styles.workCtaText}>Opening workspace…</Text>
                </>
              ) : (
                <>
                  <Text style={styles.workCtaText}>Start Working</Text>
                  <Ionicons
                    name="arrow-forward"
                    size={17}
                    color={palette.ink}
                  />
                </>
              )}
            </View>
          </AnimatedPressable>
        </View>

        {/* Lightweight optional area & alerts strip */}
        <View style={styles.prefsPanel}>
          <View style={styles.prefsHeader}>
            <Text style={styles.prefsTitle}>Optional quick setup</Text>
            <Text style={styles.prefsHint}>
              Skip anytime — never blocks browsing
            </Text>
          </View>

          <View style={styles.chipsRow}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={
                effectiveLocation
                  ? `Location: ${effectiveLocation.label}`
                  : 'Use my location'
              }
              disabled={busy || setupBusy !== null}
              onPress={() => void handleEnableLocation()}
              style={[
                styles.prefChip,
                effectiveLocation && styles.prefChipActive,
              ]}
            >
              {setupBusy === 'location' ? (
                <ActivityIndicator size="small" color={palette.ink} />
              ) : (
                <Ionicons
                  name={effectiveLocation ? 'location' : 'location-outline'}
                  size={16}
                  color={effectiveLocation ? '#168A55' : palette.ink}
                />
              )}
              <Text numberOfLines={1} style={styles.prefChipText}>
                {effectiveLocation?.label || 'Use my location'}
              </Text>
            </AnimatedPressable>

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Choose city manually"
              disabled={busy}
              onPress={() => setManualOpen((v) => !v)}
              style={[styles.prefChip, manualOpen && styles.prefChipExpanded]}
            >
              <Ionicons name="map-outline" size={16} color={palette.ink} />
              <Text style={styles.prefChipText}>
                {manualOpen ? 'Hide city picker' : 'Choose city'}
              </Text>
            </AnimatedPressable>

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={
                notificationStatus === 'granted'
                  ? 'Alerts enabled'
                  : 'Turn on alerts'
              }
              disabled={
                busy || setupBusy !== null || notificationStatus === 'granted'
              }
              onPress={() => void handleEnableNotifications()}
              style={[
                styles.prefChip,
                notificationStatus === 'granted' && styles.prefChipActive,
              ]}
            >
              {setupBusy === 'notifications' ? (
                <ActivityIndicator size="small" color={palette.ink} />
              ) : (
                <Ionicons
                  name={
                    notificationStatus === 'granted'
                      ? 'notifications'
                      : 'notifications-outline'
                  }
                  size={16}
                  color={
                    notificationStatus === 'granted' ? '#168A55' : palette.ink
                  }
                />
              )}
              <Text style={styles.prefChipText}>
                {notificationStatus === 'granted'
                  ? 'Alerts enabled'
                  : 'Turn on alerts'}
              </Text>
            </AnimatedPressable>
          </View>

          {manualOpen && (
            <View style={styles.manualBox}>
              <Select
                label="State"
                value={stateCode}
                onChange={(val) => {
                  setStateCode(val);
                  setCityId('');
                  setResolvedLocation(undefined);
                }}
                options={indiaStates.map((s) => ({
                  value: s.code,
                  label: s.name,
                }))}
                placeholder="Select state"
              />
              {Boolean(stateCode) && (
                <Select
                  label="City"
                  value={cityId}
                  onChange={(val) => {
                    setCityId(val);
                    setResolvedLocation(undefined);
                  }}
                  options={cities.map((c) => ({ value: c.id, label: c.name }))}
                  placeholder="Select city"
                />
              )}
            </View>
          )}

          {!!setupNotice && (
            <View style={styles.noticeRow}>
              <Ionicons
                name="information-circle-outline"
                size={16}
                color="#92400E"
              />
              <Text style={styles.noticeText}>{setupNotice}</Text>
              {(locationBlocked || notificationBlocked) && (
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={openDeviceAppSettings}
                >
                  <Text style={styles.settingsLink}>Open settings</Text>
                </AnimatedPressable>
              )}
            </View>
          )}
        </View>

        {chooseRole.isError && (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color="#B91C1C" />
            <Text style={styles.errorText}>
              {formatNetworkError(
                chooseRole.error,
                'Could not save your choice. Please try again.',
              )}
            </Text>
            {selectedRole && (
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => chooseRole.mutate(selectedRole)}
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </AnimatedPressable>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  pageContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageContentMobile: {
    justifyContent: 'flex-start',
    paddingVertical: 18,
  },
  pageContentCompact: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  container: {
    width: '100%',
    maxWidth: 880,
    gap: 22,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  signOutText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4B5563',
  },
  hero: {
    gap: 10,
    alignItems: 'flex-start',
  },
  stepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: palette.ink,
  },
  title: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '900',
    letterSpacing: -0.6,
    color: palette.ink,
  },
  titleCompact: {
    fontSize: 26,
    lineHeight: 32,
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 23,
    color: '#4B5563',
    maxWidth: 580,
  },
  cardsGrid: {
    gap: 16,
  },
  cardsGridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  roleCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    borderRadius: 22,
    padding: 22,
    gap: 16,
  },
  roleCardCompact: {
    borderRadius: 18,
    padding: 16,
    gap: 13,
  },
  roleCardFlex: {
    flex: 1,
  },
  workCard: {
    backgroundColor: '#FFFDF5',
    borderColor: '#FDE68A',
    borderWidth: 2,
  },
  roleCardSelected: {
    borderColor: palette.ink,
    borderWidth: 2,
  },
  roleCardMuted: {
    opacity: 0.6,
  },
  roleCardPressed: {
    opacity: 0.94,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  hireIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagHire: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagHireText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#374151',
  },
  tagWork: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagWorkText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: palette.ink,
  },
  cardCopy: {
    gap: 4,
  },
  roleTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: -0.3,
  },
  roleDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4B5563',
  },
  benefitList: {
    gap: 8,
    flex: 1,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  benefitText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#374151',
  },
  hireCta: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: palette.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  hireCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  workCta: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: palette.yellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  workCtaText: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  prefsPanel: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  prefsHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  prefsTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: palette.ink,
  },
  prefsHint: {
    fontSize: 12,
    color: '#6B7280',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  prefChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    maxWidth: '100%',
  },
  prefChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  prefChipExpanded: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  prefChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink,
    flexShrink: 1,
  },
  manualBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    gap: 10,
  },
  noticeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#92400E',
  },
  settingsLink: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#B91C1C',
    textDecorationLine: 'underline',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  errorText: {
    flex: 1,
    color: '#991B1B',
    fontSize: 13.5,
    fontWeight: '600',
  },
  retryBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#B91C1C',
  },
});
