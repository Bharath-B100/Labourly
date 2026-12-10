import { GlassBackdrop } from '../../components/theme';
import { Action, AnimatedPressable } from '../../components/ui';
import { FriendlyErrorBanner } from '../../components/FriendlyErrorBanner';
import { useFocusedResource } from '../../hooks/useFocusedResource';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getMyBookings, BookingView } from '../../api/quotations';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { NotificationBell } from '../../components/NotificationBell';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';

const STATUS_COLOR: Record<string, string> = {
  PENDING: '#D97706',
  CONFIRMED: '#16A34A',
  IN_PROGRESS: '#2563EB',
  COMPLETED: '#202326',
  CANCELLED: '#DC2626',
};

const PRICING_LABEL: Record<string, string> = {
  FIXED_TOTAL: 'Fixed Total',
  PER_DAY: '/day',
  PER_WORKER_PER_DAY: '/worker/day',
};

function BookingCard({
  booking,
  onCallChat,
}: {
  booking: BookingView;
  onCallChat: () => void;
}) {
  const { language, t } = useAppLanguage();
  const color = STATUS_COLOR[booking.status] ?? '#202326';
  const starts = new Date(booking.startsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const ends = new Date(booking.endsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
  const pricing = PRICING_LABEL[booking.pricingBasis] ?? '';
  const isActive =
    booking.status === 'CONFIRMED' || booking.status === 'IN_PROGRESS';

  return (
    <View
      className="bg-surface rounded-2xl border border-outline p-4 mb-4 shadow-sm"
      style={{ borderWidth: 1.5, borderColor: '#D1D5DB' }}
    >
      <View className="flex-row items-start justify-between mb-2">
        <Text
          className="text-ink font-semibold text-base flex-1 mr-2"
          style={{ fontSize: 18, fontWeight: '800', color: '#202326' }}
          numberOfLines={2}
        >
          {booking.requirementTitle}
        </Text>
        <View
          style={{ backgroundColor: color + '22', borderColor: color }}
          className="px-2.5 py-1 rounded-full border"
        >
          <Text style={{ color }} className="text-xs font-bold">
            {booking.status}
          </Text>
        </View>
      </View>

      <View className="flex-row items-center mb-1.5">
        <Ionicons name="person" size={16} color="#202326" />
        <Text
          className="text-muted text-sm ml-2"
          style={{ fontSize: 15, fontWeight: '600', color: '#202326' }}
        >
          {booking.workerName}
        </Text>
      </View>

      <View className="flex-row items-center mb-1.5">
        <Ionicons name="calendar" size={16} color="#202326" />
        <Text
          className="text-muted text-sm ml-2"
          style={{ fontSize: 15, fontWeight: '600', color: '#202326' }}
        >
          {starts} – {ends}
        </Text>
      </View>

      <View className="flex-row items-center mb-3">
        <Ionicons name="cash" size={16} color="#16A34A" />
        <Text
          className="text-accent font-semibold text-sm ml-2"
          style={{ fontSize: 17, fontWeight: '800', color: '#202326' }}
        >
          ₹{Number(booking.amount).toLocaleString('en-IN')}{' '}
          <Text style={{ fontWeight: '600', fontSize: 14, color: '#4B5563' }}>
            {pricing}
          </Text>
        </Text>
      </View>

      {/* Escrow Protection Tag */}
      {isActive && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: '#ECFDF5',
            borderColor: '#A7F3D0',
            borderWidth: 1,
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 8,
            marginBottom: 10,
          }}
        >
          <Ionicons name="shield-checkmark" size={18} color="#059669" />
          <Text
            style={{
              flex: 1,
              color: '#065F46',
              fontSize: 12.5,
              fontWeight: '700',
            }}
          >
            {t(
              'paymentUnavailable',
              'Payment handling is not available in Labourly yet',
            )}
          </Text>
        </View>
      )}

      {/* Chunky Green Direct Call & Chat Button */}
      {isActive && (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Call or chat about ${booking.requirementTitle}`}
          onPress={(e) => {
            e?.stopPropagation?.();
            onCallChat();
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            minHeight: 52,
            borderRadius: 12,
            backgroundColor: '#16A34A',
            paddingHorizontal: 16,
          }}
        >
          <Ionicons name="call" size={20} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
            {language === 'ta'
              ? 'வாடிக்கையாளரிடம் பேசவும் (Call & Chat)'
              : 'Call & Chat Customer'}
          </Text>
        </AnimatedPressable>
      )}
    </View>
  );
}

export default function BookingsScreen() {
  const { language, t } = useAppLanguage();
  const {
    data,
    loading,
    error,
    refresh: fetch,
  } = useFocusedResource(getMyBookings);
  const bookings = data || [];
  const router = useRouter();

  return (
    <SafeAreaView
      className="flex-1 bg-canvas"
      style={{ width: '100%', maxWidth: 960, alignSelf: 'center' }}
    >
      <GlassBackdrop />
      <View
        className="px-4 pt-4 pb-3 bg-surface border-b border-outline shadow-sm z-10"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View>
          <Text
            className="text-xl font-bold text-ink"
            style={{ fontSize: 22, fontWeight: '800' }}
          >
            My Bookings
          </Text>
          {language !== 'en' && (
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#4B5563' }}>
              {t('myBookings', 'My Bookings')}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <NotificationBell />
          <ChatHeaderButton role="WORKER" />
        </View>
      </View>

      <ScrollView className="flex-1 p-4">
        {/* Global Worker Wage Security Banner */}
        <View
          style={{
            backgroundColor: '#ECFDF5',
            borderColor: '#10B981',
            borderWidth: 1.5,
            borderRadius: 14,
            padding: 12,
            marginBottom: 14,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Ionicons name="shield-checkmark" size={24} color="#059669" />
          <Text
            style={{
              flex: 1,
              color: '#065F46',
              fontWeight: '700',
              fontSize: 13.5,
              lineHeight: 19,
            }}
          >
            {language === 'ta'
              ? '🛡️ உங்கள் ஒப்புக்கொண்ட கூலி முன்பதிவில் பதிவு செய்யப்பட்டுள்ளது. வேலை முடிந்ததும் நேரடியாகப் பெற்றுக்கொள்ளவும்.'
              : '🛡️ Your agreed rate and schedule are recorded on every confirmed booking. Settle payment directly upon completion.'}
          </Text>
        </View>

        <Action
          label="Refresh bookings"
          variant="secondary"
          loading={loading}
          onPress={() => void fetch()}
        />
        {error ? (
          <FriendlyErrorBanner error={error} onRetry={fetch} />
        ) : loading && !data ? (
          <ActivityIndicator className="mt-8" size="large" color="#202326" />
        ) : bookings.length === 0 ? (
          <View className="items-center mt-8 p-6 bg-surface rounded-xl border border-outline">
            <Ionicons name="briefcase-outline" size={40} color="#202326" />
            <Text className="text-ink text-lg font-semibold mt-3 mb-1">
              No bookings yet
            </Text>
            <Text className="text-muted text-center text-sm">
              Accepted quotations will appear here as confirmed bookings.
            </Text>
          </View>
        ) : (
          bookings.map((b) => (
            <AnimatedPressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`View booking: ${b.requirementTitle}`}
              onPress={() => router.push(`/(worker)/booking/${b.id}`)}
            >
              <BookingCard
                booking={b}
                onCallChat={() =>
                  router.push(`/(worker)/chat?bookingId=${b.id}`)
                }
              />
            </AnimatedPressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
