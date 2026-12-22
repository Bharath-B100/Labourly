import { GlassBackdrop, PageHeading, GlassCard } from '../../components/theme';
import { Action } from '../../components/ui';
import { NotificationBell } from '../../components/NotificationBell';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import { useState, useCallback } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMyRequirements, RequirementView } from '../../api/marketplace';
import { RequirementCard } from '../../components/RequirementCard';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatNetworkError } from '../../utils/networkError';

export default function RequirementsScreen() {
  const [requirements, setRequirements] = useState<RequirementView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  const fetchReqs = async () => {
    try {
      setLoading(true);
      setError('');
      const page = await getMyRequirements();
      setRequirements(page.items);
    } catch (e: unknown) {
      setError(formatNetworkError(e, 'Failed to load requirements'));
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchReqs();
    }, []),
  );

  return (
    <SafeAreaView
      className="flex-1 bg-canvas"
      style={{ width: '100%', maxWidth: 960, alignSelf: 'center' }}
    >
      <GlassBackdrop />
      <PageHeading
        title="My jobs"
        subtitle="Your posted requirements, in one place."
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <NotificationBell />
            <ChatHeaderButton role="CUSTOMER" />
          </View>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingBottom: 32 }}
      >
        <View style={{ gap: 12, marginBottom: 20 }}>
          <Action
            label="Post a requirement"
            onPress={() => router.push('/(customer)/post')}
          />
          <Action
            label="My bookings"
            variant="secondary"
            onPress={() => router.push('/(customer)/bookings')}
          />
        </View>
        {!loading && !error && requirements.length > 0 && (
          <Text style={{ fontSize: 14, color: '#202326', marginBottom: 16 }}>
            {requirements.length} requirements
          </Text>
        )}
        {error ? (
          <View className="items-center mt-8">
            <Text className="text-ink text-center mb-4">{error}</Text>
            <Action label="Retry" variant="secondary" onPress={fetchReqs} />
          </View>
        ) : loading ? (
          <ActivityIndicator className="mt-8" size="large" color="#202326" />
        ) : requirements.length === 0 ? (
          <View className="items-center mt-8 p-6 bg-surface rounded-xl border border-outline">
            <Text className="text-ink text-lg font-semibold mb-2">
              No requirements yet
            </Text>
            <Text className="text-muted text-center">
              Post a requirement to start finding workers for your job.
            </Text>
          </View>
        ) : (
          requirements.map((req) => (
            <GlassCard key={req.id} style={{ marginBottom: 20, padding: 20 }}>
              <RequirementCard requirement={req} embedded />
              {typeof req.quoteCount === 'number' && req.quoteCount > 0 && (
                <View
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: '#FFFBEB',
                    borderColor: '#FDE68A',
                    borderWidth: 1,
                    borderRadius: 10,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    marginBottom: 10,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: '#92400E',
                    }}
                  >
                    💬 {req.quoteCount}{' '}
                    {req.quoteCount === 1
                      ? 'quote received'
                      : 'quotes received'}
                  </Text>
                </View>
              )}
              {(req.status === 'OPEN' ||
                (req.status !== 'DRAFT' &&
                  req.status !== 'CANCELLED' &&
                  (req.quoteCount ?? 0) > 0)) && (
                <Action
                  label={
                    (req.quoteCount ?? 0) > 0
                      ? `View Quotes (${req.quoteCount})`
                      : 'View Quotes'
                  }
                  variant="primary"
                  onPress={() =>
                    router.push({
                      pathname: '/(customer)/requirement/quotes',
                      params: { id: req.id },
                    })
                  }
                />
              )}
            </GlassCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
