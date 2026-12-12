import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { selectOnboardingRole } from '../api/auth';
import { useSession } from '../auth/session';
import type { SavedUserLocation } from '../auth/permissions';
import { AnimatedPressable, Screen } from '../components/ui';
import { palette } from '../components/theme';
import { formatNetworkError } from '../utils/networkError';

interface QuickRoleChoiceStepProps {
  location?: SavedUserLocation;
  onChangePermissions: () => void;
}

export function QuickRoleChoiceStep({
  location,
  onChangePermissions,
}: QuickRoleChoiceStepProps) {
  const [selectedRole, setSelectedRole] = useState<
    'CUSTOMER' | 'WORKER' | null
  >(null);

  const chooseRole = useMutation({
    mutationFn: async (role: 'CUSTOMER' | 'WORKER') => {
      setSelectedRole(role);
      await selectOnboardingRole({
        role,
        browseReady: true,
        state: location?.stateCode,
        district: location?.district,
        city: location?.city,
        postalCode: location?.postalCode,
      });
      await useSession.getState().loadSession();
    },
  });

  const busy = chooseRole.isPending;

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>Final Step · Choose Mode</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          What brings you to Labourly?
        </Text>
        <Text style={styles.subtitle}>
          Select Hire or Work to immediately browse workers or open jobs around
          your location.
        </Text>
      </View>

      <View style={styles.locationChipRow}>
        <View style={styles.locationChip}>
          <Ionicons name="location-sharp" size={16} color={palette.ink} />
          <Text numberOfLines={1} style={styles.locationText}>
            {location?.label || 'All India · Location optional'}
          </Text>
        </View>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Change location or permissions"
          onPress={onChangePermissions}
          style={styles.changeBtn}
        >
          <Text style={styles.changeBtnText}>Change</Text>
        </AnimatedPressable>
      </View>

      <View style={{ gap: 14 }}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="I came to Hire"
          disabled={busy}
          onPress={() => chooseRole.mutate('CUSTOMER')}
          style={({ pressed }) => [
            styles.roleCard,
            selectedRole === 'CUSTOMER' && styles.roleCardSelected,
            busy && { opacity: 0.65 },
            pressed && { opacity: 0.9 },
          ]}
        >
          <View style={styles.hireIconBox}>
            <Ionicons name="briefcase-outline" size={26} color={palette.ink} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.roleTitle}>I came to Hire</Text>
            <Text style={styles.roleDesc}>
              See available workers, trades, and crews near your location and
              post projects.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={palette.ink} />
        </AnimatedPressable>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="I came to Work"
          disabled={busy}
          onPress={() => chooseRole.mutate('WORKER')}
          style={({ pressed }) => [
            styles.roleCard,
            styles.workCard,
            selectedRole === 'WORKER' && styles.roleCardSelected,
            busy && { opacity: 0.65 },
            pressed && { opacity: 0.9 },
          ]}
        >
          <View style={styles.workIconBox}>
            <Ionicons name="construct-outline" size={26} color={palette.ink} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.roleTitle}>I came to Work</Text>
            <Text style={styles.roleDesc}>
              See open jobs around your location right away and complete your
              trade profile to send quotes.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={palette.ink} />
        </AnimatedPressable>
      </View>

      {chooseRole.isError && (
        <View accessibilityRole="alert" style={styles.errorBox}>
          <Ionicons name="alert-circle" size={18} color="#B91C1C" />
          <Text style={styles.errorText}>
            {formatNetworkError(
              chooseRole.error,
              'Could not set your choice. Please try again.',
            )}
          </Text>
        </View>
      )}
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
    fontSize: 26,
    fontWeight: '800',
    color: palette.ink,
  },
  subtitle: {
    fontSize: 14.5,
    color: '#4B5563',
    lineHeight: 21,
  },
  locationChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  locationChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  locationText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
  },
  changeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  changeBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: palette.ink,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: 18,
    padding: 18,
  },
  workCard: {
    backgroundColor: '#FFFDF5',
    borderColor: '#FFC928',
    borderWidth: 2,
  },
  roleCardSelected: {
    borderColor: '#202326',
    borderWidth: 2,
  },
  hireIconBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workIconBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#FFC928',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: palette.ink,
  },
  roleDesc: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 19,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    flex: 1,
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '600',
  },
});
