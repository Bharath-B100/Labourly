import { useState, useEffect, useRef, type ComponentProps } from 'react';
import {
  Image,
  Text,
  View,
  TextInput,
  useWindowDimensions,
  StyleSheet,
  RefreshControl,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { getTrades, searchWorkers } from '../../api/marketplace';
import { apiJson } from '../../api/client';
import type { Draft } from '../../onboarding/profile';
import { useSession } from '../../auth/session';
import {
  hydrateOnboardingPermissions,
  useOnboardingPermissionsState,
} from '../../auth/permissions';
import { Action, AnimatedPressable } from '../../components/ui';
import { palette, LabourlyLogo } from '../../components/theme';
import { WorkerCard } from '../../components/WorkerCard';
import { NotificationBell } from '../../components/NotificationBell';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import {
  DEFAULT_HOME_FILTERS,
  HOME_COLORS,
  LocationSelectorSheet,
  WorkerFilterSheet,
  countActiveHomeFilters,
  type HomeWorkerFilters,
} from '../../components/HomeBottomSheets';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { useWebShellActive } from '../../web/WebShellContext';
import { formatNetworkError } from '../../utils/networkError';
import { getDefaultWorkerAvatar } from '../../assets/defaultAvatars';
import { indiaStates, citiesForState } from '../../location/indiaCities';
import { detectDeviceLocation } from '../../location/deviceLocation';

interface WorkRowItem {
  key: string;
  label: string;
  description: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  route:
    | '/(customer)/requirements'
    | '/(customer)/bookings'
    | '/(customer)/saved-workers';
  highlightIconBg?: boolean;
}

export default function CustomerHome() {
  const router = useRouter();
  const session = useSession((s) => s.session);
  const isBrowseOnlyProfile =
    session?.onboardingState === 'IN_PROGRESS' &&
    session?.onboardingStep === 'BROWSE_READY';
  const onboardingPerms = useOnboardingPermissionsState(session?.userId);
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const { width, fontScale } = useWindowDimensions();
  const webShellActive = useWebShellActive();
  const contentMaxWidth =
    webShellActive && width >= 980 ? 1160 : width >= 600 ? 760 : undefined;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showAllTrades, setShowAllTrades] = useState(false);
  const [showAllWorkersFallback, setShowAllWorkersFallback] = useState(false);

  const [locationOpen, setLocationOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [homeFilters, setHomeFilters] =
    useState<HomeWorkerFilters>(DEFAULT_HOME_FILTERS);
  const [filterDraft, setFilterDraft] =
    useState<HomeWorkerFilters>(DEFAULT_HOME_FILTERS);

  const [detectingGps, setDetectingGps] = useState(false);
  const [gps, setGps] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [gpsLabel, setGpsLabel] = useState('');
  const [gpsError, setGpsError] = useState('');
  const locationVersion = useRef(0);

  const selectManualLocation = () => {
    ++locationVersion.current;
    setGps(null);
    setGpsLabel('');
    setDetectingGps(false);
    setGpsError('');
    setShowAllWorkersFallback(false);
  };

  const [districtLabel, setDistrictLabel] = useState<string>('');
  const [selection, setSelection] = useState<{
    stateCode: string;
    cityId: string;
  } | null>(null);

  const profileQuery = useQuery({
    queryKey: ['home-customer-profile'],
    queryFn: async () => {
      try {
        const res = await apiJson<Draft>('/api/v1/profile/customer');
        return res ?? null;
      } catch {
        return null;
      }
    },
    staleTime: 60_000,
  });

  const saved = profileQuery.data?.data;
  const savedState = indiaStates.find(
    (state) =>
      state.name.toLowerCase() === saved?.state?.trim().toLowerCase() ||
      state.code === saved?.state,
  );
  const matches = savedState
    ? citiesForState(savedState.code).filter(
        (item) => item.name.toLowerCase() === saved?.city?.trim().toLowerCase(),
      )
    : [];
  const savedCity = matches.length === 1 ? matches[0] : undefined;
  const stateCode = selection?.stateCode ?? savedCity?.stateCode ?? '';
  const cityId = selection?.cityId ?? savedCity?.id ?? '';
  const cities = citiesForState(stateCode);
  const city = cities.find((item) => item.id === cityId);

  // Hydrate saved permission location first, then fall back to one-time device location if needed.
  useEffect(() => {
    let active = true;
    const requests = locationVersion;
    const version = ++requests.current;
    (async () => {
      try {
        const cached = await hydrateOnboardingPermissions(session?.userId);
        if (active && version === requests.current && cached.location) {
          if (
            cached.location.latitude != null &&
            cached.location.longitude != null
          ) {
            setGps({
              latitude: cached.location.latitude,
              longitude: cached.location.longitude,
            });
            setGpsLabel(
              cached.location.label ||
                [cached.location.city, cached.location.stateName]
                  .filter(Boolean)
                  .join(', ') ||
                'Current phone location',
            );
            return;
          }
          if (cached.location.stateCode && cached.location.cityId) {
            setSelection({
              stateCode: cached.location.stateCode,
              cityId: cached.location.cityId,
            });
            setDistrictLabel(cached.location.city || '');
            return;
          }
        }
        const res = await detectDeviceLocation();
        if (
          active &&
          version === requests.current &&
          res.latitude != null &&
          res.longitude != null
        ) {
          setGps({ latitude: res.latitude, longitude: res.longitude });
          setGpsLabel(
            res.city
              ? [res.city, res.stateName].filter(Boolean).join(', ')
              : 'Current phone location',
          );
        }
      } catch {
        // Fallback silently if offline or permission denied
      }
    })();
    return () => {
      active = false;
      ++requests.current;
    };
  }, [session?.userId]);

  const effectiveGps =
    gps ??
    (!selection &&
    onboardingPerms.location?.latitude != null &&
    onboardingPerms.location?.longitude != null
      ? {
          latitude: onboardingPerms.location.latitude,
          longitude: onboardingPerms.location.longitude,
        }
      : null);

  const catalogue = useQuery({
    queryKey: ['discovery-trades'],
    queryFn: getTrades,
  });

  const nearbyWorkersQuery = useQuery({
    queryKey: [
      'home-nearby-workers',
      effectiveGps?.latitude ?? null,
      effectiveGps?.longitude ?? null,
      city?.id ?? null,
      homeFilters.tradeId || null,
      homeFilters.availability,
      showAllWorkersFallback,
    ],
    queryFn: async () => {
      const useLocationFilter =
        !showAllWorkersFallback && Boolean(effectiveGps || city?.id);
      const res = await searchWorkers({
        ...(homeFilters.tradeId ? { tradeId: homeFilters.tradeId } : {}),
        ...(useLocationFilter && effectiveGps
          ? {
              nearby: true,
              lat: effectiveGps.latitude,
              lng: effectiveGps.longitude,
              radiusKm: Number(homeFilters.radius) || 30,
            }
          : useLocationFilter && city?.id
            ? {
                cityId: city.id,
                lat: city.latitude,
                lng: city.longitude,
              }
            : {}),
        availability: homeFilters.availability,
        size: 6,
      });
      return res ?? { items: [], total: 0, page: 0, size: 6 };
    },
    staleTime: 30_000,
  });

  const refreshing =
    profileQuery.isFetching ||
    catalogue.isFetching ||
    nearbyWorkersQuery.isFetching;
  const refreshHome = () => {
    void Promise.all([
      profileQuery.refetch(),
      catalogue.refetch(),
      nearbyWorkersQuery.refetch(),
    ]);
  };

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const trades = catalogue.data?.filter((trade) =>
    `${trade.name} ${trade.code} ${trade.skills.map((skill) => skill.name).join(' ')}`
      .toLowerCase()
      .includes(trimmedQuery),
  );

  const visibleTrades =
    !trimmedQuery && trades && trades.length > 6 && !showAllTrades
      ? trades.slice(0, 6)
      : trades;

  const discover = (
    tradeId?: string,
    openFilters = false,
    filterOverride?: HomeWorkerFilters,
  ) => {
    const activeFilters = filterOverride ?? homeFilters;
    const effectiveTradeId = tradeId ?? (activeFilters.tradeId || undefined);
    router.push({
      pathname: '/(customer)/discover',
      params: {
        ...(effectiveTradeId ? { tradeId: effectiveTradeId } : {}),
        ...(openFilters ? { openFilters: 'true' } : {}),
        ...(activeFilters.availability !== 'ALL'
          ? { availability: activeFilters.availability }
          : {}),
        ...(activeFilters.radius !== '15'
          ? { radius: activeFilters.radius }
          : {}),
        ...(effectiveGps
          ? {
              lat: String(effectiveGps.latitude),
              lng: String(effectiveGps.longitude),
            }
          : city
            ? { cityId: city.id, stateCode }
            : {}),
      },
    });
  };

  const submitSearch = () => {
    if (!trimmedQuery) return;
    const exactMatch = catalogue.data?.find(
      (trade) =>
        trade.name.toLowerCase() === trimmedQuery ||
        trade.code.toLowerCase() === trimmedQuery ||
        trade.skills.some((skill) => skill.name.toLowerCase() === trimmedQuery),
    );
    if (exactMatch) {
      discover(exactMatch.id);
      return;
    }
    if (trades?.length === 1 && trades[0]) {
      discover(trades[0].id);
    }
  };

  const columns =
    fontScale >= 1.5
      ? 1
      : width < 360 || (fontScale >= 1.25 && width < 520)
        ? 2
        : width >= 700
          ? 4
          : 3;
  const cardWidth =
    columns === 1
      ? '100%'
      : columns === 2
        ? '48.2%'
        : columns === 3
          ? '31.3%'
          : '23.3%';
  const horizontalPadding =
    width >= 900 ? 32 : width >= 600 ? 24 : width < 360 ? 14 : 16;

  const activeDistrict =
    districtLabel || (city ? city.name : '') || saved?.district || '';
  const activeStateName =
    indiaStates.find((state) => state.code === stateCode)?.name ||
    saved?.state ||
    '';
  const locationDisplay = gps
    ? gpsLabel || 'Current phone location'
    : activeDistrict && activeStateName
      ? `${activeDistrict}, ${activeStateName}`
      : city
        ? `${city.name}, ${activeStateName}`
        : 'Choose your work location';

  const activeFilterCount = countActiveHomeFilters(homeFilters);

  const workRows: WorkRowItem[] = [
    {
      key: 'requirements',
      label: 'My Jobs & Quotations',
      description: 'Track posted requirements and compare quotes',
      icon: 'document-text-outline',
      route: '/(customer)/requirements',
    },
    {
      key: 'bookings',
      label: 'My Bookings',
      description: 'View schedules, active jobs and status',
      icon: 'calendar-outline',
      route: '/(customer)/bookings',
    },
    ...(features.myCrewEnabled
      ? [
          {
            key: 'crew',
            label: t('myCrewTab', 'My Crew'),
            description: t('rehireOneTap', 'Rehire trusted workers in 1 tap'),
            icon: 'flash-outline' as const,
            route: '/(customer)/saved-workers' as const,
            highlightIconBg: true,
          },
        ]
      : []),
  ];

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const isScrolled = event.nativeEvent.contentOffset.y > 4;
    if (isScrolled !== scrolled) setScrolled(isScrolled);
  };

  const handleDetectGps = async () => {
    const version = ++locationVersion.current;
    setDetectingGps(true);
    try {
      const res = await detectDeviceLocation();
      if (version !== locationVersion.current) return;
      if (res.latitude == null || res.longitude == null)
        throw new Error(res.error || 'Could not get location. Choose a city.');
      setGps({ latitude: res.latitude, longitude: res.longitude });
      setGpsLabel(
        res.city
          ? [res.city, res.stateName].filter(Boolean).join(', ')
          : 'Current phone location',
      );
      setGpsError('');
      setLocationOpen(false);
    } catch (error) {
      if (version !== locationVersion.current) return;
      setGpsError(
        error instanceof Error
          ? error.message
          : 'Could not get location. Choose a city.',
      );
    } finally {
      if (version === locationVersion.current) setDetectingGps(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      {/* Pinned Header + Search Bar for reliable top placement and quick scroll access */}
      <View
        style={[
          styles.stickyHeaderOuter,
          scrolled && styles.stickyHeaderScrolled,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <View style={[styles.centeredColumn, { maxWidth: contentMaxWidth }]}>
          {!webShellActive && (
            <View style={styles.headerRow}>
              <View style={styles.brandAndLocationColumn}>
                <LabourlyLogo width={124} />
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose work location"
                  accessibilityState={{ expanded: locationOpen }}
                  onPress={() => setLocationOpen(true)}
                  hitSlop={4}
                  style={({ pressed }) => [
                    styles.locationPill,
                    pressed && styles.surfacePressed,
                  ]}
                >
                  <Ionicons
                    name="location-sharp"
                    size={16}
                    color={HOME_COLORS.ink}
                  />
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={styles.locationPillText}
                  >
                    {locationDisplay}
                  </Text>
                  <Ionicons
                    name="chevron-down"
                    size={15}
                    color={HOME_COLORS.secondaryText}
                  />
                </AnimatedPressable>
              </View>

              <View style={styles.headerActions}>
                <NotificationBell />
                <ChatHeaderButton role="CUSTOMER" />
              </View>
            </View>
          )}
          {webShellActive && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                marginBottom: 4,
              }}
            >
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Choose work location"
                accessibilityState={{ expanded: locationOpen }}
                onPress={() => setLocationOpen(true)}
                hitSlop={4}
                style={({ pressed }) => [
                  styles.locationPill,
                  pressed && styles.surfacePressed,
                ]}
              >
                <Ionicons
                  name="location-sharp"
                  size={16}
                  color={HOME_COLORS.ink}
                />
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={styles.locationPillText}
                >
                  {locationDisplay}
                </Text>
                <Ionicons
                  name="chevron-down"
                  size={15}
                  color={HOME_COLORS.secondaryText}
                />
              </AnimatedPressable>
            </View>
          )}

          <View
            style={[
              styles.searchBarContainer,
              searchFocused && styles.searchBarFocused,
            ]}
          >
            <Ionicons
              name="search-outline"
              size={20}
              color={HOME_COLORS.secondaryText}
            />
            <TextInput
              accessibilityLabel="Search trades"
              placeholder="Search for workers, skills or jobs..."
              placeholderTextColor={HOME_COLORS.secondaryText}
              value={searchQuery}
              onChangeText={setSearchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onSubmitEditing={submitSearch}
              returnKeyType="search"
              multiline={false}
              numberOfLines={1}
              style={styles.searchInput}
            />
            {!!searchQuery && (
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearchQuery('')}
                hitSlop={6}
                style={styles.clearButton}
              >
                <Ionicons
                  name="close-circle"
                  size={20}
                  color={HOME_COLORS.secondaryText}
                />
              </AnimatedPressable>
            )}
            <View style={styles.searchBarDivider} />
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Filter trades"
              accessibilityHint="Opens worker search filters"
              accessibilityState={{ expanded: filterOpen }}
              onPress={() => {
                setFilterDraft(homeFilters);
                setFilterOpen(true);
              }}
              hitSlop={6}
              style={({ pressed }) => [
                styles.filterIconButton,
                activeFilterCount > 0 && styles.filterIconButtonActive,
                pressed && styles.surfacePressed,
              ]}
            >
              <Ionicons
                name="options-outline"
                size={19}
                color={HOME_COLORS.ink}
              />
              {activeFilterCount > 0 && <View style={styles.filterBadgeDot} />}
            </AnimatedPressable>
          </View>
        </View>
      </View>

      {/* Main Scrollable Feed */}
      <ScrollView
        style={styles.scrollView}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={handleScroll}
        testID="screen-pull-refresh"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refreshHome}
            tintColor={HOME_COLORS.ink}
            colors={[HOME_COLORS.yellow]}
            progressBackgroundColor={HOME_COLORS.background}
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <View style={[styles.feedColumn, { maxWidth: contentMaxWidth }]}>
          {isBrowseOnlyProfile && (
            <View style={styles.completeProfileBanner}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.completeProfileTitle}>
                  Complete your Hire profile
                </Text>
                <Text style={styles.completeProfileSub}>
                  Add your name & customer details anytime to post projects and
                  book workers.
                </Text>
              </View>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Complete Profile"
                onPress={() => router.push('/complete-profile')}
                style={styles.completeProfileBtn}
              >
                <Text style={styles.completeProfileBtnText}>Finish Setup</Text>
              </AnimatedPressable>
            </View>
          )}

          {/* Section 1: Find Your Crew */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Find your crew
              </Text>
              {!!trades?.length && (
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    !trimmedQuery && trades.length > 6
                      ? showAllTrades
                        ? 'Show fewer categories'
                        : 'View all categories'
                      : 'View all categories'
                  }
                  onPress={() => {
                    if (!trimmedQuery && trades.length > 6) {
                      setShowAllTrades((prev) => !prev);
                    } else {
                      discover();
                    }
                  }}
                  hitSlop={6}
                  style={styles.viewAllButton}
                >
                  <Text style={styles.viewAllText}>
                    {!trimmedQuery && trades.length > 6
                      ? showAllTrades
                        ? 'Show less'
                        : `View all (${trades.length})`
                      : 'View all'}
                  </Text>
                  <Ionicons
                    name={
                      !trimmedQuery && trades.length > 6 && showAllTrades
                        ? 'chevron-up'
                        : 'chevron-forward'
                    }
                    size={15}
                    color={HOME_COLORS.secondaryText}
                  />
                </AnimatedPressable>
              )}
            </View>

            {catalogue.isPending && (
              <View style={styles.loadingBlock}>
                <View style={styles.skeletonRow}>
                  {[0, 1, 2].map((slot) => (
                    <View
                      key={slot}
                      style={[styles.skeletonCard, { width: cardWidth }]}
                    >
                      <View style={styles.skeletonAvatar} />
                      <View style={styles.skeletonLabel} />
                    </View>
                  ))}
                </View>
                <Text
                  accessibilityRole="progressbar"
                  style={styles.statusMessage}
                >
                  Loading trades…
                </Text>
              </View>
            )}

            {catalogue.isError && (
              <View style={styles.stateCard}>
                <Text accessibilityRole="alert" style={styles.stateCardTitle}>
                  Trades could not be loaded. Please try again.
                </Text>
                <Action
                  label="Retry trades"
                  variant="secondary"
                  onPress={() => void catalogue.refetch()}
                />
              </View>
            )}

            {catalogue.isSuccess && catalogue.data.length === 0 && (
              <View style={styles.stateCard}>
                <Text style={styles.stateCardText}>
                  No trades are available yet.
                </Text>
              </View>
            )}

            {!!catalogue.data?.length && trades?.length === 0 && (
              <View style={styles.stateCard}>
                <Text style={styles.stateCardText}>
                  No matching trades. Try another name.
                </Text>
              </View>
            )}

            {!!visibleTrades?.length && (
              <View style={styles.tradeGrid}>
                {visibleTrades.map((trade) => {
                  const selected = homeFilters.tradeId === trade.id;
                  return (
                    <AnimatedPressable
                      key={trade.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Find ${trade.name} workers`}
                      accessibilityState={{ selected }}
                      onPress={() => discover(trade.id)}
                      style={({ pressed }) => [
                        styles.tradeCard,
                        { width: cardWidth },
                        selected && styles.tradeCardSelected,
                        pressed && styles.tradeCardPressed,
                      ]}
                    >
                      <View style={styles.tradeImageFrame}>
                        <Image
                          source={getDefaultWorkerAvatar(trade.name)}
                          accessible={false}
                          style={styles.tradeAvatarImage}
                          resizeMode="cover"
                        />
                      </View>
                      <Text numberOfLines={1} style={styles.tradeCardName}>
                        {trade.name}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </View>
            )}

            {/* Section 2: Secondary Discovery Action */}
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Browse all workers"
              onPress={() => discover()}
              style={({ pressed }) => [
                styles.browseButton,
                activeFilterCount > 0 && styles.browseButtonWithFilters,
                pressed && styles.surfacePressed,
              ]}
            >
              <Ionicons
                name="options-outline"
                size={20}
                color={HOME_COLORS.ink}
              />
              <Text style={styles.browseButtonText}>Browse all workers</Text>
              {activeFilterCount > 0 && (
                <View style={styles.activeFilterPill}>
                  <Text style={styles.activeFilterPillText}>
                    {activeFilterCount}{' '}
                    {activeFilterCount === 1 ? 'filter' : 'filters'}
                  </Text>
                </View>
              )}
              <Ionicons
                name="chevron-forward"
                size={18}
                color={HOME_COLORS.secondaryText}
              />
            </AnimatedPressable>
          </View>

          {/* Section 3: Workers Available in Your Location */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {showAllWorkersFallback
                  ? 'More workers to explore'
                  : effectiveGps || city
                    ? `Workers near ${locationDisplay}`
                    : 'Discover workers'}
              </Text>
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => discover()}
                hitSlop={6}
                style={styles.viewAllButton}
              >
                <Text style={styles.viewAllText}>See all</Text>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={HOME_COLORS.ink}
                />
              </AnimatedPressable>
            </View>

            {nearbyWorkersQuery.isPending && (
              <Text style={styles.statusMessage}>
                {effectiveGps || city
                  ? `Finding workers near ${locationDisplay}…`
                  : 'Loading workers…'}
              </Text>
            )}

            {nearbyWorkersQuery.isError && (
              <View style={styles.stateCard}>
                <Text accessibilityRole="alert" style={styles.stateCardText}>
                  {formatNetworkError(
                    nearbyWorkersQuery.error,
                    'Nearby workers could not be loaded. Check your connection and try again.',
                  )}
                </Text>
                <Action
                  label="Retry nearby workers"
                  variant="secondary"
                  onPress={() => void nearbyWorkersQuery.refetch()}
                />
              </View>
            )}

            {nearbyWorkersQuery.isSuccess &&
              nearbyWorkersQuery.data.items.length === 0 && (
                <View style={styles.stateCard}>
                  <Text style={styles.stateCardText}>
                    {showAllWorkersFallback
                      ? 'No registered workers match your current filters yet.'
                      : `No workers found in ${locationDisplay} right now.`}
                  </Text>
                  {!showAllWorkersFallback && (
                    <Action
                      label="Show all available workers"
                      variant="secondary"
                      onPress={() => setShowAllWorkersFallback(true)}
                    />
                  )}
                </View>
              )}

            {(nearbyWorkersQuery.data?.items?.length ?? 0) > 0 && (
              <View style={{ gap: 10 }}>
                {nearbyWorkersQuery.data!.items.slice(0, 5).map((worker) => (
                  <WorkerCard key={worker.id} worker={worker} />
                ))}
              </View>
            )}
          </View>

          {/* Section 4: Primary Hero CTA Card */}
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Post a requirement"
            onPress={() => router.push('/(customer)/post')}
            style={({ pressed }) => [
              styles.heroCard,
              pressed && styles.heroCardPressed,
            ]}
          >
            <View style={styles.heroTextGroup}>
              <Text style={styles.heroHeadline}>
                Your next project starts here.
              </Text>
              <Text style={styles.heroDescription}>
                Find skilled professionals for your work. Post your requirement
                and receive quotations.
              </Text>
            </View>
            <View pointerEvents="none" style={styles.heroActionPill}>
              <View style={styles.heroActionLeft}>
                <Ionicons
                  name="add-circle"
                  size={20}
                  color={HOME_COLORS.yellow}
                />
                <Text style={styles.heroActionText}>Post a requirement</Text>
              </View>
              <Ionicons
                name="arrow-forward"
                size={18}
                color={HOME_COLORS.yellow}
              />
            </View>
          </AnimatedPressable>

          {/* Section 4: Manage Your Work */}
          <View style={styles.sectionBlock}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Manage your work
            </Text>
            <View style={styles.manageCard}>
              {workRows.map((row, index) => (
                <View key={row.key}>
                  {index > 0 && <View style={styles.manageDivider} />}
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={row.label}
                    onPress={() => router.push(row.route)}
                    style={({ pressed }) => [
                      styles.manageRow,
                      pressed && styles.surfacePressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.manageIconBox,
                        row.highlightIconBg && styles.manageIconBoxHighlight,
                      ]}
                    >
                      <Ionicons
                        name={row.icon}
                        size={20}
                        color={HOME_COLORS.ink}
                      />
                    </View>
                    <View style={styles.manageTextGroup}>
                      <Text style={styles.manageRowTitle}>{row.label}</Text>
                      <Text numberOfLines={1} style={styles.manageRowSubtitle}>
                        {row.description}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={HOME_COLORS.secondaryText}
                    />
                  </AnimatedPressable>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>

      <LocationSelectorSheet
        visible={locationOpen}
        onClose={() => setLocationOpen(false)}
        detectingGps={detectingGps}
        gpsError={gpsError}
        onDetectGps={() => void handleDetectGps()}
        stateCode={stateCode}
        cityId={cityId}
        cities={cities}
        onSelectHub={(hub) => {
          selectManualLocation();
          setSelection({ stateCode: hub.stateCode, cityId: hub.cityId });
          setDistrictLabel(hub.name);
          setLocationOpen(false);
        }}
        onChangeState={(value) => {
          selectManualLocation();
          setSelection({ stateCode: value, cityId: '' });
          setDistrictLabel('');
        }}
        onChangeCity={(value) => {
          const matched = cities.find((c) => c.id === value);
          selectManualLocation();
          setSelection({ stateCode, cityId: value });
          if (matched) setDistrictLabel(matched.name);
        }}
        canFindWorkers={Boolean(city || gps)}
        onFindWorkers={() => {
          setLocationOpen(false);
          discover();
        }}
      />

      <WorkerFilterSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        trades={catalogue.data ?? []}
        filters={filterDraft}
        locationLabel={locationDisplay}
        onChangeLocationPress={() => {
          setFilterOpen(false);
          setLocationOpen(true);
        }}
        onChangeFilters={setFilterDraft}
        onReset={() => {
          setFilterDraft(DEFAULT_HOME_FILTERS);
          setHomeFilters(DEFAULT_HOME_FILTERS);
        }}
        onApply={() => {
          setHomeFilters(filterDraft);
          setFilterOpen(false);
          discover(filterDraft.tradeId || undefined, false, filterDraft);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: HOME_COLORS.background,
  },
  stickyHeaderOuter: {
    backgroundColor: HOME_COLORS.background,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: HOME_COLORS.border,
  },
  stickyHeaderScrolled: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  centeredColumn: {
    width: '100%',
    alignSelf: 'center',
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandAndLocationColumn: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    minHeight: 40,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: HOME_COLORS.secondaryBackground,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
  },
  locationPillText: {
    color: HOME_COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HOME_COLORS.secondaryBackground,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 50,
    gap: 8,
  },
  searchBarFocused: {
    backgroundColor: HOME_COLORS.background,
    borderColor: HOME_COLORS.ink,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: HOME_COLORS.ink,
    minHeight: 44,
    paddingVertical: 0,
  },
  clearButton: {
    padding: 4,
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBarDivider: {
    width: 1,
    height: 22,
    backgroundColor: HOME_COLORS.border,
  },
  filterIconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: HOME_COLORS.background,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterIconButtonActive: {
    backgroundColor: HOME_COLORS.yellow,
    borderColor: HOME_COLORS.darkYellow,
  },
  filterBadgeDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: HOME_COLORS.ink,
    borderWidth: 1.5,
    borderColor: HOME_COLORS.background,
  },
  scrollView: {
    flex: 1,
    backgroundColor: HOME_COLORS.background,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 28,
    alignItems: 'center',
  },
  feedColumn: {
    width: '100%',
    gap: 20,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: HOME_COLORS.ink,
    flexShrink: 1,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: HOME_COLORS.background,
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: HOME_COLORS.ink,
  },
  loadingBlock: {
    gap: 8,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  skeletonCard: {
    minHeight: 122,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    backgroundColor: HOME_COLORS.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  skeletonAvatar: {
    width: 60,
    height: 60,
    borderRadius: 14,
    backgroundColor: HOME_COLORS.border,
  },
  skeletonLabel: {
    width: '72%',
    height: 12,
    borderRadius: 6,
    backgroundColor: HOME_COLORS.border,
  },
  statusMessage: {
    fontSize: 13,
    color: HOME_COLORS.secondaryText,
  },
  stateCard: {
    backgroundColor: HOME_COLORS.secondaryBackground,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  stateCardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: HOME_COLORS.ink,
  },
  stateCardText: {
    fontSize: 14,
    color: HOME_COLORS.secondaryText,
  },
  tradeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tradeCard: {
    minHeight: 126,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    backgroundColor: HOME_COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  tradeCardSelected: {
    borderColor: HOME_COLORS.darkYellow,
    backgroundColor: HOME_COLORS.softYellow,
  },
  tradeCardPressed: {
    backgroundColor: HOME_COLORS.softYellow,
    borderColor: HOME_COLORS.darkYellow,
  },
  tradeImageFrame: {
    width: 64,
    height: 64,
    aspectRatio: 1,
    borderRadius: 14,
    backgroundColor: HOME_COLORS.secondaryBackground,
    overflow: 'hidden',
  },
  tradeAvatarImage: {
    width: '100%',
    height: '100%',
  },
  tradeCardName: {
    color: palette.ink,
    fontSize: 13.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  browseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: HOME_COLORS.background,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
  },
  browseButtonWithFilters: {
    borderColor: HOME_COLORS.darkYellow,
  },
  browseButtonText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: HOME_COLORS.ink,
  },
  activeFilterPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: HOME_COLORS.yellow,
  },
  activeFilterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: HOME_COLORS.ink,
  },
  heroCard: {
    backgroundColor: HOME_COLORS.yellow,
    borderWidth: 1,
    borderColor: HOME_COLORS.darkYellow,
    borderRadius: 20,
    padding: 20,
    gap: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  heroCardPressed: {
    backgroundColor: '#F5BE1F',
  },
  heroTextGroup: {
    gap: 6,
  },
  heroHeadline: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    color: HOME_COLORS.ink,
  },
  heroDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: HOME_COLORS.ink,
  },
  heroActionPill: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: HOME_COLORS.ink,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroActionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  heroActionText: {
    fontSize: 15,
    fontWeight: '700',
    color: HOME_COLORS.background,
  },
  manageCard: {
    backgroundColor: HOME_COLORS.background,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    overflow: 'hidden',
  },
  manageDivider: {
    height: 1,
    backgroundColor: HOME_COLORS.border,
    marginLeft: 66,
  },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  manageIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: HOME_COLORS.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageIconBoxHighlight: {
    backgroundColor: HOME_COLORS.softYellow,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  manageTextGroup: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  manageRowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: HOME_COLORS.ink,
  },
  manageRowSubtitle: {
    fontSize: 12.5,
    color: HOME_COLORS.secondaryText,
  },
  surfacePressed: {
    backgroundColor: HOME_COLORS.secondaryBackground,
  },
  completeProfileBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFBEB',
    borderColor: '#FFC928',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 14,
  },
  completeProfileTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: HOME_COLORS.ink,
  },
  completeProfileSub: {
    fontSize: 12.5,
    color: '#4B5563',
    lineHeight: 17,
  },
  completeProfileBtn: {
    backgroundColor: HOME_COLORS.ink,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  completeProfileBtnText: {
    color: HOME_COLORS.yellow,
    fontSize: 12.5,
    fontWeight: '800',
  },
});
