import { Ionicons } from '@expo/vector-icons';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Trade } from '../api/marketplace';
import { indiaStates, citiesForState } from '../location/indiaCities';
import { Action, AnimatedPressable, Select } from './ui';

export const HOME_COLORS = {
  yellow: '#FFC928',
  darkYellow: '#EAB51D',
  ink: '#202124',
  secondaryText: '#737373',
  background: '#FFFFFF',
  secondaryBackground: '#F7F7F7',
  border: '#E8E8E8',
  softYellow: '#FFFBEB',
} as const;

export const QUICK_CITY_HUBS = [
  { name: 'Bengaluru', cityId: '1277333', stateCode: '19' },
  { name: 'Coimbatore', cityId: '1273865', stateCode: '25' },
  { name: 'Chennai', cityId: '1264527', stateCode: '25' },
  { name: 'Krishnagiri', cityId: '1265863', stateCode: '25' },
] as const;

export type HomeAvailability = 'ALL' | 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE';
export type HomeRadius = '5' | '15' | '30' | '50';

export interface HomeWorkerFilters {
  tradeId: string;
  availability: HomeAvailability;
  radius: HomeRadius;
}

export const DEFAULT_HOME_FILTERS: HomeWorkerFilters = {
  tradeId: '',
  availability: 'ALL',
  radius: '15',
};

export function countActiveHomeFilters(filters: HomeWorkerFilters): number {
  let count = 0;
  if (filters.tradeId) count += 1;
  if (filters.availability !== 'ALL') count += 1;
  if (filters.radius !== '15') count += 1;
  return count;
}

/** Bottom-sheet container with backdrop tap dismissal and Android back support. */
function BottomSheetFrame({
  visible,
  onClose,
  title,
  closeLabel,
  headerRight,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdropContainer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${title.toLowerCase()}`}
          onPress={onClose}
          style={styles.backdropScrim}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetKeyboardWrapper}
        >
          <View style={styles.sheetSurface}>
            <View style={styles.dragHandleRow}>
              <View style={styles.dragHandle} />
            </View>
            <View style={styles.sheetHeader}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>
                {title}
              </Text>
              <View style={styles.sheetHeaderActions}>
                {headerRight}
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel={closeLabel}
                  onPress={onClose}
                  style={styles.closeButton}
                >
                  <Ionicons name="close" size={20} color={HOME_COLORS.ink} />
                </AnimatedPressable>
              </View>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetBody}
            >
              {children}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export function LocationSelectorSheet({
  visible,
  onClose,
  detectingGps,
  gpsError,
  onDetectGps,
  stateCode,
  cityId,
  cities,
  onSelectHub,
  onChangeState,
  onChangeCity,
  canFindWorkers,
  onFindWorkers,
}: {
  visible: boolean;
  onClose: () => void;
  detectingGps: boolean;
  gpsError: string;
  onDetectGps: () => void;
  stateCode: string;
  cityId: string;
  cities: ReturnType<typeof citiesForState>;
  onSelectHub: (hub: (typeof QUICK_CITY_HUBS)[number]) => void;
  onChangeState: (code: string) => void;
  onChangeCity: (id: string) => void;
  canFindWorkers: boolean;
  onFindWorkers: () => void;
}) {
  return (
    <BottomSheetFrame
      visible={visible}
      onClose={onClose}
      title="Select work location"
      closeLabel="Close location selector"
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Detect my GPS location"
        disabled={detectingGps}
        onPress={onDetectGps}
        style={({ pressed }) => [
          styles.gpsButton,
          pressed && { backgroundColor: HOME_COLORS.darkYellow },
          detectingGps && { opacity: 0.7 },
        ]}
      >
        <Ionicons name="locate" size={18} color={HOME_COLORS.ink} />
        <Text style={styles.gpsButtonText}>
          {detectingGps
            ? 'Detecting device GPS…'
            : 'Use current device location (GPS)'}
        </Text>
      </AnimatedPressable>

      {!!gpsError && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {gpsError}
        </Text>
      )}

      <View style={styles.fieldGroup}>
        <Text style={styles.sectionLabel}>Popular cities</Text>
        <View style={styles.chipWrap}>
          {QUICK_CITY_HUBS.map((hub) => {
            const active = cityId === hub.cityId;
            return (
              <AnimatedPressable
                key={hub.name}
                accessibilityRole="button"
                accessibilityLabel={`Search in ${hub.name}`}
                accessibilityState={{ selected: active }}
                onPress={() => onSelectHub(hub)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {hub.name}
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>
      </View>

      <Select
        label="State / Union territory"
        searchable
        value={stateCode}
        options={indiaStates.map((state) => ({
          label: state.name,
          value: state.code,
        }))}
        onChange={onChangeState}
      />

      <Select
        label="City"
        searchable
        value={cityId}
        disabled={!stateCode}
        options={cities.map((item) => ({
          label: item.name,
          value: item.id,
        }))}
        onChange={onChangeCity}
      />

      <Text style={styles.helperCaption}>
        Manual search uses the selected city centre. GPS search uses device
        coordinates. Results must match the worker’s declared service coverage.
      </Text>

      <Action
        label="Find workers here"
        disabled={!canFindWorkers}
        onPress={onFindWorkers}
      />
    </BottomSheetFrame>
  );
}

const AVAILABILITY_OPTIONS: { value: HomeAvailability; label: string }[] = [
  { value: 'ALL', label: 'All workers' },
  { value: 'AVAILABLE', label: 'Available' },
  { value: 'BUSY', label: 'Busy' },
  { value: 'UNAVAILABLE', label: 'Unavailable' },
];

const RADIUS_OPTIONS: HomeRadius[] = ['5', '15', '30', '50'];

export function WorkerFilterSheet({
  visible,
  onClose,
  trades,
  filters,
  locationLabel,
  onChangeLocationPress,
  onChangeFilters,
  onReset,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  trades: Trade[];
  filters: HomeWorkerFilters;
  locationLabel: string;
  onChangeLocationPress: () => void;
  onChangeFilters: (next: HomeWorkerFilters) => void;
  onReset: () => void;
  onApply: () => void;
}) {
  const activeCount = countActiveHomeFilters(filters);

  return (
    <BottomSheetFrame
      visible={visible}
      onClose={onClose}
      title="Filter workers"
      closeLabel="Close worker filters"
      headerRight={
        activeCount > 0 ? (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Reset filters"
            onPress={onReset}
            style={styles.resetButton}
          >
            <Text style={styles.resetButtonText}>Reset</Text>
          </AnimatedPressable>
        ) : undefined
      }
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`Change search location: ${locationLabel}`}
        onPress={onChangeLocationPress}
        style={styles.locationSummaryRow}
      >
        <Ionicons name="location-sharp" size={18} color={HOME_COLORS.ink} />
        <Text numberOfLines={1} style={styles.locationSummaryText}>
          {locationLabel}
        </Text>
        <Text style={styles.changeLinkText}>Change</Text>
      </AnimatedPressable>

      {trades.length > 0 && (
        <View style={styles.fieldGroup}>
          <Text style={styles.sectionLabel}>Category</Text>
          <View style={styles.chipWrap}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="All categories"
              accessibilityState={{ selected: !filters.tradeId }}
              onPress={() => onChangeFilters({ ...filters, tradeId: '' })}
              style={[styles.chip, !filters.tradeId && styles.chipActive]}
            >
              <Text
                style={[
                  styles.chipText,
                  !filters.tradeId && styles.chipTextActive,
                ]}
              >
                All trades
              </Text>
            </AnimatedPressable>
            {trades.map((trade) => {
              const selected = filters.tradeId === trade.id;
              return (
                <AnimatedPressable
                  key={trade.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter category ${trade.name}`}
                  accessibilityState={{ selected }}
                  onPress={() =>
                    onChangeFilters({
                      ...filters,
                      tradeId: selected ? '' : trade.id,
                    })
                  }
                  style={[styles.chip, selected && styles.chipActive]}
                >
                  <Text
                    style={[styles.chipText, selected && styles.chipTextActive]}
                  >
                    {trade.name}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.fieldGroup}>
        <Text style={styles.sectionLabel}>Availability</Text>
        <View style={styles.chipWrap}>
          {AVAILABILITY_OPTIONS.map((option) => {
            const selected = filters.availability === option.value;
            return (
              <AnimatedPressable
                key={option.value}
                accessibilityRole="button"
                accessibilityLabel={`Availability ${option.label}`}
                accessibilityState={{ selected }}
                onPress={() =>
                  onChangeFilters({ ...filters, availability: option.value })
                }
                style={[styles.chip, selected && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, selected && styles.chipTextActive]}
                >
                  {option.label}
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.sectionLabel}>Distance radius (Nearby)</Text>
        <View style={styles.chipWrap}>
          {RADIUS_OPTIONS.map((radius) => {
            const selected = filters.radius === radius;
            return (
              <AnimatedPressable
                key={radius}
                accessibilityRole="button"
                accessibilityLabel={`${radius} km radius`}
                accessibilityState={{ selected }}
                onPress={() => onChangeFilters({ ...filters, radius })}
                style={[styles.chip, selected && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, selected && styles.chipTextActive]}
                >
                  {radius} km
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>
      </View>

      <View style={styles.disclaimerCard}>
        <Ionicons
          name="information-circle-outline"
          size={18}
          color={HOME_COLORS.secondaryText}
        />
        <Text style={styles.disclaimerText}>
          Prices come from worker quotations. Bookings are confirmed after
          acceptance and availability checks.
        </Text>
      </View>

      <Action
        label={
          activeCount > 0
            ? `Apply filters (${activeCount})`
            : 'Show all workers'
        }
        icon="options-outline"
        onPress={onApply}
      />
    </BottomSheetFrame>
  );
}

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(32, 33, 36, 0.45)',
  },
  backdropScrim: {
    flex: 1,
  },
  sheetKeyboardWrapper: {
    maxHeight: '86%',
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  sheetSurface: {
    backgroundColor: HOME_COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderColor: HOME_COLORS.border,
  },
  dragHandleRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: HOME_COLORS.border,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: HOME_COLORS.border,
  },
  sheetTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: HOME_COLORS.ink,
  },
  sheetHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  closeButton: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: HOME_COLORS.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetButton: {
    minHeight: 40,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  resetButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: HOME_COLORS.secondaryText,
  },
  sheetBody: {
    paddingTop: 16,
    paddingBottom: 16,
    gap: 16,
  },
  gpsButton: {
    backgroundColor: HOME_COLORS.yellow,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: HOME_COLORS.darkYellow,
  },
  gpsButtonText: {
    color: HOME_COLORS.ink,
    fontWeight: '700',
    fontSize: 14,
  },
  errorText: {
    color: HOME_COLORS.ink,
    fontSize: 13,
    lineHeight: 18,
  },
  fieldGroup: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: HOME_COLORS.secondaryText,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: HOME_COLORS.secondaryBackground,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: HOME_COLORS.yellow,
    borderColor: HOME_COLORS.darkYellow,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: HOME_COLORS.ink,
  },
  chipTextActive: {
    fontWeight: '700',
  },
  helperCaption: {
    fontSize: 12,
    lineHeight: 18,
    color: HOME_COLORS.secondaryText,
  },
  locationSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: HOME_COLORS.secondaryBackground,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
  },
  locationSummaryText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: HOME_COLORS.ink,
  },
  changeLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: HOME_COLORS.ink,
  },
  disclaimerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: HOME_COLORS.secondaryBackground,
    borderWidth: 1,
    borderColor: HOME_COLORS.border,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: HOME_COLORS.secondaryText,
  },
});
