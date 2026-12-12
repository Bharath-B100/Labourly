import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Action, AnimatedPressable, Screen, Select } from '../components/ui';
import { palette } from '../components/theme';
import {
  openDeviceAppSettings,
  requestLocationPermissionAndResolve,
  requestNotificationPermission,
  saveOnboardingPermissions,
  type SavedUserLocation,
} from '../auth/permissions';
import { citiesForState, indiaStates } from '../location/indiaCities';

interface PermissionsSetupStepProps {
  userId: string;
  onComplete: (location?: SavedUserLocation) => void;
}

export function PermissionsSetupStep({
  userId,
  onComplete,
}: PermissionsSetupStepProps) {
  const [locationStatus, setLocationStatus] = useState<
    'pending' | 'granted' | 'denied'
  >('pending');
  const [notificationStatus, setNotificationStatus] = useState<
    'pending' | 'granted' | 'denied'
  >('pending');
  const [locationBlocked, setLocationBlocked] = useState(false);
  const [notificationBlocked, setNotificationBlocked] = useState(false);
  const [resolvedLocation, setResolvedLocation] = useState<
    SavedUserLocation | undefined
  >();
  const [manualOpen, setManualOpen] = useState(false);
  const [stateCode, setStateCode] = useState('');
  const [cityId, setCityId] = useState('');
  const [requesting, setRequesting] = useState<
    null | 'location' | 'notifications' | 'both'
  >(null);
  const [statusMessage, setStatusMessage] = useState('');

  // Auto-surface an informative allow alert once when landing on this step
  const promptedOnceRef = useRef(false);

  const handleAllowLocation = async () => {
    setRequesting('location');
    setStatusMessage('');
    try {
      const res = await requestLocationPermissionAndResolve();
      if (res.granted && res.location) {
        setLocationStatus('granted');
        setLocationBlocked(false);
        setResolvedLocation(res.location);
        setManualOpen(false);
        await saveOnboardingPermissions(userId, {
          locationStatus: 'granted',
          location: res.location,
        });
      } else {
        setLocationStatus('denied');
        setLocationBlocked(res.blocked);
        setManualOpen(true);
        if (res.message) setStatusMessage(res.message);
        await saveOnboardingPermissions(userId, { locationStatus: 'denied' });
      }
      return res;
    } finally {
      setRequesting(null);
    }
  };

  const handleAllowNotifications = async () => {
    setRequesting('notifications');
    setStatusMessage('');
    try {
      const res = await requestNotificationPermission();
      if (res.granted) {
        setNotificationStatus('granted');
        setNotificationBlocked(false);
        await saveOnboardingPermissions(userId, {
          notificationStatus: 'granted',
        });
      } else {
        setNotificationStatus('denied');
        setNotificationBlocked(res.blocked);
        if (res.message) setStatusMessage(res.message);
        await saveOnboardingPermissions(userId, {
          notificationStatus: 'denied',
        });
      }
      return res;
    } finally {
      setRequesting(null);
    }
  };

  const handleAllowBoth = async () => {
    setRequesting('both');
    setStatusMessage('');
    try {
      const loc = await requestLocationPermissionAndResolve();
      let nextLoc = resolvedLocation;
      if (loc.granted && loc.location) {
        setLocationStatus('granted');
        setLocationBlocked(false);
        setResolvedLocation(loc.location);
        nextLoc = loc.location;
        setManualOpen(false);
      } else {
        setLocationStatus('denied');
        setLocationBlocked(loc.blocked);
        setManualOpen(true);
        if (loc.message) setStatusMessage(loc.message);
      }

      const notif = await requestNotificationPermission();
      if (notif.granted) {
        setNotificationStatus('granted');
        setNotificationBlocked(false);
      } else {
        setNotificationStatus('denied');
        setNotificationBlocked(notif.blocked);
        if (notif.message) {
          setStatusMessage((prev) =>
            prev ? `${prev}\n${notif.message}` : (notif.message ?? ''),
          );
        }
      }

      const saved = await saveOnboardingPermissions(userId, {
        locationStatus: loc.granted ? 'granted' : 'denied',
        notificationStatus: notif.granted ? 'granted' : 'denied',
        location: nextLoc,
        acknowledged: Boolean(loc.granted && notif.granted),
      });
      if (saved.acknowledged) {
        onComplete(nextLoc);
      }
    } finally {
      setRequesting(null);
    }
  };

  useEffect(() => {
    if (promptedOnceRef.current) return;
    promptedOnceRef.current = true;
    Alert.alert(
      'Allow Location & Notifications',
      'Labourly uses your location to show workers and jobs near you, and sends notifications for incoming calls, messages, and quotes.',
      [
        {
          text: 'Not now',
          style: 'cancel',
        },
        {
          text: 'Allow Access',
          onPress: () => {
            void handleAllowBoth();
          },
        },
      ],
    );
    // Intentionally triggers the initial permission dialog once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const handleContinue = async () => {
    await saveOnboardingPermissions(userId, {
      acknowledged: true,
      locationStatus:
        locationStatus === 'granted'
          ? 'granted'
          : locationStatus === 'denied'
            ? 'denied'
            : 'unknown',
      notificationStatus:
        notificationStatus === 'granted'
          ? 'granted'
          : notificationStatus === 'denied'
            ? 'denied'
            : 'unknown',
      location: effectiveLocation,
    });
    onComplete(effectiveLocation);
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>Permissions & Area Setup</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Allow Location & Notifications
        </Text>
        <Text style={styles.subtitle}>
          Enable location to match workers or jobs near your area, and allow
          notifications for calls, messages, and quotes.
        </Text>
      </View>

      {/* Card 1: Location Allow */}
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <View
            style={[
              styles.iconBox,
              locationStatus === 'granted' && styles.iconBoxSuccess,
            ]}
          >
            <Ionicons
              name={
                locationStatus === 'granted' ? 'location' : 'location-outline'
              }
              size={24}
              color={locationStatus === 'granted' ? '#168A55' : palette.ink}
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.cardTitle}>Location Access</Text>
            <Text style={styles.cardDesc}>
              {resolvedLocation?.label
                ? `Detected: ${resolvedLocation.label}`
                : 'Lists workers and open jobs near your current location.'}
            </Text>
          </View>
          {locationStatus === 'granted' && (
            <Ionicons name="checkmark-circle" size={22} color="#168A55" />
          )}
        </View>

        <View style={styles.cardFooter}>
          <Action
            label={
              requesting === 'location'
                ? 'Detecting...'
                : locationStatus === 'granted'
                  ? 'Refresh Location'
                  : 'Allow Location'
            }
            variant={locationStatus === 'granted' ? 'secondary' : 'primary'}
            disabled={requesting !== null}
            loading={requesting === 'location'}
            onPress={() => void handleAllowLocation()}
          />
          {locationBlocked && (
            <AnimatedPressable
              accessibilityRole="button"
              onPress={openDeviceAppSettings}
              style={styles.settingsLink}
            >
              <Text style={styles.settingsLinkText}>Open App Settings</Text>
            </AnimatedPressable>
          )}
        </View>
      </View>

      {/* Card 2: Notifications Allow */}
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <View
            style={[
              styles.iconBox,
              notificationStatus === 'granted' && styles.iconBoxSuccess,
            ]}
          >
            <Ionicons
              name={
                notificationStatus === 'granted'
                  ? 'notifications'
                  : 'notifications-outline'
              }
              size={24}
              color={notificationStatus === 'granted' ? '#168A55' : palette.ink}
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.cardTitle}>Notification Alerts</Text>
            <Text style={styles.cardDesc}>
              {notificationStatus === 'granted'
                ? 'Enabled for calls, messages, quotes, and bookings.'
                : 'Receive alerts for incoming calls, messages, and new jobs.'}
            </Text>
          </View>
          {notificationStatus === 'granted' && (
            <Ionicons name="checkmark-circle" size={22} color="#168A55" />
          )}
        </View>

        <View style={styles.cardFooter}>
          <Action
            label={
              requesting === 'notifications'
                ? 'Requesting...'
                : notificationStatus === 'granted'
                  ? 'Notifications Allowed'
                  : 'Allow Notifications'
            }
            variant={notificationStatus === 'granted' ? 'secondary' : 'primary'}
            disabled={requesting !== null || notificationStatus === 'granted'}
            loading={requesting === 'notifications'}
            onPress={() => void handleAllowNotifications()}
          />
          {notificationBlocked && (
            <AnimatedPressable
              accessibilityRole="button"
              onPress={openDeviceAppSettings}
              style={styles.settingsLink}
            >
              <Text style={styles.settingsLinkText}>Open App Settings</Text>
            </AnimatedPressable>
          )}
        </View>
      </View>

      {/* Fallback manual city selector if GPS unavailable or user wants another city */}
      <AnimatedPressable
        accessibilityRole="button"
        onPress={() => setManualOpen((v) => !v)}
        style={styles.manualToggle}
      >
        <Ionicons name="map-outline" size={16} color="#374151" />
        <Text style={styles.manualToggleText}>
          {manualOpen
            ? 'Hide manual city selector'
            : 'Or choose your city manually'}
        </Text>
      </AnimatedPressable>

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
            options={indiaStates.map((s) => ({ value: s.code, label: s.name }))}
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

      {!!statusMessage && (
        <View accessibilityRole="alert" style={styles.noteBanner}>
          <Ionicons name="information-circle" size={18} color="#92400E" />
          <Text style={styles.noteText}>{statusMessage}</Text>
        </View>
      )}

      <View style={{ gap: 10, paddingTop: 4 }}>
        {(locationStatus !== 'granted' || notificationStatus !== 'granted') && (
          <Action
            label={
              requesting === 'both'
                ? 'Allowing permissions...'
                : 'Allow Both & Continue'
            }
            disabled={requesting !== null}
            loading={requesting === 'both'}
            onPress={() => void handleAllowBoth()}
          />
        )}

        <Action
          label="Continue to Choose Role"
          variant={
            locationStatus === 'granted' && notificationStatus === 'granted'
              ? 'primary'
              : 'secondary'
          }
          disabled={requesting !== null}
          onPress={() => void handleContinue()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 8,
  },
  pill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFF9E6',
    borderColor: '#FFC928',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.ink,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    color: palette.ink,
  },
  subtitle: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E5E7EB',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 15,
    gap: 12,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFF9E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxSuccess: {
    backgroundColor: '#ECFDF5',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: palette.ink,
  },
  cardDesc: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  cardFooter: {
    gap: 8,
  },
  settingsLink: {
    alignSelf: 'center',
    paddingVertical: 4,
  },
  settingsLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B91C1C',
    textDecorationLine: 'underline',
  },
  manualToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  manualToggleText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#374151',
    textDecorationLine: 'underline',
  },
  manualBox: {
    backgroundColor: '#F7F7F7',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  noteBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  noteText: {
    flex: 1,
    color: '#92400E',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
});
