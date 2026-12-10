import { ContactPhoneField } from './ContactPhoneField';
import { CustomerCategories } from './CustomerCategories';
import { ProfilePhotoUploader } from './ProfilePhotoUploader';
import { TradeAndSkillsSection } from './TradeAndSkillsSection';
import {
  WorkLocationSection,
  type ResolvedCoordinates,
} from './WorkLocationSection';
import { ONBOARDING_COLORS, OnboardingConfirmDialog } from './onboardingTheme';
import ServiceAreas from '../location/ServiceAreas';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Image,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { apiJson } from '../api/client';
import { resolveMediaUrl } from '../api/media';
import { useSession } from '../auth/session';
import {
  Action,
  AnimatedPressable,
  Input,
  Loading,
  Screen,
} from '../components/ui';
import { formatNetworkError } from '../utils/networkError';
import { detectDeviceLocation } from '../location/deviceLocation';
import { type CataloguePlace } from '../location/CanonicalPlacePicker';
import canonicalLocations from '../location/canonical-locations.json';
import {
  hydrateProfile,
  isValidProfilePhotoValue,
  validateStep,
  validateWorkerFieldErrors,
  type Catalogue,
  type Draft,
  type ProfileData,
  type ProfileRole,
  type WorkerFieldErrors,
} from './profile';

function isUnauthorizedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { status?: number; message?: string };
  if (candidate.status === 401) return true;
  return Boolean(
    candidate.message &&
    /401|session expired|unauthorized|sign in again/i.test(candidate.message),
  );
}

function getSafePartialDraftStep(
  data: ProfileData,
  currentStep: number,
): 0 | 1 | 2 {
  const step1Errors = validateWorkerFieldErrors(data, 1);
  if (Object.keys(step1Errors).length > 0) return 0;
  const step2Errors = validateWorkerFieldErrors(data, 2);
  if (currentStep >= 2 && Object.keys(step2Errors).length === 0) return 2;
  return 1;
}

function workerFieldFitsLengths(data: ProfileData): boolean {
  return (
    data.fullName.length <= 120 &&
    data.teamName.length <= 120 &&
    data.district.length <= 100 &&
    data.city.length <= 100 &&
    data.postalCode.length <= 20 &&
    isValidProfilePhotoValue(data.profilePhotoUrl)
  );
}

export default function ProfileEditor({
  editing = false,
  requestedRole,
}: {
  editing?: boolean;
  requestedRole?: string;
}) {
  const session = useSession((state) => state.session);
  const router = useRouter();
  const roles =
    session?.roles.filter((role) => role === 'CUSTOMER' || role === 'WORKER') ??
    [];
  const editRole = requestedRole ?? (roles.length === 1 ? roles[0] : undefined);
  const query = useQuery({
    queryKey: ['onboarding', session?.userId, editing, editRole],
    queryFn: async () => ({
      draft: await (async () => {
        if (!editing) return apiJson<Draft>('/api/v1/onboarding');
        if (!editRole || !roles.includes(editRole as ProfileRole))
          throw new Error('Choose an authorized profile from its role tab.');
        return apiJson<Draft>(`/api/v1/profile/${editRole.toLowerCase()}`);
      })(),
      catalogue: await apiJson<Catalogue>('/api/v1/onboarding/catalogue'),
    }),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (query.isPending || query.isFetching)
    return (
      <Screen>
        <Loading />
      </Screen>
    );

  if (query.isError) {
    const expired = isUnauthorizedError(query.error);
    return (
      <Screen>
        <View style={styles.loadErrorCard}>
          <Ionicons
            name="alert-circle-outline"
            size={28}
            color={ONBOARDING_COLORS.error}
          />
          <Text accessibilityRole="header" style={styles.loadErrorTitle}>
            Unable to load your saved profile.
          </Text>
          <Text accessibilityRole="alert" style={styles.loadErrorCopy}>
            {expired
              ? 'Your session has expired. Please sign in again to continue.'
              : formatNetworkError(query.error, 'Please try again.')}
          </Text>
          <Action
            label="Try again"
            onPress={() => {
              void query.refetch();
            }}
          />
          {expired && (
            <Action
              label="Sign out and sign in"
              variant="secondary"
              onPress={() => {
                void useSession
                  .getState()
                  .logout()
                  .then(() => router.replace('/'));
              }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <ProfileForm
      key={`${session?.userId}:${editing}:${editRole}`}
      editing={editing}
      initial={query.data.draft}
      catalogue={query.data.catalogue}
    />
  );
}

function ProfileForm({
  editing,
  initial,
  catalogue,
}: {
  editing: boolean;
  initial: Draft;
  catalogue: Catalogue;
}) {
  const session = useSession((state) => state.session);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const isCompact = width < 360;

  const [data, setData] = useState<ProfileData>(() =>
    hydrateProfile({
      ...initial.data,
      fullName: initial.data.fullName || session?.fullName || '',
    }),
  );
  const initialDataStr = JSON.stringify(
    hydrateProfile({
      ...initial.data,
      fullName: initial.data.fullName || session?.fullName || '',
    }),
  );
  const isDirty = JSON.stringify(data) !== initialDataStr;
  const role = initial.role;
  const last = role === 'CUSTOMER' ? 2 : 3;
  const locationStep = role === 'CUSTOMER' ? 1 : 2;
  const [step, setStep] = useState(editing ? last : initial.step);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeKind, setNoticeKind] = useState<'info' | 'success' | 'error'>(
    'info',
  );
  const [errorScopeStep, setErrorScopeStep] = useState<1 | 2 | 3 | null>(null);
  const fieldErrors: WorkerFieldErrors =
    errorScopeStep && role === 'WORKER'
      ? validateWorkerFieldErrors(data, errorScopeStep)
      : {};

  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsInfoNote, setGpsInfoNote] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<ResolvedCoordinates | null>(null);
  const [locationFieldsExpanded, setLocationFieldsExpanded] = useState(false);

  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const saveLock = useRef(false);
  const customerCombinedStep = !editing && role === 'CUSTOMER' && step === 0;
  const workerCombinedStep = !editing && role === 'WORKER' && step <= 1;
  const locationVisible = step === locationStep || customerCombinedStep;
  const workerTradeVisible =
    role === 'WORKER' && (step === 1 || (!editing && step === 0));

  const locationRequested = useRef(false);
  const locationBusy = useRef(false);
  const locationRevision = useRef(0);
  const activeLocationStep = useRef(false);
  useEffect(() => {
    activeLocationStep.current = locationVisible;
  }, [locationVisible]);
  useEffect(
    () => () => {
      activeLocationStep.current = false;
    },
    [],
  );

  // Android hardware back from Worker Step 2 returns safely to Step 1 without losing data.
  useEffect(() => {
    if (
      Platform.OS !== 'android' ||
      editing ||
      role !== 'WORKER' ||
      step !== locationStep
    ) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(1);
      setNotice(null);
      setErrorScopeStep(null);
      return true;
    });
    return () => sub.remove();
  }, [editing, locationStep, role, step]);

  const locate = useCallback(
    async (overwrite = false) => {
      if (locationBusy.current) return;
      locationBusy.current = true;
      const revision = locationRevision.current;
      setLocatingGps(true);
      setNotice(null);
      setGpsError(null);
      setGpsInfoNote(null);
      try {
        const res = await detectDeviceLocation();
        if (
          !activeLocationStep.current ||
          revision !== locationRevision.current
        )
          return;
        if (res.granted) {
          if (
            typeof res.latitude === 'number' &&
            typeof res.longitude === 'number'
          ) {
            setGpsCoords({
              latitude: res.latitude,
              longitude: res.longitude,
              source: 'GPS',
            });
          }
          setData((old) => ({
            ...old,
            state: overwrite
              ? res.stateCode || old.state
              : old.state || res.stateCode || '',
            district: overwrite
              ? res.district || old.district
              : old.district || res.district || '',
            city: overwrite ? res.city || old.city : old.city || res.city || '',
            postalCode: overwrite
              ? res.postalCode || old.postalCode
              : old.postalCode || res.postalCode || '',
          }));
          if (overwrite) {
            setLocationFieldsExpanded(false);
          }
          if (res.stateCode || res.city || res.district || res.postalCode) {
            setGpsInfoNote(
              res.stateCode && res.city && res.district && res.postalCode
                ? 'We found your address from your device location. Review it below; you can edit it if anything looks wrong.'
                : 'We found part of your address. Fill in only the missing details below.',
            );
          } else {
            setGpsError(
              res.error ||
                'Could not determine your address from GPS. Use Search area or city or enter manually.',
            );
          }
        } else if (res.error) {
          setGpsError(res.error);
          if (role === 'CUSTOMER') setNotice(res.error);
        }
      } catch {
        if (activeLocationStep.current) {
          const msg = 'Could not detect location. Retry or enter it manually.';
          setGpsError(msg);
          if (role === 'CUSTOMER') setNotice(msg);
        }
      } finally {
        locationBusy.current = false;
        setLocatingGps(false);
      }
    },
    [role],
  );

  // Customer combined step keeps automatic device GPS detection when address is empty or partial.
  // Workers trigger GPS or Search explicitly so device location never overwrites another work city silently.
  useEffect(() => {
    if (
      editing ||
      role !== 'CUSTOMER' ||
      !locationVisible ||
      locationRequested.current
    )
      return;
    locationRequested.current = true;
    if (!data.state || !data.district || !data.city || !data.postalCode)
      void Promise.resolve().then(() => {
        if (activeLocationStep.current) return locate(false);
      });
  }, [
    editing,
    role,
    locationVisible,
    data.state,
    data.district,
    data.city,
    data.postalCode,
    locate,
  ]);

  function field<K extends keyof ProfileData>(key: K, value: ProfileData[K]) {
    if (['state', 'district', 'city', 'postalCode'].includes(key)) {
      locationRevision.current += 1;
      setLocationFieldsExpanded(true);
      setGpsCoords(null);
    }
    setNotice(null);
    setData((old) => ({ ...old, [key]: value }));
  }

  const handleSelectPlace = (place: CataloguePlace) => {
    locationRevision.current += 1;
    setNotice(null);
    setGpsError(null);
    setLocationFieldsExpanded(false);
    const matchedState = canonicalLocations.states.find(
      (s) => s.id === place.stateId,
    );
    const singleDistrict =
      place.districtIds.length === 1
        ? (canonicalLocations.districts.find(
            (d) => d.id === place.districtIds[0],
          )?.name ?? '')
        : '';
    setGpsCoords({
      latitude: place.latitude,
      longitude: place.longitude,
      source: 'CATALOGUE',
    });
    const summaryLocation = [place.name, singleDistrict, matchedState?.name]
      .filter(Boolean)
      .join(', ');
    setGpsInfoNote(
      `Selected ${summaryLocation}. Enter your 6-digit PIN code or adjust any field below.`,
    );
    setData((old) => ({
      ...old,
      state: matchedState?.applicationStateCode ?? old.state,
      district: singleDistrict || '',
      city: place.name,
    }));
  };

  const selection = useMutation({
    mutationFn: (selected: ProfileRole) =>
      apiJson('/api/v1/users/me/roles', {
        method: 'POST',
        body: JSON.stringify({ role: selected }),
      }),
    onSuccess: async () => {
      await useSession.getState().loadSession();
    },
  });

  const save = useMutation({
    mutationFn: async ({
      next,
      finish = false,
      stayOnStep = false,
      partialDraft = false,
    }: {
      next: number;
      finish?: boolean;
      stayOnStep?: boolean;
      partialDraft?: boolean;
    }) => {
      if (!role) throw new Error('Select a role.');

      if (partialDraft && role === 'WORKER' && !editing) {
        if (!workerFieldFitsLengths(data)) {
          throw new Error(
            'Check field length limits or photo status before saving.',
          );
        }
        const safeStep = getSafePartialDraftStep(data, step);
        await apiJson<Draft>('/api/v1/onboarding', {
          method: 'PUT',
          body: JSON.stringify({ step: safeStep, data }),
        });
        return {
          next: step,
          finish: false,
          stayOnStep: true,
          partialDraft: true,
        };
      }

      const validation = validateStep(data, role, next);
      if (validation) throw new Error(validation);

      if (editing && !finish)
        return { next, finish, stayOnStep, partialDraft: false };

      if (finish && editing)
        await apiJson(`/api/v1/profile/${role.toLowerCase()}`, {
          method: 'POST',
          body: JSON.stringify(data),
        });
      else {
        await apiJson<Draft>('/api/v1/onboarding', {
          method: 'PUT',
          body: JSON.stringify({ step: next, data }),
        });
        if (finish)
          await apiJson('/api/v1/onboarding/complete', { method: 'POST' });
      }
      return { next, finish, stayOnStep, partialDraft: false };
    },
    onSuccess: async ({ next, finish, stayOnStep, partialDraft }) => {
      if (!stayOnStep) {
        setStep(next);
      }
      setErrorScopeStep(null);
      setNoticeKind(finish || partialDraft || stayOnStep ? 'success' : 'info');
      setNotice(
        editing && !finish
          ? 'Changes are saved only when you select Save profile.'
          : partialDraft
            ? 'Progress saved. You can leave and resume anytime from here.'
            : 'Progress saved.',
      );
      if (finish) {
        await queryClient.invalidateQueries({
          queryKey: ['my-worker-profile'],
        });
        await queryClient.invalidateQueries({
          queryKey: ['my-customer-profile'],
        });
        await useSession.getState().loadSession();
        if (!editing) {
          router.replace('/');
        }
      }
    },
    onError: (err) => {
      setNoticeKind('error');
      setNotice(
        isUnauthorizedError(err)
          ? 'Your session has expired. Please sign in again to continue.'
          : formatNetworkError(
              err,
              'Could not save your profile. Please try again.',
            ),
      );
    },
    onSettled: () => {
      saveLock.current = false;
    },
  });

  const handlePrimarySubmit = () => {
    if (saveLock.current || save.isPending) return;
    if (role === 'WORKER' && !editing) {
      const targetCheck: 1 | 2 | 3 = step >= locationStep ? 3 : 2;
      const computed = validateWorkerFieldErrors(data, targetCheck);
      if (Object.keys(computed).length > 0) {
        setErrorScopeStep(targetCheck);
        if (
          computed.state ||
          computed.district ||
          computed.city ||
          computed.postalCode
        ) {
          setLocationFieldsExpanded(true);
        }
        setNoticeKind('error');
        setNotice(
          targetCheck === 2
            ? 'Please complete the highlighted fields in Step 1 before continuing.'
            : 'Please complete the highlighted work location and availability fields.',
        );
        return;
      }
    }

    const nextTarget = editing ? Math.min(last, step + 1) : nextStep;
    const finishTarget = editing
      ? step === last
      : finishesOnCurrentStep || step === last;

    saveLock.current = true;
    save.mutate({ next: nextTarget, finish: finishTarget });
  };

  const handleSaveProgress = () => {
    if (saveLock.current || save.isPending) return;
    if (role === 'WORKER' && !editing) {
      if (!workerFieldFitsLengths(data)) {
        setErrorScopeStep(1);
        setNoticeKind('error');
        setNotice('Please fix any invalid fields before saving progress.');
        return;
      }
      saveLock.current = true;
      save.mutate({ next: step, stayOnStep: true, partialDraft: true });
      return;
    }

    saveLock.current = true;
    save.mutate({ next: step, stayOnStep: true });
  };

  const confirmSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await useSession.getState().logout();
      setSignOutOpen(false);
      router.replace('/');
    } catch {
      setSignOutOpen(false);
      setNoticeKind('info');
      setNotice(
        'Signed out on this device. Server revocation could not be confirmed.',
      );
    } finally {
      setSigningOut(false);
    }
  };

  if (!role)
    return (
      <Screen>
        <View style={styles.roleHero}>
          <View style={styles.brandBadge}>
            <Ionicons
              name="hammer-outline"
              size={22}
              color={ONBOARDING_COLORS.ink}
            />
          </View>
          <Text accessibilityRole="header" style={styles.heroTitle}>
            Let&apos;s build your profile.
          </Text>
          <Text style={styles.heroSubtitle}>
            {session?.phone
              ? `Verified phone: ${session.phone}`
              : 'Signed in securely. Choose how you want to use Labourly.'}
          </Text>
        </View>

        <View style={styles.roleCardsCol}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="I'm here to hire talent"
            disabled={selection.isPending}
            onPress={() => selection.mutate('CUSTOMER')}
            style={[styles.roleCard, selection.isPending && { opacity: 0.6 }]}
          >
            <View style={styles.roleIconBox}>
              <Ionicons
                name="briefcase-outline"
                size={24}
                color={ONBOARDING_COLORS.ink}
              />
            </View>
            <View style={styles.roleCardCopy}>
              <Text style={styles.roleCardTitle}>
                I&apos;m here to hire talent
              </Text>
              <Text style={styles.roleCardDesc}>
                Find verified skilled workers and crews in your area
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={ONBOARDING_COLORS.secondary}
            />
          </AnimatedPressable>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="I'm here to find work"
            disabled={selection.isPending}
            onPress={() => selection.mutate('WORKER')}
            style={[
              styles.roleCard,
              styles.roleCardPrimary,
              selection.isPending && { opacity: 0.6 },
            ]}
          >
            <View style={[styles.roleIconBox, styles.roleIconBoxPrimary]}>
              <Ionicons
                name="construct-outline"
                size={24}
                color={ONBOARDING_COLORS.ink}
              />
            </View>
            <View style={styles.roleCardCopy}>
              <Text style={styles.roleCardTitle}>
                I&apos;m here to find work
              </Text>
              <Text style={styles.roleCardDesc}>
                Showcase your trade, set your area, and receive job leads
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={ONBOARDING_COLORS.ink}
            />
          </AnimatedPressable>
        </View>

        {selection.isError && (
          <View accessibilityRole="alert" style={styles.alertBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color={ONBOARDING_COLORS.error}
            />
            <Text style={styles.alertBannerText}>
              {formatNetworkError(
                selection.error,
                'Could not set account role. Please try again.',
              )}
            </Text>
          </View>
        )}
      </Screen>
    );

  const trade = catalogue.trades.find((item) => item.id === data.tradeId);
  const locationComplete = Boolean(
    data.state.trim() &&
    data.district.trim() &&
    data.city.trim() &&
    /^[1-9][0-9]{5}$/.test(data.postalCode),
  );
  const stateOptions = canonicalLocations.states.map((state) => ({
    value: state.applicationStateCode,
    label: state.name,
  }));
  const stateLabel =
    stateOptions.find((state) => state.value === data.state)?.label ||
    data.state;
  const resolvedAvatarUri = resolveMediaUrl(data.profilePhotoUrl);

  const titles =
    role === 'CUSTOMER'
      ? ['Your details', 'Your location', 'Review your profile']
      : [
          'About you',
          'Your trade and skills',
          'Location and availability',
          'Review your profile',
        ];
  const onboardingReviewStep = !editing && step === last;
  const workerOnboardingStep = !editing && role === 'WORKER';
  const uiTitles = editing
    ? titles
    : onboardingReviewStep
      ? ['Review your profile']
      : role === 'CUSTOMER'
        ? ['Your profile and location']
        : ['Step 1: About You & Your Trade', 'Step 2: Work Location'];
  const uiStep = editing
    ? step
    : onboardingReviewStep
      ? 0
      : role === 'WORKER' && step >= locationStep
        ? 1
        : 0;
  const uiLast = uiTitles.length - 1;
  const finishesOnCurrentStep =
    !editing &&
    (step === last ||
      (locationVisible && (role === 'CUSTOMER' || step === locationStep)));
  const nextStep = finishesOnCurrentStep
    ? last
    : role === 'WORKER' && workerCombinedStep
      ? locationStep
      : Math.min(last, step + 1);

  const numericTeamSize =
    typeof data.teamSize === 'number' && Number.isFinite(data.teamSize)
      ? data.teamSize
      : null;

  return (
    <Screen>
      {/* Header */}
      <View style={styles.pageHeader}>
        <Text accessibilityRole="header" style={styles.pageTitle}>
          {editing
            ? 'My profile'
            : workerOnboardingStep
              ? 'Build your worker profile'
              : customerCombinedStep
                ? 'Your profile and location'
                : (titles[step] ?? uiTitles[uiStep])}
        </Text>
        <Text style={styles.pageSubtitle}>
          {editing
            ? 'Your details, all in one place.'
            : workerOnboardingStep
              ? 'Tell customers about yourself and the work you do.'
              : 'Let’s get your profile ready.'}
        </Text>
      </View>

      {/* Edit Profile Hero Card */}
      {editing && (
        <View style={styles.editHeroCard}>
          <View style={styles.editAvatar}>
            {resolvedAvatarUri ? (
              <Image
                source={{ uri: resolvedAvatarUri }}
                style={styles.editAvatarImg}
                resizeMode="cover"
              />
            ) : (
              <Text style={styles.editAvatarInitials}>
                {(
                  data.fullName.trim() ||
                  session?.fullName ||
                  (role === 'CUSTOMER' ? 'Customer' : 'Worker')
                )
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((word) => word.charAt(0))
                  .join('')
                  .toUpperCase()}
              </Text>
            )}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.editHeroName}>
              {data.fullName.trim() ||
                session?.fullName ||
                (role === 'CUSTOMER' ? 'Customer account' : 'Worker account')}
            </Text>
            {(session?.phone || session?.contactPhone) && (
              <Text style={styles.editHeroMeta}>
                {session?.phone || session?.contactPhone}
              </Text>
            )}
            <Text style={styles.editHeroStatus}>
              {session?.phone ? 'Phone verified' : 'Signed in'} ·{' '}
              {role === 'CUSTOMER' ? 'Customer' : 'Worker'}
            </Text>
          </View>
        </View>
      )}

      {/* Two-Step Progress Indicator for Worker Onboarding */}
      {workerOnboardingStep && !onboardingReviewStep ? (
        <View
          accessibilityLabel={`Step ${uiStep + 1} of 2: ${uiTitles[uiStep]}`}
          style={styles.workerStepperCard}
        >
          <View style={styles.workerStepperTopRow}>
            <Text style={styles.workerStepperLabel}>
              Step {uiStep + 1} of 2
            </Text>
            <Text style={styles.workerStepperPercent}>
              {uiStep === 0 ? '50% complete' : 'Final step'}
            </Text>
          </View>

          <View style={styles.progressTrackBg}>
            <View
              style={[
                styles.progressTrackFill,
                { width: uiStep === 0 ? '50%' : '100%' },
              ]}
            />
          </View>

          <View
            style={[
              styles.workerStepsRow,
              isCompact && { flexDirection: 'column' },
            ]}
          >
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Step 1: About You & Your Trade"
              accessibilityState={{ selected: uiStep === 0 }}
              disabled={uiStep === 0 || save.isPending}
              onPress={() => {
                if (uiStep === 1) {
                  setStep(1);
                  setNotice(null);
                  setErrorScopeStep(null);
                }
              }}
              style={[
                styles.stepPill,
                uiStep === 0 ? styles.stepPillActive : styles.stepPillDone,
              ]}
            >
              <View
                style={[
                  styles.stepNumBadge,
                  uiStep === 0 ? styles.stepNumActive : styles.stepNumDone,
                ]}
              >
                {uiStep > 0 ? (
                  <Ionicons
                    name="checkmark"
                    size={13}
                    color={ONBOARDING_COLORS.background}
                  />
                ) : (
                  <Text style={styles.stepNumText}>1</Text>
                )}
              </View>
              <Text
                numberOfLines={2}
                style={[
                  styles.stepPillText,
                  uiStep === 0 && styles.stepPillTextActive,
                ]}
              >
                Step 1: About You &amp; Your Trade
              </Text>
            </AnimatedPressable>

            <View
              style={[
                styles.stepPill,
                uiStep === 1 ? styles.stepPillActive : styles.stepPillInactive,
              ]}
            >
              <View
                style={[
                  styles.stepNumBadge,
                  uiStep === 1 ? styles.stepNumActive : styles.stepNumInactive,
                ]}
              >
                <Text
                  style={[
                    styles.stepNumText,
                    uiStep !== 1 && { color: ONBOARDING_COLORS.secondary },
                  ]}
                >
                  2
                </Text>
              </View>
              <Text
                numberOfLines={2}
                style={[
                  styles.stepPillText,
                  uiStep === 1
                    ? styles.stepPillTextActive
                    : styles.stepPillTextMuted,
                ]}
              >
                Step 2: Work Location
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <View
          style={{ gap: 10 }}
          accessibilityLabel={`Step ${uiStep + 1} of ${uiLast + 1}`}
        >
          <View
            style={{
              flexDirection: 'row',
              gap: 6,
              paddingHorizontal: 32,
              alignItems: 'center',
              justifyContent: uiTitles.length === 1 ? 'center' : undefined,
            }}
          >
            {uiTitles.map((title, index) => (
              <View
                key={title}
                style={{
                  flex: index < uiTitles.length - 1 ? 1 : 0,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 9,
                    borderWidth: 2,
                    borderColor:
                      index <= uiStep
                        ? ONBOARDING_COLORS.yellow
                        : ONBOARDING_COLORS.border,
                    backgroundColor:
                      index <= uiStep
                        ? ONBOARDING_COLORS.yellow
                        : ONBOARDING_COLORS.background,
                  }}
                />
                {index < uiTitles.length - 1 && (
                  <View
                    style={{
                      flex: 1,
                      height: 3,
                      borderRadius: 3,
                      backgroundColor:
                        index < uiStep
                          ? ONBOARDING_COLORS.yellow
                          : ONBOARDING_COLORS.border,
                    }}
                  />
                )}
              </View>
            ))}
          </View>
          <Text style={styles.genericStepperCaption}>
            {uiStep + 1} of {uiLast + 1} · {uiTitles[uiStep]}
          </Text>
        </View>
      )}

      {/* Main Content Card */}
      <View style={styles.mainCard}>
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={styles.cardHeading}>
            {step === last
              ? editing
                ? 'Profile summary'
                : 'Review details'
              : customerCombinedStep
                ? 'Your details and location'
                : workerCombinedStep
                  ? 'Step 1: About You & Your Trade'
                  : step === 0
                    ? 'Personal information'
                    : step === locationStep
                      ? workerOnboardingStep
                        ? 'Step 2: Work Location'
                        : 'Address details'
                      : 'Skills & experience'}
          </Text>
          <Text style={styles.cardSubheading}>
            {customerCombinedStep
              ? 'Confirm your details and address, then complete your profile.'
              : workerCombinedStep
                ? 'Add your contact details, work setup, photo, primary trade, and skills.'
                : step === 0
                  ? 'Help people know who they’re working with.'
                  : step === last
                    ? editing
                      ? 'Your information currently visible on your profile.'
                      : 'Check your information before completing your profile.'
                    : role === 'WORKER'
                      ? 'Set your service area and work availability so local customers can hire you.'
                      : 'Keep your information accurate and up to date.'}
          </Text>
        </View>

        {/* STEP 0 / WORKER STEP 1 PERSONAL & ACCOUNT DETAILS */}
        {(step === 0 || workerCombinedStep) && (
          <View style={styles.sectionGap}>
            <Input
              label="Full name"
              value={data.fullName}
              onChangeText={(v) => field('fullName', v)}
              placeholder="e.g. Suresh Kumar"
              maxLength={120}
              autoCapitalize="words"
              editable={!save.isPending}
              error={fieldErrors.fullName}
            />

            <ContactPhoneField key={session?.userId} />

            {role === 'CUSTOMER' ? (
              <>
                <CustomerCategories
                  value={data.customerType}
                  options={catalogue.customerTypes}
                  onChange={(value) => field('customerType', value)}
                />
                <Input
                  label="Company or business name (optional)"
                  value={data.companyName}
                  onChangeText={(v) => field('companyName', v)}
                  placeholder="Optional business or organization name"
                  maxLength={180}
                  autoCapitalize="words"
                />
              </>
            ) : (
              <>
                {/* Worker Type Cards: Individual vs Team */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Work setup</Text>
                  <View
                    style={[
                      styles.workerTypeGrid,
                      isCompact && { flexDirection: 'column' },
                    ]}
                  >
                    <AnimatedPressable
                      accessibilityRole="radio"
                      accessibilityLabel="Individual"
                      accessibilityState={{
                        checked: data.workerType === 'INDIVIDUAL',
                      }}
                      disabled={save.isPending}
                      onPress={() => {
                        setNotice(null);
                        setData((old) => ({
                          ...old,
                          workerType: 'INDIVIDUAL',
                          teamName: '',
                          teamSize: null,
                        }));
                      }}
                      style={[
                        styles.typeCard,
                        data.workerType === 'INDIVIDUAL' &&
                          styles.typeCardSelected,
                      ]}
                    >
                      <View
                        style={[
                          styles.typeIconBox,
                          data.workerType === 'INDIVIDUAL' &&
                            styles.typeIconBoxSelected,
                        ]}
                      >
                        <Ionicons
                          name="person-outline"
                          size={20}
                          color={ONBOARDING_COLORS.ink}
                        />
                      </View>
                      <Text style={styles.typeTitle}>Individual</Text>
                      <Text style={styles.typeHint}>
                        Work solo &amp; get direct leads
                      </Text>
                    </AnimatedPressable>

                    <AnimatedPressable
                      accessibilityRole="radio"
                      accessibilityLabel="Team"
                      accessibilityState={{
                        checked: data.workerType === 'TEAM',
                      }}
                      disabled={save.isPending}
                      onPress={() => field('workerType', 'TEAM')}
                      style={[
                        styles.typeCard,
                        data.workerType === 'TEAM' && styles.typeCardSelected,
                      ]}
                    >
                      <View
                        style={[
                          styles.typeIconBox,
                          data.workerType === 'TEAM' &&
                            styles.typeIconBoxSelected,
                        ]}
                      >
                        <Ionicons
                          name="people-outline"
                          size={20}
                          color={ONBOARDING_COLORS.ink}
                        />
                      </View>
                      <Text style={styles.typeTitle}>Team</Text>
                      <Text style={styles.typeHint}>
                        Manage a crew of 2+ workers
                      </Text>
                    </AnimatedPressable>
                  </View>
                  {!!fieldErrors.workerType && (
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      {fieldErrors.workerType}
                    </Text>
                  )}
                </View>

                {data.workerType === 'TEAM' && (
                  <View style={styles.teamDetailsBox}>
                    <Input
                      label="Team name"
                      value={data.teamName}
                      onChangeText={(v) => field('teamName', v)}
                      placeholder="e.g. Kaveri Electrical Crew"
                      maxLength={120}
                      autoCapitalize="words"
                      editable={!save.isPending}
                      error={fieldErrors.teamName}
                    />

                    <View style={styles.fieldGroup}>
                      <View style={styles.stepperLabelRow}>
                        <Text style={styles.fieldLabel}>Team size</Text>
                        <Text style={styles.rangeHint}>2–1000 people</Text>
                      </View>
                      <View
                        style={[
                          styles.teamSizeRow,
                          !!fieldErrors.teamSize && styles.teamSizeErrorBorder,
                        ]}
                      >
                        <AnimatedPressable
                          accessibilityRole="button"
                          accessibilityLabel="Decrease team size"
                          disabled={
                            save.isPending ||
                            (numericTeamSize !== null && numericTeamSize <= 2)
                          }
                          onPress={() => {
                            const nextVal =
                              numericTeamSize === null
                                ? 2
                                : Math.max(2, numericTeamSize - 1);
                            field('teamSize', nextVal);
                          }}
                          style={[
                            styles.stepBtn,
                            (save.isPending ||
                              (numericTeamSize !== null &&
                                numericTeamSize <= 2)) &&
                              styles.stepBtnDisabled,
                          ]}
                        >
                          <Ionicons
                            name="remove"
                            size={18}
                            color={ONBOARDING_COLORS.ink}
                          />
                        </AnimatedPressable>

                        <View style={styles.teamSizeMiddle}>
                          <TextInput
                            accessibilityLabel="Team size"
                            value={
                              numericTeamSize !== null
                                ? String(numericTeamSize)
                                : ''
                            }
                            onChangeText={(raw) => {
                              const digits = raw.replace(/[^0-9]/g, '');
                              if (!digits) {
                                field('teamSize', null);
                                return;
                              }
                              const parsed = Number(digits);
                              if (Number.isFinite(parsed)) {
                                field(
                                  'teamSize',
                                  Math.min(1000, Math.trunc(parsed)),
                                );
                              }
                            }}
                            keyboardType="number-pad"
                            maxLength={4}
                            editable={!save.isPending}
                            placeholder="2"
                            placeholderTextColor={ONBOARDING_COLORS.secondary}
                            style={styles.teamSizeInput}
                          />
                          <Text style={styles.teamSizeUnit}>members</Text>
                        </View>

                        <AnimatedPressable
                          accessibilityRole="button"
                          accessibilityLabel="Increase team size"
                          disabled={
                            save.isPending ||
                            (numericTeamSize !== null &&
                              numericTeamSize >= 1000)
                          }
                          onPress={() => {
                            const nextVal =
                              numericTeamSize === null
                                ? 2
                                : Math.min(1000, numericTeamSize + 1);
                            field('teamSize', nextVal);
                          }}
                          style={[
                            styles.stepBtn,
                            (save.isPending ||
                              (numericTeamSize !== null &&
                                numericTeamSize >= 1000)) &&
                              styles.stepBtnDisabled,
                          ]}
                        >
                          <Ionicons
                            name="add"
                            size={18}
                            color={ONBOARDING_COLORS.ink}
                          />
                        </AnimatedPressable>
                      </View>
                      {!!fieldErrors.teamSize && (
                        <Text
                          accessibilityRole="alert"
                          style={styles.errorText}
                        >
                          {fieldErrors.teamSize}
                        </Text>
                      )}
                    </View>
                  </View>
                )}

                <ProfilePhotoUploader
                  value={data.profilePhotoUrl}
                  disabled={save.isPending}
                  error={fieldErrors.profilePhotoUrl}
                  onChange={(nextUrl) => field('profilePhotoUrl', nextUrl)}
                />
              </>
            )}
          </View>
        )}

        {/* TRADE, SKILLS & EXPERIENCE */}
        {workerTradeVisible && (
          <TradeAndSkillsSection
            trades={catalogue.trades}
            tradeId={data.tradeId}
            skillIds={data.skillIds}
            experienceYears={data.experienceYears}
            disabled={save.isPending}
            errors={fieldErrors}
            onChangeTrade={(nextTradeId, retainedSkills) => {
              setNotice(null);
              setData((old) => ({
                ...old,
                tradeId: nextTradeId,
                skillIds: retainedSkills,
              }));
            }}
            onToggleSkill={(skillId) => {
              const updated = data.skillIds.includes(skillId)
                ? data.skillIds.filter((id) => id !== skillId)
                : [...data.skillIds, skillId];
              field('skillIds', updated);
            }}
            onChangeExperience={(nextYears) =>
              field('experienceYears', nextYears)
            }
          />
        )}

        {/* WORK LOCATION & AVAILABILITY */}
        {locationVisible && (
          <WorkLocationSection
            data={data}
            isWorker={role === 'WORKER'}
            stateOptions={stateOptions}
            stateLabel={stateLabel}
            locatingGps={locatingGps}
            gpsInfoNote={gpsInfoNote}
            gpsError={gpsError}
            gpsCoords={gpsCoords}
            fieldsExpanded={locationFieldsExpanded}
            locationComplete={locationComplete}
            disabled={save.isPending}
            errors={fieldErrors}
            onDetectGps={() => {
              void locate(role === 'WORKER');
            }}
            onSelectPlace={handleSelectPlace}
            onExpandFields={() => setLocationFieldsExpanded(true)}
            onCollapseFields={() => setLocationFieldsExpanded(false)}
            onFieldChange={(key, value) => field(key, value)}
          />
        )}

        {/* REVIEW / SUMMARY STEP */}
        {step === last && (
          <View style={styles.reviewBox}>
            <View style={styles.reviewHeaderRow}>
              {role === 'WORKER' && !!resolvedAvatarUri && (
                <Image
                  accessibilityLabel="Profile photo preview"
                  source={{ uri: resolvedAvatarUri }}
                  style={styles.reviewAvatar}
                  resizeMode="cover"
                />
              )}
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.reviewName}>{data.fullName}</Text>
                {(session?.phone || session?.contactPhone) && (
                  <Text style={styles.reviewMeta}>
                    {session?.phone
                      ? session.phone
                      : `${session?.contactPhone} (Unverified)`}
                  </Text>
                )}
                <Text style={styles.reviewMeta}>
                  {role === 'CUSTOMER'
                    ? catalogue.customerTypes.find(
                        (item) => item.code === data.customerType,
                      )?.name
                    : data.workerType === 'TEAM'
                      ? 'Team'
                      : 'Individual'}
                </Text>
              </View>
            </View>

            {role === 'CUSTOMER' && !!data.companyName && (
              <Text style={styles.reviewMeta}>{data.companyName}</Text>
            )}

            {role === 'WORKER' && (
              <View style={styles.reviewDetailsList}>
                <Text style={styles.reviewMeta}>
                  {trade?.name} · {data.experienceYears} years experience
                </Text>
                <Text style={styles.reviewMeta}>
                  {trade?.skills
                    .filter((s) => data.skillIds.includes(s.id))
                    .map((s) => s.name)
                    .join(', ')}
                </Text>
                <Text style={styles.reviewMeta}>
                  Status: {data.availability}
                </Text>
                {data.workerType === 'TEAM' && (
                  <Text style={styles.reviewMeta}>
                    {data.teamName} · {data.teamSize} people
                  </Text>
                )}
              </View>
            )}

            <Text style={styles.reviewMeta}>
              {data.city}, {data.district}, {data.state} {data.postalCode}
            </Text>

            {!editing && (
              <Text style={styles.reviewHint}>
                Don&apos;t lose your progress. Save your profile now to avoid
                losing your work and start connecting with people.
              </Text>
            )}
            {editing && isDirty && (
              <Text style={styles.reviewUnsaved}>
                You have unsaved changes. Tap &quot;Save profile&quot; below to
                apply them.
              </Text>
            )}
          </View>
        )}
      </View>

      {/* Error & Status Notices */}
      {notice && (
        <View
          accessibilityRole={noticeKind === 'error' ? 'alert' : undefined}
          accessibilityLiveRegion="polite"
          style={[
            styles.noticeBanner,
            noticeKind === 'error'
              ? styles.noticeError
              : noticeKind === 'success'
                ? styles.noticeSuccess
                : styles.noticeInfo,
          ]}
        >
          <Ionicons
            name={
              noticeKind === 'error'
                ? 'alert-circle-outline'
                : noticeKind === 'success'
                  ? 'checkmark-circle-outline'
                  : 'information-circle-outline'
            }
            size={18}
            color={
              noticeKind === 'error'
                ? ONBOARDING_COLORS.error
                : noticeKind === 'success'
                  ? ONBOARDING_COLORS.success
                  : ONBOARDING_COLORS.ink
            }
          />
          <Text
            style={[
              styles.noticeText,
              noticeKind === 'error' && { color: ONBOARDING_COLORS.error },
              noticeKind === 'success' && { color: ONBOARDING_COLORS.success },
            ]}
          >
            {notice}
          </Text>
          {isUnauthorizedError(save.error) && (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Sign in again"
              onPress={() => setSignOutOpen(true)}
              style={styles.retryActionChip}
            >
              <Text style={styles.retryActionChipText}>Sign in</Text>
            </AnimatedPressable>
          )}
        </View>
      )}

      {/* Navigation & Submit Actions */}
      <View style={styles.actionsCol}>
        {(!editing || step < last || isDirty) && (
          <Action
            label={
              save.isPending
                ? 'Saving…'
                : finishesOnCurrentStep || step === last
                  ? editing
                    ? 'Save profile'
                    : 'Complete profile'
                  : editing
                    ? 'Continue'
                    : 'Continue to location'
            }
            loading={save.isPending}
            onPress={handlePrimarySubmit}
          />
        )}

        {(step > 0 || workerOnboardingStep) &&
          step > (workerOnboardingStep ? 1 : 0) && (
            <Action
              label={editing && step === last ? 'Edit details' : 'Back'}
              variant={
                editing && step === last && !isDirty ? 'primary' : 'secondary'
              }
              disabled={save.isPending}
              onPress={() => {
                setStep((old) =>
                  workerOnboardingStep && old <= 2 ? 1 : old - 1,
                );
                setNotice(null);
                setErrorScopeStep(null);
              }}
            />
          )}

        {!editing && step < last && (
          <Action
            label="Save progress"
            variant="secondary"
            disabled={save.isPending}
            onPress={handleSaveProgress}
          />
        )}

        {editing && role === 'WORKER' && (
          <ServiceAreas
            home={[data.city, data.district, data.state]
              .filter(Boolean)
              .join(', ')}
          />
        )}

        <Action
          label="Sign out"
          variant="quiet"
          disabled={save.isPending}
          onPress={() => setSignOutOpen(true)}
        />
      </View>

      <OnboardingConfirmDialog
        visible={signOutOpen}
        title="Sign out of Labourly?"
        message="Any changes you have not saved yet will be lost on this device."
        confirmLabel="Yes, sign out"
        cancelLabel="Stay"
        destructive
        busy={signingOut}
        onConfirm={() => {
          void confirmSignOut();
        }}
        onCancel={() => setSignOutOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  loadErrorCard: {
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
    borderRadius: 18,
    padding: 20,
    gap: 12,
  },
  loadErrorTitle: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 18,
    fontWeight: '700',
  },
  loadErrorCopy: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  roleHero: {
    gap: 10,
    paddingTop: 4,
  },
  brandBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: ONBOARDING_COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  heroSubtitle: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 15,
    lineHeight: 22,
  },
  roleCardsCol: {
    gap: 12,
  },
  roleCard: {
    minHeight: 76,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  roleCardPrimary: {
    borderColor: ONBOARDING_COLORS.yellow,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
  },
  roleIconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconBoxPrimary: {
    backgroundColor: ONBOARDING_COLORS.yellow,
  },
  roleCardCopy: {
    flex: 1,
    gap: 3,
  },
  roleCardTitle: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  roleCardDesc: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: ONBOARDING_COLORS.errorSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  alertBannerText: {
    flex: 1,
    color: ONBOARDING_COLORS.error,
    fontSize: 13,
    fontWeight: '500',
  },
  pageHeader: {
    gap: 6,
  },
  pageTitle: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 15,
    lineHeight: 21,
  },
  editHeroCard: {
    backgroundColor: ONBOARDING_COLORS.yellow,
    borderRadius: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  editAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: ONBOARDING_COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  editAvatarImg: {
    width: 60,
    height: 60,
  },
  editAvatarInitials: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 22,
    fontWeight: '700',
  },
  editHeroName: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 18,
    fontWeight: '700',
  },
  editHeroMeta: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 13,
  },
  editHeroStatus: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 12,
    fontWeight: '600',
  },
  workerStepperCard: {
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  workerStepperTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  workerStepperLabel: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  workerStepperPercent: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 12,
    fontWeight: '600',
  },
  progressTrackBg: {
    height: 6,
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    overflow: 'hidden',
  },
  progressTrackFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.yellow,
  },
  workerStepsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stepPill: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
  },
  stepPillActive: {
    backgroundColor: ONBOARDING_COLORS.yellowTint,
    borderColor: ONBOARDING_COLORS.yellow,
  },
  stepPillDone: {
    backgroundColor: ONBOARDING_COLORS.successSoft,
    borderColor: ONBOARDING_COLORS.successBorder,
  },
  stepPillInactive: {
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    borderColor: ONBOARDING_COLORS.border,
  },
  stepNumBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumActive: {
    backgroundColor: ONBOARDING_COLORS.yellow,
  },
  stepNumDone: {
    backgroundColor: ONBOARDING_COLORS.success,
  },
  stepNumInactive: {
    backgroundColor: ONBOARDING_COLORS.border,
  },
  stepNumText: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  stepPillText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: ONBOARDING_COLORS.ink,
  },
  stepPillTextActive: {
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  stepPillTextMuted: {
    color: ONBOARDING_COLORS.secondary,
  },
  genericStepperCaption: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '600',
  },
  mainCard: {
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    borderRadius: 20,
    padding: 18,
    gap: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeading: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 18,
    fontWeight: '700',
  },
  cardSubheading: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 13,
    lineHeight: 19,
  },
  sectionGap: {
    gap: 16,
  },
  fieldGroup: {
    gap: 8,
  },
  fieldLabel: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  workerTypeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  typeCard: {
    flex: 1,
    minHeight: 96,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    padding: 12,
    gap: 6,
  },
  typeCardSelected: {
    borderColor: ONBOARDING_COLORS.yellowDark,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
  },
  typeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeIconBoxSelected: {
    backgroundColor: ONBOARDING_COLORS.yellow,
  },
  typeTitle: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  typeHint: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 12,
    lineHeight: 16,
  },
  teamDetailsBox: {
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    padding: 12,
    gap: 12,
  },
  stepperLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rangeHint: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 12,
    fontWeight: '500',
  },
  teamSizeRow: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    gap: 6,
  },
  teamSizeErrorBorder: {
    borderColor: ONBOARDING_COLORS.error,
  },
  stepBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.4,
  },
  teamSizeMiddle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  teamSizeInput: {
    minWidth: 44,
    textAlign: 'center',
    color: ONBOARDING_COLORS.ink,
    fontSize: 16,
    fontWeight: '700',
    paddingVertical: 4,
  },
  teamSizeUnit: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 13,
    fontWeight: '500',
  },
  errorText: {
    color: ONBOARDING_COLORS.error,
    fontSize: 12,
    fontWeight: '500',
  },
  reviewBox: {
    gap: 10,
  },
  reviewHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  reviewAvatar: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
  },
  reviewName: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 19,
    fontWeight: '700',
  },
  reviewDetailsList: {
    gap: 4,
  },
  reviewMeta: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  reviewHint: {
    color: ONBOARDING_COLORS.secondary,
    fontSize: 13,
    lineHeight: 19,
    paddingTop: 6,
  },
  reviewUnsaved: {
    color: ONBOARDING_COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  noticeError: {
    backgroundColor: ONBOARDING_COLORS.errorSoft,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  noticeSuccess: {
    backgroundColor: ONBOARDING_COLORS.successSoft,
    borderColor: ONBOARDING_COLORS.successBorder,
  },
  noticeInfo: {
    backgroundColor: ONBOARDING_COLORS.yellowSoft,
    borderColor: ONBOARDING_COLORS.yellow,
  },
  noticeText: {
    flex: 1,
    color: ONBOARDING_COLORS.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  retryActionChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: ONBOARDING_COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryActionChipText: {
    color: ONBOARDING_COLORS.background,
    fontSize: 12,
    fontWeight: '700',
  },
  actionsCol: {
    gap: 10,
  },
});
