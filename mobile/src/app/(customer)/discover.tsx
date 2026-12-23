import { Ionicons } from '@expo/vector-icons';
import { GlassBackdrop, GlassCard, palette } from '../../components/theme';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { currentSearchLocation } from '../../location/currentSearchLocation';
import { indiaStates, citiesForState } from '../../location/indiaCities';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { getTrades, searchWorkers } from '../../api/marketplace';
import { WorkerCard } from '../../components/WorkerCard';
import {
  Action,
  Select,
  Loading,
  EmptyState,
  AnimatedPressable,
} from '../../components/ui';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import { VoiceSearchBar } from '../../components/VoiceSearchBar';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useWebShellActive } from '../../web/WebShellContext';
import { formatNetworkError } from '../../utils/networkError';

const initial = {
  tradeId: '',
  lat: '',
  lng: '',
  radius: '15',
  cityId: '',
  availability: 'ALL',
  page: 0,
};
export default function DiscoverScreen() {
  const {
    lat: requestedLat,
    lng: requestedLng,
    tradeId: requestedTrade,
    cityId: requestedCity,
    stateCode: requestedState,
    radius: requestedRadius,
    availability: requestedAvailability,
    openFilters: requestedOpenFilters,
  } = useLocalSearchParams<{
    lat?: string;
    lng?: string;
    tradeId?: string;
    cityId?: string;
    stateCode?: string;
    radius?: string;
    availability?: string;
    openFilters?: string;
  }>();
  const trade = typeof requestedTrade === 'string' ? requestedTrade : '';
  const radius =
    typeof requestedRadius === 'string' &&
    ['5', '15', '30', '50'].includes(requestedRadius)
      ? requestedRadius
      : initial.radius;
  const availability =
    typeof requestedAvailability === 'string' &&
    ['ALL', 'AVAILABLE', 'BUSY', 'UNAVAILABLE'].includes(requestedAvailability)
      ? requestedAvailability
      : initial.availability;
  const initialFiltersOpen = requestedOpenFilters === 'true';
  const city =
    typeof requestedState === 'string' && typeof requestedCity === 'string'
      ? citiesForState(requestedState).find((item) => item.id === requestedCity)
      : undefined;
  const gps =
    typeof requestedLat === 'string' &&
    typeof requestedLng === 'string' &&
    requestedLat.trim() &&
    requestedLng.trim() &&
    Number.isFinite(Number(requestedLat)) &&
    Number.isFinite(Number(requestedLng)) &&
    Math.abs(Number(requestedLat)) <= 90 &&
    Math.abs(Number(requestedLng)) <= 180
      ? { lat: requestedLat, lng: requestedLng }
      : undefined;
  return (
    <DiscoverContent
      key={`${trade}:${city?.id || ''}:${gps?.lat || ''}:${gps?.lng || ''}:${radius}:${availability}`}
      initialGps={gps}
      initialTrade={trade}
      initialCity={city}
      initialRadius={radius}
      initialAvailability={availability}
      initialFiltersOpen={initialFiltersOpen}
    />
  );
}
function DiscoverContent({
  initialTrade,
  initialCity,
  initialGps,
  initialRadius,
  initialAvailability,
  initialFiltersOpen,
}: {
  initialTrade: string;
  initialGps?: { lat: string; lng: string };
  initialCity?: ReturnType<typeof citiesForState>[number];
  initialRadius: string;
  initialAvailability: string;
  initialFiltersOpen: boolean;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const webShellActive = useWebShellActive();
  const isDesktopWeb = webShellActive && width >= 980;
  const isTwoColumn = webShellActive && width >= 1120;
  const isCompact = width < 520;
  const { features } = useAppConfig();
  const [activeTab, setActiveTab] = useState<
    'All' | 'Nearby' | 'Verified' | 'Top Rated'
  >('All');
  const starting = {
    ...initial,
    tradeId: initialTrade,
    radius: initialRadius,
    availability: initialAvailability,
    ...initialGps,
    ...(initialCity
      ? {
          lat: String(initialCity.latitude),
          lng: String(initialCity.longitude),
          cityId: initialCity.id,
        }
      : {}),
  };
  const [draft, setDraft] = useState(starting);
  const [applied, setApplied] = useState(starting);
  const [validation, setValidation] = useState('');
  const [locating, setLocating] = useState(!initialCity && !initialGps);
  const [locationError, setLocationError] = useState('');
  const [locationSource, setLocationSource] = useState(
    initialCity
      ? `${initialCity.name} city centre`
      : initialGps
        ? 'Current phone location'
        : '',
  );
  const [stateCode, setStateCode] = useState(initialCity?.stateCode || '');
  const [cityId, setCityId] = useState(initialCity?.id || '');
  const cities = citiesForState(stateCode);
  const lookupVersion = useRef(0);
  const locate = useCallback(async () => {
    const version = ++lookupVersion.current;
    setLocating(true);
    setLocationError('');
    try {
      const { latitude, longitude } = await currentSearchLocation();
      if (version !== lookupVersion.current) return;

      const coordinates = {
        lat: String(latitude),
        lng: String(longitude),
        cityId: '',
        page: 0,
      };
      setDraft((previous) => ({ ...previous, ...coordinates }));
      setApplied((previous) => ({ ...previous, ...coordinates }));
      setLocationSource('Current phone location');
      setStateCode('');
      setCityId('');
      setValidation('');
    } catch (error) {
      if (version === lookupVersion.current)
        setLocationError(
          error instanceof Error
            ? error.message
            : 'Could not get your location. Try again or enter it manually.',
        );
    } finally {
      if (version === lookupVersion.current) setLocating(false);
    }
  }, []);
  useEffect(() => {
    if (initialCity || initialGps) return;
    const invalidateLookup = () => {
      lookupVersion.current++;
    };
    // Schedule the asynchronous device request; cleanup ignores late results.
    const timer = setTimeout(() => {
      void locate();
    }, 0);
    return () => {
      clearTimeout(timer);
      invalidateLookup();
    };
  }, [locate, initialCity, initialGps]);
  const [locationOpen, setLocationOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(initialFiltersOpen);
  const catalogue = useQuery({
    queryKey: ['discovery-trades'],
    queryFn: getTrades,
  });
  // Validate deep-link identifiers against the server catalogue before querying.
  const tradeId = catalogue.data?.some((trade) => trade.id === applied.tradeId)
    ? applied.tradeId
    : undefined;
  const workers = useQuery({
    queryKey: ['discovery-workers', applied, tradeId, activeTab],
    enabled: !!applied.lat && !!applied.lng && catalogue.isSuccess,
    queryFn: () =>
      searchWorkers({
        tradeId,
        nearby: activeTab === 'Nearby',
        page: applied.page,
        availability: applied.availability || undefined,
        lat: Number(applied.lat),
        lng: Number(applied.lng),
        radiusKm: Number(applied.radius),
        cityId: applied.cityId || undefined,
      }),
  });
  const search = () => {
    const lat = Number(draft.lat),
      lng = Number(draft.lng),
      radius = Number(draft.radius);
    if (
      !draft.lat.trim() ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !draft.lng.trim() ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180 ||
      !Number.isFinite(radius) ||
      radius <= 0
    ) {
      setValidation(
        'Choose a city or use your current location before searching.',
      );
      return;
    }
    setValidation('');
    const next = { ...draft, page: 0 };
    if (JSON.stringify(next) === JSON.stringify(applied))
      void workers.refetch();
    else setApplied(next);
  };

  const selectedTrade = catalogue.data?.find(
    (t) => t.id === applied.tradeId || t.id === draft.tradeId,
  );

  const getPluralTrade = (name?: string) => {
    if (!name) return 'Workers';
    const clean = name.trim();
    if (clean.toLowerCase().endsWith('man')) {
      return clean.slice(0, -3) + 'men';
    }
    if (clean.toLowerCase().endsWith('s')) {
      return clean;
    }
    return clean + 's';
  };

  const headerTradeTitle = selectedTrade
    ? getPluralTrade(selectedTrade.name)
    : 'Workers';

  const selectedCityObj = applied.cityId
    ? cities.find((c) => c.id === applied.cityId)
    : undefined;

  const headerDistrict =
    selectedCityObj?.name ||
    (locationSource
      ? (locationSource.split(',')[0] || '')
          .replace('📍', '')
          .replace('(HQ)', '')
          .replace('city centre', '')
          .trim()
      : 'your area');

  const headerLocationTitle = `in ${headerDistrict || 'your area'}`;

  const ratedWorkers = (workers.data?.items ?? [])
    .filter((w) => w.averageRating != null && (w.reviewCount ?? 0) > 0)
    .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0));

  const unsupportedFilter =
    activeTab === 'Verified' ||
    (activeTab === 'Top Rated' && ratedWorkers.length === 0);
  const displayedWorkers =
    activeTab === 'Top Rated' ? ratedWorkers : (workers.data?.items ?? []);
  const workerRows: (typeof displayedWorkers)[] = [];
  if (isTwoColumn) {
    for (let i = 0; i < displayedWorkers.length; i += 2) {
      workerRows.push(displayedWorkers.slice(i, i + 2));
    }
  }

  return (
    <SafeAreaView
      className={webShellActive ? 'flex-1' : 'flex-1 bg-canvas'}
      style={[styles.safeArea, webShellActive && styles.safeAreaWeb]}
    >
      {!webShellActive && <GlassBackdrop />}
      <ScrollView
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          isDesktopWeb && styles.scrollContentDesktop,
        ]}
      >
        <View
          style={[
            styles.innerContainer,
            isDesktopWeb && styles.innerContainerDesktop,
          ]}
        >
          {/* Header: clean page intro on desktop web, compact nav bar on mobile */}
          {isDesktopWeb ? (
            <View style={styles.desktopHeader}>
              <View style={styles.desktopHeaderText}>
                <Text accessibilityRole="header" style={styles.desktopTitle}>
                  {headerTradeTitle}{' '}
                  <Text style={styles.desktopTitleMuted}>
                    {headerLocationTitle}
                  </Text>
                </Text>
                <Text style={styles.desktopSubtitle}>
                  Browse local workers by availability, trade, and service area.
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.mobileHeader}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Go back"
                onPress={() => {
                  if (router.canGoBack?.()) {
                    router.back();
                  } else {
                    router.replace('/(customer)/home');
                  }
                }}
                hitSlop={12}
                style={({ pressed }) => [
                  styles.mobileHeaderBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="chevron-back" size={24} color="#0F172A" />
              </AnimatedPressable>

              <View style={styles.mobileHeaderCenter}>
                <Text numberOfLines={1} style={styles.mobileHeaderTitle}>
                  {headerTradeTitle}
                </Text>
                <Text numberOfLines={1} style={styles.mobileHeaderSubtitle}>
                  {headerLocationTitle}
                </Text>
              </View>

              <View style={styles.mobileHeaderActions}>
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Search workers or change filters"
                  onPress={() => setFiltersOpen((prev) => !prev)}
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.mobileHeaderBtn,
                    filtersOpen && styles.mobileHeaderBtnActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="search" size={20} color="#0F172A" />
                </AnimatedPressable>
                {!webShellActive && <ChatHeaderButton role="CUSTOMER" />}
              </View>
            </View>
          )}

          {features.voiceUxEnabled && (
            <VoiceSearchBar
              onSelectTradeIntent={(tradeCode, cityHint) => {
                const matchedTrade = (catalogue.data ?? []).find(
                  (tr) => tr.code.toUpperCase() === tradeCode.toUpperCase(),
                );
                const tamilNaduCode =
                  indiaStates.find((s) => s.name.toLowerCase() === 'tamil nadu')
                    ?.code ?? '25';
                const tnCity = citiesForState(tamilNaduCode).find(
                  (c) => c.name.toLowerCase() === cityHint.toLowerCase(),
                );
                const nextTradeId = matchedTrade
                  ? matchedTrade.id
                  : draft.tradeId;
                const nextState = tnCity ? tamilNaduCode : stateCode;
                const nextCity = tnCity
                  ? {
                      cityId: tnCity.id,
                      lat: String(tnCity.latitude),
                      lng: String(tnCity.longitude),
                    }
                  : {};
                if (tnCity) {
                  setStateCode(nextState);
                  setCityId(tnCity.id);
                  setLocationSource(`${tnCity.name}, Tamil Nadu · City centre`);
                }
                const nextQuery = {
                  ...draft,
                  ...nextCity,
                  tradeId: nextTradeId,
                  page: 0,
                };
                setDraft(nextQuery);
                if (nextQuery.lat && nextQuery.lng) {
                  setApplied(nextQuery);
                } else {
                  setFiltersOpen(true);
                }
              }}
            />
          )}

          {/* Structured Filter & Location Toolbar */}
          <View
            style={[
              styles.toolbarCard,
              isDesktopWeb && styles.toolbarCardDesktop,
            ]}
          >
            {/* Location Picker + Current Location Button */}
            <View
              style={[
                styles.locationRow,
                isCompact && styles.locationRowCompact,
              ]}
            >
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={
                  locationOpen ? 'Hide city selection' : 'Choose a city instead'
                }
                onPress={() => {
                  lookupVersion.current++;
                  setLocating(false);
                  setLocationOpen(!locationOpen);
                }}
                style={({ pressed }) => [
                  styles.locationPicker,
                  locationOpen && styles.locationPickerActive,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="location-outline"
                  size={20}
                  color={palette.ink}
                />
                <Text numberOfLines={1} style={styles.locationPickerText}>
                  {locationSource || 'Choose a city'}
                </Text>
                <Ionicons
                  name={locationOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color="#6B7280"
                />
              </AnimatedPressable>

              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Use my current location"
                disabled={locating}
                onPress={() => void locate()}
                style={({ pressed }) => [
                  styles.locateBtn,
                  isCompact && styles.locateBtnCompact,
                  locating && styles.disabledOpacity,
                  pressed && !locating && styles.pressed,
                ]}
              >
                {locating ? (
                  <ActivityIndicator size="small" color={palette.ink} />
                ) : (
                  <Ionicons
                    name="locate-outline"
                    size={17}
                    color={palette.ink}
                  />
                )}
                <Text style={styles.locateBtnText}>
                  {locating ? 'Locating…' : 'Use current location'}
                </Text>
              </AnimatedPressable>
            </View>

            {/* Primary Browse Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabTrack}
            >
              {(['All', 'Nearby', 'Verified', 'Top Rated'] as const).map(
                (tab) => {
                  const isSelected = activeTab === tab;
                  return (
                    <AnimatedPressable
                      key={tab}
                      accessibilityRole="button"
                      accessibilityLabel={`Filter ${tab}`}
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        setActiveTab(tab);
                        setApplied((old) => ({ ...old, page: 0 }));
                        if (tab === 'Nearby' && !applied.lat) {
                          void locate();
                        }
                      }}
                      style={({ pressed }) => [
                        styles.segmentTab,
                        isSelected && styles.segmentTabActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentTabText,
                          isSelected && styles.segmentTabTextActive,
                        ]}
                      >
                        {tab}
                      </Text>
                    </AnimatedPressable>
                  );
                },
              )}
            </ScrollView>

            {/* Availability Chips + Filters Button */}
            <View style={styles.filterRow}>
              <View style={styles.availabilityWrap}>
                {['ALL', 'AVAILABLE', 'BUSY', 'UNAVAILABLE'].map(
                  (availability) => {
                    const selected = applied.availability === availability;
                    return (
                      <AnimatedPressable
                        key={availability}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => {
                          setDraft((old) => ({ ...old, availability }));
                          setApplied((old) => ({
                            ...old,
                            availability,
                            page: 0,
                          }));
                        }}
                        style={({ pressed }) => [
                          styles.availChip,
                          selected && styles.availChipActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.availChipText,
                            selected && styles.availChipTextActive,
                          ]}
                        >
                          {
                            {
                              ALL: 'All workers',
                              AVAILABLE: 'Available',
                              BUSY: 'Busy',
                              UNAVAILABLE: 'Unavailable',
                            }[availability]
                          }
                        </Text>
                      </AnimatedPressable>
                    );
                  },
                )}
              </View>

              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Smart filters"
                accessibilityState={{ expanded: filtersOpen }}
                onPress={() => setFiltersOpen(!filtersOpen)}
                style={({ pressed }) => [
                  styles.filtersBtn,
                  isDesktopWeb && styles.filtersBtnDesktop,
                  filtersOpen && styles.filtersBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="options-outline"
                  size={17}
                  color={palette.ink}
                />
                <Text style={styles.filtersBtnText}>Filters</Text>
              </AnimatedPressable>
            </View>

            {!draft.cityId && draft.lat && draft.lng ? (
              <View style={styles.gpsHintRow}>
                <Ionicons
                  name="information-circle-outline"
                  size={15}
                  color="#6B7280"
                />
                <Text style={styles.gpsHintText}>
                  GPS matches distance-based service areas only. Choose a city
                  to include state, district and nationwide coverage.
                </Text>
              </View>
            ) : null}
          </View>

          {!!locationError && (
            <View accessibilityRole="alert" style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={17} color="#B91C1C" />
              <Text style={styles.errorBannerText}>{locationError}</Text>
            </View>
          )}
          {locationOpen && (
            <GlassCard style={styles.expandCard}>
              <Select
                label="State / Union territory"
                searchable
                disabled={locating}
                placeholder="Choose a state"
                value={stateCode}
                options={indiaStates.map((state) => ({
                  value: state.code,
                  label: state.name,
                }))}
                onChange={(code) => {
                  setStateCode(code);
                  setCityId('');
                  setDraft((previous) => ({
                    ...previous,
                    lat: '',
                    lng: '',
                    cityId: '',
                    page: 0,
                  }));
                  setApplied((previous) => ({
                    ...previous,
                    lat: '',
                    lng: '',
                    cityId: '',
                    page: 0,
                  }));
                  setLocationSource('');
                  setValidation('');
                }}
              />
              <Select
                key={stateCode}
                label="City"
                searchable
                maxVisibleOptions={50}
                disabled={locating || !stateCode}
                placeholder={
                  stateCode ? 'Choose a city' : 'Choose a state first'
                }
                value={cityId}
                options={cities.map((city) => ({
                  value: city.id,
                  label: city.name,
                }))}
                onChange={(id) => {
                  const city = cities.find((item) => item.id === id);
                  if (!city) return;
                  setCityId(id);
                  setDraft((previous) => ({
                    ...previous,
                    cityId: city.id,
                    lat: String(city.latitude),
                    lng: String(city.longitude),
                  }));
                  setLocationSource(
                    `${city.name}, ${indiaStates.find((state) => state.code === stateCode)?.name} · City centre`,
                  );
                  setLocationError('');
                  setValidation('');
                }}
              />
              <Text style={styles.helperText}>
                Search starts from the city centre. For a more precise location,
                use your phone’s location. If your town isn’t listed, choose a
                nearby city. Results use workers’ declared service coverage.
              </Text>
              <Text style={styles.attributionText}>
                City data: GeoNames (CC BY 4.0)
              </Text>
            </GlassCard>
          )}
          {(filtersOpen || locationOpen) && (
            <GlassCard style={styles.expandCard}>
              <View style={styles.smartFilterHeader}>
                <Text
                  accessibilityRole="header"
                  style={styles.smartFilterTitle}
                >
                  Smart filters
                </Text>
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Reset worker filters"
                  onPress={() =>
                    setDraft((old) => ({
                      ...old,
                      tradeId: '',
                      radius: '15',
                      availability: 'ALL',
                    }))
                  }
                  style={styles.resetBtn}
                >
                  <Text style={styles.resetBtnText}>Reset</Text>
                </AnimatedPressable>
              </View>

              <View
                style={[
                  styles.smartSelectGrid,
                  isCompact && styles.smartSelectGridCompact,
                ]}
              >
                <View style={isCompact ? undefined : styles.flex1}>
                  <Select
                    label="Trade"
                    value={draft.tradeId}
                    onChange={(tradeId) => setDraft({ ...draft, tradeId })}
                    searchable
                    disabled={catalogue.isPending}
                    options={[
                      { value: '', label: 'All trades' },
                      ...(catalogue.data ?? []).map((t) => ({
                        value: t.id,
                        label: t.name,
                      })),
                    ]}
                  />
                </View>
                <View style={isCompact ? undefined : styles.flex1}>
                  <Select
                    label="Radius"
                    value={draft.radius}
                    onChange={(radius) => setDraft({ ...draft, radius })}
                    options={['5', '15', '30', '50'].map((value) => ({
                      value,
                      label: value + ' km',
                    }))}
                  />
                </View>
              </View>
              {catalogue.isError && (
                <View style={{ gap: 8 }}>
                  <Text accessibilityRole="alert" className="text-ink">
                    Could not load trades.
                  </Text>
                  <Action
                    label="Retry trades"
                    variant="secondary"
                    onPress={() => void catalogue.refetch()}
                  />
                </View>
              )}
              {!!validation && (
                <Text accessibilityRole="alert" style={styles.errorBannerText}>
                  {validation}
                </Text>
              )}
              <Action
                label="Search Workers"
                loading={workers.isFetching}
                disabled={locating}
                onPress={search}
              />
              <Text style={styles.helperText}>
                Nearby uses the worker’s registered base, not live tracking.
                Radius applies to Nearby searches. Availability is
                worker-reported; booking dates are checked when hiring. Rates
                are agreed through quotations. Reviews and verified-identity
                filters are not available yet.
              </Text>
            </GlassCard>
          )}
          {unsupportedFilter ? (
            <EmptyState
              title={
                activeTab === 'Top Rated'
                  ? 'Ratings are not available yet'
                  : 'Identity verification is not available yet'
              }
              description={
                activeTab === 'Top Rated'
                  ? 'Worker reviews are not collected yet. Choose All or Nearby to compare real profiles and quotations.'
                  : 'Test review statuses are not identity checks. Choose All or Nearby to browse workers.'
              }
            />
          ) : !applied.lat || !applied.lng ? (
            <EmptyState
              title={
                locating
                  ? 'Finding workers near you'
                  : 'Choose your search location'
              }
              description={
                locating
                  ? 'Waiting for your phone’s location.'
                  : 'Use your current location or choose a city and tap Search Workers.'
              }
            />
          ) : workers.isError ? (
            <View className="gap-3">
              <EmptyState
                title="Unable to load workers"
                description={formatNetworkError(
                  workers.error,
                  'Could not load workers. Please try again.',
                )}
              />
              <Action
                label="Retry search"
                variant="secondary"
                onPress={() => {
                  void workers.refetch();
                }}
              />
            </View>
          ) : workers.isPending || workers.isFetching ? (
            <Loading />
          ) : workers.data!.items.length === 0 ? (
            <EmptyState
              title="No workers found"
              description="Try another trade or job location. Workers must declare coverage for this area."
            />
          ) : (
            <View style={styles.resultsSection}>
              <View style={styles.resultsHeader}>
                <Text style={styles.resultsTitle}>
                  {activeTab === 'Nearby'
                    ? 'Workers based nearby'
                    : activeTab === 'Top Rated'
                      ? 'Top rated workers'
                      : 'Workers serving this location'}
                </Text>
                <View style={styles.countBadge}>
                  <Text
                    accessibilityLiveRegion="polite"
                    style={styles.countBadgeText}
                  >
                    {workers.data.total} workers found - Page {applied.page + 1}
                  </Text>
                </View>
              </View>

              {isTwoColumn ? (
                <View style={styles.cardsStack}>
                  {workerRows.map((row, rowIndex) => (
                    <View key={rowIndex} style={styles.cardsRow}>
                      {row.map((worker) => (
                        <View key={worker.id} style={styles.cardCell}>
                          <WorkerCard worker={worker} />
                        </View>
                      ))}
                      {row.length === 1 && <View style={styles.cardCell} />}
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.cardsStack}>
                  {displayedWorkers.map((worker) => (
                    <WorkerCard key={worker.id} worker={worker} />
                  ))}
                </View>
              )}

              {(applied.page + 1) * workers.data.size < workers.data.total && (
                <View style={styles.paginationWrap}>
                  <Action
                    label="Next workers"
                    onPress={() =>
                      setApplied((old) => ({ ...old, page: old.page + 1 }))
                    }
                  />
                </View>
              )}
            </View>
          )}
          {applied.page > 0 && !workers.isFetching && (
            <View style={styles.paginationWrap}>
              <Action
                label="Previous workers"
                variant="secondary"
                onPress={() =>
                  setApplied((old) => ({ ...old, page: old.page - 1 }))
                }
              />
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
  },
  safeAreaWeb: {
    backgroundColor: '#F8FAFC',
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  scrollContentDesktop: {
    paddingHorizontal: 28,
    paddingVertical: 24,
    paddingBottom: 40,
  },
  innerContainer: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    gap: 14,
  },
  innerContainerDesktop: {
    maxWidth: 1160,
    gap: 18,
  },
  desktopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  desktopHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  desktopTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: -0.5,
  },
  desktopTitleMuted: {
    fontWeight: '700',
    color: '#4B5563',
  },
  desktopSubtitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  mobileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 2,
  },
  mobileHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileHeaderBtnActive: {
    backgroundColor: '#FFFBEB',
    borderColor: '#E5B400',
  },
  mobileHeaderCenter: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
    paddingHorizontal: 4,
  },
  mobileHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  mobileHeaderSubtitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
    marginTop: 1,
  },
  mobileHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolbarCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    gap: 12,
  },
  toolbarCardDesktop: {
    padding: 16,
    gap: 14,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  locationRowCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  locationPicker: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  locationPickerActive: {
    borderColor: palette.ink,
    backgroundColor: '#FFFFFF',
  },
  locationPickerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink,
  },
  locateBtn: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  locateBtnCompact: {
    alignSelf: 'flex-start',
  },
  locateBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
  },
  tabTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 4,
  },
  segmentTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 9,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  segmentTabActive: {
    backgroundColor: palette.ink,
  },
  segmentTabText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  segmentTabTextActive: {
    color: '#FFFFFF',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  availabilityWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 220,
  },
  availChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  availChipActive: {
    backgroundColor: palette.yellow,
    borderColor: '#E5B400',
  },
  availChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  availChipTextActive: {
    fontWeight: '800',
    color: palette.ink,
  },
  filtersBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  filtersBtnDesktop: {
    marginLeft: 'auto',
  },
  filtersBtnActive: {
    backgroundColor: '#FFFBEB',
    borderColor: '#E5B400',
  },
  filtersBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
  },
  gpsHintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingTop: 2,
  },
  gpsHintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#6B7280',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#991B1B',
  },
  expandCard: {
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderColor: '#E5E7EB',
  },
  smartFilterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  smartFilterTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: palette.ink,
  },
  resetBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F8FAFC',
  },
  resetBtnText: {
    color: palette.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  smartSelectGrid: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  smartSelectGridCompact: {
    flexDirection: 'column',
  },
  flex1: {
    flex: 1,
  },
  helperText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#4B5563',
  },
  attributionText: {
    fontSize: 11.5,
    color: '#6B7280',
  },
  resultsSection: {
    gap: 14,
  },
  resultsHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  resultsTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: palette.ink,
    letterSpacing: -0.3,
  },
  countBadge: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  countBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  cardsStack: {
    gap: 12,
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'stretch',
  },
  cardCell: {
    flex: 1,
    minWidth: 0,
  },
  paginationWrap: {
    marginTop: 4,
  },
  pressed: {
    opacity: 0.85,
  },
  disabledOpacity: {
    opacity: 0.65,
  },
});
