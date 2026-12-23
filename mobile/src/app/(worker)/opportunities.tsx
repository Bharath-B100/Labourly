import { GlassBackdrop } from '../../components/theme';
import { Action, Select, AnimatedPressable } from '../../components/ui';
import { FriendlyErrorBanner } from '../../components/FriendlyErrorBanner';
import { useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getOpportunities, RequirementView } from '../../api/marketplace';
import { RequirementCard } from '../../components/RequirementCard';
import { getMyQuotes, type QuoteView } from '../../api/quotations';
import { useFocusEffect, useRouter } from 'expo-router';

import { currentSearchLocation } from '../../location/currentSearchLocation';
import { indiaStates, citiesForState } from '../../location/indiaCities';
import { useSession } from '../../auth/session';
import { getOnboardingPermissionsSnapshot } from '../../auth/permissions';
import { NotificationBell } from '../../components/NotificationBell';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import {
  useAppLanguage,
  SUPPORTED_LANGUAGES,
} from '../../hooks/useAppLanguage';
import { useWebShellActive } from '../../web/WebShellContext';

export default function OpportunitiesScreen() {
  const userId = useSession((state) => state.session?.userId);
  return <FindJobs key={userId || 'signed-out'} />;
}
function FindJobs() {
  const session = useSession((state) => state.session);
  const isBrowseOnlyWorker =
    session?.onboardingState === 'IN_PROGRESS' &&
    session?.onboardingStep === 'BROWSE_READY';
  const cachedPerms = getOnboardingPermissionsSnapshot(session?.userId);
  const { language, setLanguage, t } = useAppLanguage();
  const webShellActive = useWebShellActive();
  const [area, setArea] = useState<
    | {
        lat: number;
        lng: number;
        radiusKm: number;
        label: string;
      }
    | undefined
  >(() => {
    const loc = cachedPerms.location;
    if (loc?.latitude != null && loc?.longitude != null) {
      return {
        lat: loc.latitude,
        lng: loc.longitude,
        radiusKm: 30,
        label: loc.label || 'Allowed location',
      };
    }
    return undefined;
  });
  const [editing, setEditing] = useState(false);
  const [stateCode, setStateCode] = useState('');
  const [cityId, setCityId] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const locationVersion = useRef(0);
  const requestVersion = useRef(0);
  const [pageNumber, setPageNumber] = useState(0);
  const chooseArea = (next: typeof area) => {
    ++locationVersion.current;
    setLocating(false);
    setLocationError('');
    setPageNumber(0);
    setArea(next);
    setEditing(false);
  };
  const locate = async () => {
    const version = ++locationVersion.current;
    setLocating(true);
    setLocationError('');
    try {
      const point = await currentSearchLocation();
      if (version !== locationVersion.current) return;
      chooseArea({
        lat: point.latitude,
        lng: point.longitude,
        radiusKm: 30,
        label: `Phone location (${point.latitude.toFixed(3)}, ${point.longitude.toFixed(3)})`,
      });
    } catch (e) {
      if (version === locationVersion.current)
        setLocationError(
          e instanceof Error ? e.message : 'Choose a city instead.',
        );
    } finally {
      if (version === locationVersion.current) setLocating(false);
    }
  };
  const [opportunities, setOpportunities] = useState<RequirementView[]>([]);
  const [quotes, setQuotes] = useState<QuoteView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  const fetchOpps = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    setOpportunities([]);
    try {
      const [page, ownQuotes] = await Promise.all([
        getOpportunities(pageNumber, 20, area),
        getMyQuotes(),
      ]);
      if (version === requestVersion.current) {
        setOpportunities(page.items);
        setQuotes(ownQuotes);
      }
    } catch (e: any) {
      if (version === requestVersion.current)
        setError(e.message || 'Failed to load opportunities');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [area, pageNumber]);
  useFocusEffect(
    useCallback(() => {
      setLocating(false);
      void fetchOpps();
      return () => {
        ++requestVersion.current;
        ++locationVersion.current;
      };
    }, [fetchOpps]),
  );

  return (
    <SafeAreaView
      className={webShellActive ? 'flex-1' : 'flex-1 bg-canvas'}
      style={{
        flex: 1,
        width: '100%',
        backgroundColor: webShellActive ? '#F8FAFC' : undefined,
      }}
    >
      {!webShellActive && <GlassBackdrop />}
      {!webShellActive && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 10,
            backgroundColor: '#FFFFFF',
            borderBottomWidth: 1,
            borderBottomColor: '#E5E7EB',
          }}
        >
          <View>
            <Text style={{ fontSize: 22, fontWeight: '800', color: '#202326' }}>
              {t('findJobs', 'Find Jobs')}
            </Text>
            {language !== 'en' && (
              <Text
                style={{ fontSize: 12, fontWeight: '600', color: '#4B5563' }}
              >
                Find Jobs
              </Text>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <NotificationBell />
            <ChatHeaderButton role="WORKER" />
          </View>
        </View>
      )}

      {/* One-Tap Regional Language Switcher Strip (First-Screen Accessibility) */}
      {!webShellActive && (
        <View
          style={{
            backgroundColor: '#FFFBEB',
            borderBottomWidth: 1,
            borderBottomColor: '#FDE68A',
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <AnimatedPressable
                  key={lang.code}
                  accessibilityRole="button"
                  accessibilityLabel={`Switch language to ${lang.name}`}
                  onPress={() => setLanguage(lang.code)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 20,
                    backgroundColor: active ? '#202326' : '#FFFFFF',
                    borderWidth: 1.5,
                    borderColor: active ? '#202326' : '#D1D5DB',
                    minHeight: 38,
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? '#FFCC25' : '#202326',
                      fontWeight: '800',
                      fontSize: 13,
                    }}
                  >
                    {lang.nativeName}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{
          padding: webShellActive ? 24 : 16,
          paddingBottom: 36,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={{
            width: '100%',
            maxWidth: webShellActive ? 1160 : 960,
            alignSelf: 'center',
          }}
        >
          {isBrowseOnlyWorker && (
            <View
              style={{
                backgroundColor: '#FFFBEB',
                borderColor: '#FFC928',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 14,
                gap: 10,
                marginBottom: 14,
              }}
            >
              <Text
                style={{ fontSize: 15, fontWeight: '800', color: '#202326' }}
              >
                Complete your Worker Profile to quote & get hired
              </Text>
              <Text style={{ fontSize: 13, color: '#4B5563', lineHeight: 18 }}>
                You can browse open jobs around your location right now. Add
                your trade, skills & experience when ready to send a quotation.
              </Text>
              <Action
                label="Complete Worker Profile"
                onPress={() => router.push('/complete-profile')}
              />
            </View>
          )}

          <View
            style={{
              padding: 16,
              gap: 12,
              backgroundColor: '#FFFFFF',
              borderColor: '#D1D5DB',
              borderWidth: 1.5,
              borderRadius: 16,
              marginBottom: 16,
            }}
          >
            <Text style={{ color: '#202326', fontWeight: '800', fontSize: 16 }}>
              📍{' '}
              {language === 'ta'
                ? 'வேலை தேடும் பகுதி (Searching jobs in)'
                : 'Searching jobs in'}
            </Text>
            <Text style={{ color: '#202326', fontWeight: '700', fontSize: 15 }}>
              {area
                ? `${area.label} · within 30 km`
                : 'All your saved service areas'}
            </Text>
            <Text style={{ color: '#374151', fontSize: 14, lineHeight: 20 }}>
              Only jobs matching your trade, service coverage and schedule are
              shown. Changing this search does not change your profile.
            </Text>
            <Action
              label={editing ? 'Close location options' : 'Change location'}
              variant="secondary"
              onPress={() => setEditing(!editing)}
            />
            {editing && (
              <>
                <Action
                  label={
                    locating
                      ? 'Getting phone location…'
                      : 'Use my current location'
                  }
                  onPress={locate}
                  disabled={locating}
                />
                <Text>
                  Phone location is a one-time GPS reading, not continuous
                  tracking.
                </Text>
                {locationError ? (
                  <Text accessibilityRole="alert">{locationError}</Text>
                ) : null}
                <Select
                  label="State"
                  value={stateCode}
                  options={indiaStates.map((s) => ({
                    value: s.code,
                    label: s.name,
                  }))}
                  onChange={(value) => {
                    ++locationVersion.current;
                    setLocating(false);
                    setStateCode(value);
                    setCityId('');
                  }}
                  searchable
                />
                <Select
                  label="City"
                  value={cityId}
                  options={citiesForState(stateCode).map((c) => ({
                    value: c.id,
                    label: c.name,
                  }))}
                  onChange={setCityId}
                  searchable
                  disabled={!stateCode}
                />
                <Action
                  label="Search selected city"
                  disabled={!cityId}
                  onPress={() => {
                    const city = citiesForState(stateCode).find(
                      (c) => c.id === cityId,
                    );
                    if (city)
                      chooseArea({
                        lat: city.latitude,
                        lng: city.longitude,
                        radiusKm: 30,
                        label: `${city.name}, ${indiaStates.find((s) => s.code === stateCode)?.name} city centre`,
                      });
                  }}
                />
                <Action
                  label="Use all my service areas"
                  variant="secondary"
                  onPress={() => chooseArea(undefined)}
                />
              </>
            )}
          </View>
          {error ? (
            <FriendlyErrorBanner error={error} onRetry={fetchOpps} />
          ) : loading ? (
            <ActivityIndicator className="mt-8" size="large" color="#202326" />
          ) : opportunities.length === 0 ? (
            <View className="items-center mt-8 p-6 bg-surface rounded-xl border border-outline">
              <Text className="text-ink text-lg font-semibold mb-2">
                No jobs found
              </Text>
              <Text className="text-muted text-center">
                No eligible jobs were found in this search area. Try another
                city or all your saved service areas.
              </Text>
              {Boolean(area) && (
                <View style={{ marginTop: 14, width: '100%' }}>
                  <Action
                    label="Show all open jobs"
                    variant="secondary"
                    onPress={() => chooseArea(undefined)}
                  />
                </View>
              )}
            </View>
          ) : (
            opportunities.map((opp) => (
              <RequirementCard
                key={opp.id}
                requirement={opp}
                statusLabel={
                  quotes.some(
                    (quote) =>
                      quote.requirementId === opp.id &&
                      quote.status === 'SUBMITTED',
                  )
                    ? 'Quote sent — awaiting customer'
                    : undefined
                }
                onPress={() => router.push(`/(worker)/opportunity/${opp.id}`)}
              />
            ))
          )}
          {!loading && !error && (
            <View style={{ gap: 12, marginVertical: 16 }}>
              {pageNumber > 0 && (
                <Action
                  label="Previous jobs"
                  variant="secondary"
                  onPress={() => setPageNumber((p) => p - 1)}
                />
              )}
              {opportunities.length === 20 && (
                <Action
                  label="More jobs"
                  variant="secondary"
                  onPress={() => setPageNumber((p) => p + 1)}
                />
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
