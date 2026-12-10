import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedPressable, Input, Select } from '../components/ui';
import {
  CanonicalPlacePicker,
  type CataloguePlace,
} from '../location/CanonicalPlacePicker';
import type { ProfileData, WorkerFieldErrors } from './profile';
import { ONBOARDING_COLORS, OnboardingBottomSheet } from './onboardingTheme';

export interface ResolvedCoordinates {
  latitude: number;
  longitude: number;
  source: 'GPS' | 'CATALOGUE';
}

const AVAILABILITY_OPTIONS = [
  {
    code: 'AVAILABLE',
    label: 'Available',
    description: 'Open for new job requests and quotations',
    color: ONBOARDING_COLORS.success,
  },
  {
    code: 'BUSY',
    label: 'Busy',
    description: 'Working on a project — fewer slots free',
    color: ONBOARDING_COLORS.yellowDark,
  },
  {
    code: 'UNAVAILABLE',
    label: 'Unavailable',
    description: 'Paused from appearing as open right now',
    color: ONBOARDING_COLORS.secondary,
  },
] as const;

export function WorkLocationSection({
  data,
  isWorker,
  stateOptions,
  stateLabel,
  locatingGps,
  gpsInfoNote,
  gpsError,
  gpsCoords,
  fieldsExpanded,
  locationComplete,
  disabled = false,
  errors,
  onDetectGps,
  onSelectPlace,
  onExpandFields,
  onCollapseFields,
  onFieldChange,
}: {
  data: ProfileData;
  isWorker: boolean;
  stateOptions: { value: string; label: string }[];
  stateLabel: string;
  locatingGps: boolean;
  gpsInfoNote: string | null;
  gpsError: string | null;
  gpsCoords: ResolvedCoordinates | null;
  fieldsExpanded: boolean;
  locationComplete: boolean;
  disabled?: boolean;
  errors?: WorkerFieldErrors;
  onDetectGps: () => void;
  onSelectPlace: (place: CataloguePlace) => void;
  onExpandFields: () => void;
  onCollapseFields: () => void;
  onFieldChange: <K extends keyof ProfileData>(
    key: K,
    value: ProfileData[K],
  ) => void;
}) {
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);

  const showLocationField = (value: string, hasError = false) =>
    fieldsExpanded || !value.trim() || hasError;

  const summaryParts = [data.city, data.district, stateLabel]
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <View style={styles.section}>
      {/* Two explicit discovery actions: GPS + Area/City Search Sheet */}
      <View style={styles.discoveryRow}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Auto-detect location with GPS"
          disabled={disabled || locatingGps}
          onPress={onDetectGps}
          style={[styles.gpsBtn, (disabled || locatingGps) && { opacity: 0.7 }]}
        >
          <Ionicons
            name="locate-outline"
            size={18}
            color={ONBOARDING_COLORS.ink}
          />
          <Text style={styles.gpsBtnText}>
            {locatingGps ? 'Detecting GPS…' : 'Use current location'}
          </Text>
        </AnimatedPressable>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Search area or city"
          disabled={disabled}
          onPress={() => setSearchSheetOpen(true)}
          style={[styles.searchAreaBtn, disabled && { opacity: 0.6 }]}
        >
          <Ionicons
            name="search-outline"
            size={18}
            color={ONBOARDING_COLORS.ink}
          />
          <Text style={styles.searchAreaText}>Search area or city</Text>
        </AnimatedPressable>
      </View>

      {isWorker && (
        <Text style={styles.guidanceText}>
          Set the city and area where you actually work — this powers local
          distance matching and may differ from your current GPS spot.
        </Text>
      )}

      {!!gpsInfoNote && (
        <View style={styles.infoBanner}>
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={ONBOARDING_COLORS.ink}
          />
          <Text style={styles.infoBannerText}>{gpsInfoNote}</Text>
        </View>
      )}

      {!!gpsError && (
        <View accessibilityRole="alert" style={styles.gpsErrorBanner}>
          <Ionicons
            name="warning-outline"
            size={16}
            color={ONBOARDING_COLORS.error}
          />
          <Text style={styles.gpsErrorText}>{gpsError}</Text>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Retry GPS location"
            onPress={onDetectGps}
            style={styles.retryChip}
          >
            <Text style={styles.retryChipText}>Retry</Text>
          </AnimatedPressable>
        </View>
      )}

      {/* Selected / Detected Location Summary */}
      {locationComplete && !fieldsExpanded && (
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <View style={styles.summaryBadgeRow}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={ONBOARDING_COLORS.success}
              />
              <Text style={styles.summaryBadgeText}>Location detected</Text>
            </View>
            {gpsCoords && (
              <Text style={styles.coordBadge}>
                {gpsCoords.latitude.toFixed(3)},{' '}
                {gpsCoords.longitude.toFixed(3)}
              </Text>
            )}
          </View>
          <Text style={styles.summaryAddress}>
            {data.city}, {data.district}, {stateLabel} {data.postalCode}
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Edit location details"
            onPress={onExpandFields}
            style={styles.editLocBtn}
          >
            <Ionicons
              name="create-outline"
              size={16}
              color={ONBOARDING_COLORS.ink}
            />
            <Text style={styles.editLocText}>Edit location details</Text>
          </AnimatedPressable>
        </View>
      )}

      {!locationComplete &&
        !fieldsExpanded &&
        Boolean(
          data.state || data.district || data.city || data.postalCode,
        ) && (
          <View style={styles.partialSummaryBox}>
            <Text style={styles.partialSummaryTitle}>
              {summaryParts.length > 0
                ? summaryParts.join(', ')
                : 'Partial address'}
            </Text>
            {gpsCoords && (
              <Text style={styles.coordBadge}>
                Coordinates: {gpsCoords.latitude.toFixed(4)},{' '}
                {gpsCoords.longitude.toFixed(4)}
              </Text>
            )}
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Review detected location details"
              onPress={onExpandFields}
              style={styles.editLocBtn}
            >
              <Text style={styles.editLocText}>Review detected details</Text>
            </AnimatedPressable>
          </View>
        )}

      {showLocationField(data.state, !!errors?.state) && (
        <View style={styles.fieldGap}>
          <Select
            label="State"
            value={data.state}
            options={stateOptions}
            searchable
            disabled={disabled}
            placeholder="Search and choose your state"
            onChange={(value) => onFieldChange('state', value)}
          />
          {!!errors?.state && (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {errors.state}
            </Text>
          )}
        </View>
      )}

      {showLocationField(data.district, !!errors?.district) && (
        <Input
          label="District"
          value={data.district}
          onChangeText={(v) => onFieldChange('district', v)}
          placeholder="e.g. Coimbatore"
          maxLength={100}
          editable={!disabled}
          error={errors?.district}
        />
      )}

      {showLocationField(data.city, !!errors?.city) && (
        <Input
          label="City"
          value={data.city}
          onChangeText={(v) => onFieldChange('city', v)}
          placeholder="e.g. Pollachi"
          maxLength={100}
          editable={!disabled}
          error={errors?.city}
        />
      )}

      {showLocationField(data.postalCode, !!errors?.postalCode) && (
        <Input
          label="Postal code"
          value={data.postalCode}
          onChangeText={(v) =>
            onFieldChange('postalCode', v.replace(/[^0-9]/g, ''))
          }
          placeholder="6-digit PIN code (e.g. 642001)"
          keyboardType="number-pad"
          maxLength={6}
          editable={!disabled}
          error={errors?.postalCode}
        />
      )}

      {fieldsExpanded && locationComplete && (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Use detected location"
          onPress={onCollapseFields}
          style={styles.doneEditingBtn}
        >
          <Ionicons
            name="checkmark-done-outline"
            size={16}
            color={ONBOARDING_COLORS.ink}
          />
          <Text style={styles.doneEditingText}>Done editing location</Text>
        </AnimatedPressable>
      )}

      {/* Availability Selection for Workers */}
      {isWorker && (
        <View style={styles.availabilitySection}>
          <Text style={styles.sectionLabel}>Availability</Text>
          {AVAILABILITY_OPTIONS.map((item) => {
            const selected = data.availability === item.code;
            return (
              <AnimatedPressable
                key={item.code}
                accessibilityRole="radio"
                accessibilityLabel={item.label}
                accessibilityState={{ checked: selected }}
                disabled={disabled}
                onPress={() => onFieldChange('availability', item.code)}
                style={[
                  styles.availCard,
                  selected && styles.availCardSelected,
                  disabled && { opacity: 0.6 },
                ]}
              >
                <View
                  style={[styles.statusDot, { backgroundColor: item.color }]}
                />
                <View style={styles.availCopy}>
                  <Text style={styles.availLabel}>{item.label}</Text>
                  <Text style={styles.availDesc}>{item.description}</Text>
                </View>
                <Ionicons
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={
                    selected
                      ? ONBOARDING_COLORS.ink
                      : ONBOARDING_COLORS.secondary
                  }
                />
              </AnimatedPressable>
            );
          })}
          {!!errors?.availability && (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {errors.availability}
            </Text>
          )}
        </View>
      )}

      {/* Search Address / Area Bottom Sheet */}
      <OnboardingBottomSheet
        visible={searchSheetOpen}
        onClose={() => setSearchSheetOpen(false)}
        title="Search work area or city"
        subtitle="Select your city or town from India location catalogue."
        closeLabel="Close location search"
      >
        <CanonicalPlacePicker
          value=""
          onChange={(city) => {
            if (!city) return;
            onSelectPlace(city);
            setSearchSheetOpen(false);
          }}
        />
      </OnboardingBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 14,
  },
  discoveryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gpsBtn: {
    flex: 1,
    minWidth: 150,
    minHeight: 48,
    backgroundColor: ONBOARDING_COLORS.yellow,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  gpsBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: ONBOARDING_COLORS.ink,
  },
  searchAreaBtn: {
    flex: 1,
    minWidth: 150,
    minHeight: 48,
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  searchAreaText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  guidanceText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: ONBOARDING_COLORS.secondary,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.yellow,
    borderRadius: 12,
    padding: 10,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: ONBOARDING_COLORS.ink,
  },
  gpsErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ONBOARDING_COLORS.errorSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
    borderRadius: 12,
    padding: 10,
  },
  gpsErrorText: {
    flex: 1,
    fontSize: 12.5,
    color: ONBOARDING_COLORS.error,
    fontWeight: '600',
  },
  retryChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  retryChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: ONBOARDING_COLORS.error,
  },
  summaryCard: {
    backgroundColor: ONBOARDING_COLORS.successSoft,
    borderColor: ONBOARDING_COLORS.successBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  summaryBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: ONBOARDING_COLORS.success,
  },
  coordBadge: {
    fontSize: 11.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.secondary,
  },
  summaryAddress: {
    fontSize: 14.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.ink,
  },
  editLocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    alignSelf: 'flex-start',
  },
  editLocText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  partialSummaryBox: {
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    borderColor: ONBOARDING_COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  partialSummaryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  fieldGap: {
    gap: 6,
  },
  doneEditingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
  },
  doneEditingText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  availabilitySection: {
    gap: 8,
    marginTop: 4,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  availCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    minHeight: 56,
  },
  availCardSelected: {
    borderColor: ONBOARDING_COLORS.yellow,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  availCopy: {
    flex: 1,
    gap: 2,
  },
  availLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  availDesc: {
    fontSize: 12,
    color: ONBOARDING_COLORS.secondary,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.error,
  },
});
