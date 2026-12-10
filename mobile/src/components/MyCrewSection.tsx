import { AnimatedPressable } from './ui';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { getMyCrew, rehireCrewWorker, type CrewMemberView } from '../api/crew';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAppLanguage } from '../hooks/useAppLanguage';

export function MyCrewSection({
  onExploreWorkers,
  wageGuaranteeOverride,
}: {
  onExploreWorkers?: () => void;
  wageGuaranteeOverride?: boolean;
}) {
  const router = useRouter();
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const showRepeatDiscountBadge =
    wageGuaranteeOverride ?? features.wageGuaranteeEnabled;

  const [crew, setCrew] = useState<CrewMemberView[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<CrewMemberView | null>(null);
  const [daysInput, setDaysInput] = useState('1');
  const [titleInput, setTitleInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const items = await getMyCrew();
      setCrew(items);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Could not load My Crew.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void getMyCrew()
      .then((items) => {
        if (mounted) {
          setCrew(items);
          setErr(null);
        }
      })
      .catch((e: unknown) => {
        if (mounted) {
          setErr(e instanceof Error ? e.message : 'Could not load My Crew.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const openRehireModal = (member: CrewMemberView) => {
    setSelected(member);
    setDaysInput(String(Math.max(1, member.lastDurationDays || 1)));
    setTitleInput(`Repeat: ${member.tradeName} Work`);
  };

  const handleConfirmRehire = async () => {
    if (!selected) return;
    const days = Math.max(1, Number.parseInt(daysInput || '1', 10) || 1);
    const startsAt = new Date(Date.now() + 24 * 3600_000);
    const endsAt = new Date(startsAt.getTime() + days * 24 * 3600_000);

    setSubmitting(true);
    try {
      const res = await rehireCrewWorker({
        workerId: selected.workerId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        proposedAmountInr: selected.lastAgreedAmountInr,
        pricingBasis: selected.lastPricingBasis,
        title: titleInput.trim() || undefined,
      });
      setSelected(null);
      Alert.alert('Direct Offer Sent', res.message);
      router.push(`/(customer)/requirement/${res.requirementId}`);
    } catch (e: unknown) {
      Alert.alert(
        'Cannot Rehire Right Now',
        e instanceof Error ? e.message : 'Please pick different dates.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={{ padding: 32, alignItems: 'center', gap: 10 }}>
        <ActivityIndicator size="large" color="#202326" />
        <Text style={{ color: '#475569', fontWeight: '700' }}>
          Loading your previous crew…
        </Text>
      </View>
    );
  }

  if (err) {
    return (
      <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
        <Text style={{ color: '#991B1B', fontWeight: '700' }}>{err}</Text>
        <AnimatedPressable
          accessibilityRole="button"
          onPress={() => void reload()}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 12,
            backgroundColor: '#FFCC25',
          }}
        >
          <Text style={{ color: '#202326', fontWeight: '800' }}>Retry</Text>
        </AnimatedPressable>
      </View>
    );
  }

  if (crew.length === 0) {
    return (
      <View style={{ padding: 28, alignItems: 'center', gap: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '900', color: '#202326' }}>
          No completed crew history yet
        </Text>
        <Text style={{ color: '#475569', textAlign: 'center', fontSize: 14 }}>
          Workers appear here automatically after you complete a job together
          for 1-tap repeat hiring.
        </Text>
        {onExploreWorkers && (
          <AnimatedPressable
            accessibilityRole="button"
            onPress={onExploreWorkers}
            style={{
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 12,
              backgroundColor: '#FFCC25',
            }}
          >
            <Text style={{ color: '#202326', fontWeight: '800' }}>
              Find Workers
            </Text>
          </AnimatedPressable>
        )}
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
    >
      {crew.map((member) => (
        <View
          key={member.workerId}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 18,
            borderWidth: 1.5,
            borderColor: '#E2E8F0',
            padding: 16,
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 17, fontWeight: '900', color: '#202326' }}>
              {member.workerName}
            </Text>
            <Text
              style={{ fontSize: 12.5, fontWeight: '800', color: '#065F46' }}
            >
              {member.completedBookingsCount} completed{' '}
              {member.completedBookingsCount === 1 ? 'job' : 'jobs'}
            </Text>
          </View>

          <Text style={{ fontSize: 13.5, color: '#334155', fontWeight: '700' }}>
            {member.tradeName} · Last rate ₹{member.lastAgreedAmountInr} (
            {member.lastPricingBasis.replace(/_/g, ' ')})
          </Text>

          <Text style={{ fontSize: 12.5, color: '#64748B' }}>
            {t('lastWorkedPrefix', 'Last worked')}:{' '}
            {new Date(member.lastWorkedAt).toLocaleDateString('en-IN')} ·{' '}
            {member.lastCity ?? member.lastDistrict ?? 'Coimbatore'}
          </Text>

          {showRepeatDiscountBadge && member.repeatDiscountEligible && (
            <View
              style={{
                alignSelf: 'flex-start',
                backgroundColor: '#ECFDF5',
                borderColor: '#10B981',
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text
                style={{ fontSize: 11.5, fontWeight: '800', color: '#065F46' }}
              >
                ✓ {t('repeatRateBadge', '3% Repeat Booking Rate Applied')}
              </Text>
            </View>
          )}

          {member.blockedDates.length > 0 && (
            <Text style={{ fontSize: 12, color: '#B45309' }}>
              Busy dates: {member.blockedDates.slice(0, 3).join(', ')}
            </Text>
          )}

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`${t('rehireOneTap', 'Rehire in 1 Tap')} ${member.workerName}`}
            onPress={() => openRehireModal(member)}
            style={{
              marginTop: 4,
              minHeight: 50,
              borderRadius: 14,
              backgroundColor: '#FFCC25',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#202326', fontWeight: '900', fontSize: 15 }}>
              ⚡ {t('rehireOneTap', 'Rehire in 1 Tap')}
            </Text>
          </AnimatedPressable>
        </View>
      ))}

      <Modal
        visible={!!selected}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              gap: 12,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '900', color: '#202326' }}>
              ⚡ {t('rehireOneTap', 'Rehire in 1 Tap')}: {selected?.workerName}
            </Text>
            <Text style={{ fontSize: 13.5, color: '#475569' }}>
              Pre-filled from your previous {selected?.tradeName} job (₹
              {selected?.lastAgreedAmountInr}{' '}
              {selected?.lastPricingBasis.replace(/_/g, ' ')}). Starts tomorrow.
            </Text>
            <TextInput
              value={titleInput}
              onChangeText={setTitleInput}
              placeholder="Job title"
              style={{
                borderWidth: 1.5,
                borderColor: '#CBD5E1',
                borderRadius: 12,
                padding: 12,
                color: '#202326',
              }}
            />
            <TextInput
              value={daysInput}
              onChangeText={setDaysInput}
              keyboardType="number-pad"
              placeholder="Duration (days)"
              style={{
                borderWidth: 1.5,
                borderColor: '#CBD5E1',
                borderRadius: 12,
                padding: 12,
                color: '#202326',
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => setSelected(null)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  borderRadius: 12,
                  backgroundColor: '#F1F5F9',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontWeight: '700', color: '#334155' }}>
                  Cancel
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void handleConfirmRehire()}
                style={{
                  flex: 1.5,
                  minHeight: 48,
                  borderRadius: 12,
                  backgroundColor: '#202326',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontWeight: '900', color: '#FFCC25' }}>
                  {submitting
                    ? 'Sending…'
                    : t('sendDirectInvite', 'Send Direct Offer')}
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}
