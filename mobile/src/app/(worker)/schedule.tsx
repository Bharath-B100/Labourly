import { GlassBackdrop } from '../../components/theme';
import { Action, AnimatedPressable } from '../../components/ui';
import { FriendlyErrorBanner } from '../../components/FriendlyErrorBanner';
import { useState, useCallback } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { getMyQuotes, withdrawQuote, QuoteView } from '../../api/quotations';
import { NotificationBell } from '../../components/NotificationBell';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { useWebShellActive } from '../../web/WebShellContext';

const STATUS_META: Record<
  string,
  {
    color: string;
    bg: string;
    icon: string;
    key: 'quoteWaiting' | 'quoteAccepted' | 'quoteRejected' | 'quoteWithdrawn';
  }
> = {
  SUBMITTED: {
    color: '#B45309',
    bg: '#FEF3C7',
    icon: '⏳',
    key: 'quoteWaiting',
  },
  ACCEPTED: {
    color: '#15803D',
    bg: '#DCFCE7',
    icon: '✅',
    key: 'quoteAccepted',
  },
  REJECTED: {
    color: '#B91C1C',
    bg: '#FEE2E2',
    icon: '❌',
    key: 'quoteRejected',
  },
  WITHDRAWN: {
    color: '#475569',
    bg: '#F1F5F9',
    icon: '↩️',
    key: 'quoteWithdrawn',
  },
};

const PRICING_LABEL: Record<string, string> = {
  FIXED_TOTAL: 'Fixed',
  PER_DAY: '/day',
  PER_WORKER_PER_DAY: '/worker/day',
};

function QuoteCard({
  quote,
  onWithdraw,
  onOpenBooking,
}: {
  quote: QuoteView;
  onWithdraw: (id: string) => void;
  onOpenBooking: (bookingId?: string | null) => void;
}) {
  const { language, t } = useAppLanguage();
  const meta = STATUS_META[quote.status] ?? {
    color: '#202326',
    bg: '#F3F4F6',
    icon: '•',
    key: 'quoteWaiting' as const,
  };
  const starts = new Date(quote.startsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <View
      className="bg-surface rounded-2xl border border-outline p-4 mb-4 shadow-sm"
      style={{
        borderWidth: 1.5,
        borderColor: quote.status === 'ACCEPTED' ? '#16A34A' : '#D1D5DB',
      }}
    >
      <View className="flex-row items-start justify-between mb-1.5">
        <Text
          className="text-ink font-semibold text-base flex-1 mr-2"
          style={{ fontSize: 18, fontWeight: '800', color: '#202326' }}
          numberOfLines={2}
        >
          {quote.requirementTitle}
        </Text>
        <View
          style={{
            backgroundColor: meta.bg,
            borderColor: meta.color,
            borderWidth: 1.5,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}
          className="px-2.5 py-1 rounded-full"
        >
          <Text className="text-xs">{meta.icon}</Text>
          <Text
            style={{ color: meta.color, fontWeight: '800' }}
            className="text-xs"
          >
            Quote: {quote.status}
          </Text>
        </View>
      </View>

      <Text
        style={{
          color: meta.color,
          fontSize: 13.5,
          fontWeight: '700',
          marginBottom: 8,
        }}
      >
        {t(meta.key)}
      </Text>

      <Text className="text-muted text-xs mb-3">
        Submitted {new Date(quote.createdAt).toLocaleDateString('en-IN')}
      </Text>

      <View className="flex-row gap-4 mb-3">
        <View className="flex-row items-center">
          <Ionicons name="cash" size={16} color="#16A34A" />
          <Text
            className="text-accent font-semibold text-sm ml-1.5"
            style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}
          >
            ₹{Number(quote.amount).toLocaleString('en-IN')}
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#4B5563' }}>
              {PRICING_LABEL[quote.pricingBasis]}
            </Text>
          </Text>
        </View>
        <View className="flex-row items-center">
          <Ionicons name="calendar" size={16} color="#202326" />
          <Text
            className="text-muted text-sm ml-1.5"
            style={{ fontSize: 14, fontWeight: '600', color: '#202326' }}
          >
            {starts} · {quote.durationDays}d
          </Text>
        </View>
      </View>

      {quote.status === 'SUBMITTED' && (
        <Action
          label="Withdraw Quote"
          variant="danger"
          onPress={() => onWithdraw(quote.id)}
        />
      )}

      {quote.status === 'ACCEPTED' && (
        <View
          className="mt-2 p-3 rounded-xl border gap-2"
          style={{
            backgroundColor:
              quote.bookingStatus === 'CANCELLED' ? '#FEF2F2' : '#ECFDF5',
            borderColor:
              quote.bookingStatus === 'CANCELLED' ? '#FCA5A5' : '#10B981',
            borderWidth: 1.5,
          }}
        >
          <Text
            className="text-ink font-semibold text-sm"
            style={{ fontSize: 14.5, fontWeight: '800', color: '#202326' }}
          >
            {quote.bookingStatus === 'CANCELLED'
              ? 'Booking cancelled'
              : quote.bookingStatus === 'CONFIRMED'
                ? 'Booking confirmed — check My Bookings'
                : quote.bookingStatus === 'IN_PROGRESS'
                  ? 'Booking in progress'
                  : quote.bookingStatus === 'COMPLETED'
                    ? 'Booking completed'
                    : 'Quotation accepted — booking status unavailable'}
          </Text>
          <Text className="text-muted text-sm">
            Booking status: {quote.bookingStatus ?? 'Unavailable'}
          </Text>
          {quote.bookingStatus === 'CANCELLED' ? (
            <Text className="text-muted text-sm">
              The quotation remains accepted in your history. This booking is no
              longer active.
            </Text>
          ) : (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={`Open booking for ${quote.requirementTitle}`}
              onPress={() => onOpenBooking(quote.bookingId)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#16A34A',
                marginTop: 4,
              }}
            >
              <Ionicons name="briefcase" size={18} color="#FFFFFF" />
              <Text
                style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14.5 }}
              >
                {language === 'ta'
                  ? 'முன்பதிவைத் திற & பேசவும் (Open Booking)'
                  : 'Open Booking & Contact Customer'}
              </Text>
            </AnimatedPressable>
          )}
        </View>
      )}
    </View>
  );
}

export default function MyQuotesScreen() {
  const router = useRouter();
  const { language, t } = useAppLanguage();
  const webShellActive = useWebShellActive();
  const [quotes, setQuotes] = useState<QuoteView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchQuotes = async () => {
    try {
      setLoading(true);
      setError('');
      setQuotes(await getMyQuotes());
    } catch (e: any) {
      setError(e.message ?? 'Failed to load quotes');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchQuotes();
    }, []),
  );

  const handleWithdraw = (quoteId: string) => {
    Alert.alert('Withdraw Quote', 'Remove this quote?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          try {
            await withdrawQuote(quoteId);
            fetchQuotes();
          } catch (e: any) {
            Alert.alert('Error', e.message ?? 'Failed to withdraw');
          }
        },
      },
    ]);
  };

  const handleOpenBooking = (bookingId?: string | null) => {
    if (bookingId) {
      router.push(`/(worker)/booking/${bookingId}`);
    } else {
      router.push('/(worker)/bookings');
    }
  };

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
              {language !== 'en' ? t('myQuotes', 'My Quotes') : 'My Quotes'}
            </Text>
            <Text style={{ fontSize: 13, color: '#4B5563', marginTop: 2 }}>
              Quotes you&apos;ve submitted to customers
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <NotificationBell />
            <ChatHeaderButton role="WORKER" />
          </View>
        </View>
      )}

      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{
          padding: webShellActive ? 24 : 16,
          paddingBottom: 36,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: webShellActive ? 1160 : 960,
            alignSelf: 'center',
            gap: 12,
          }}
        >
          {error ? (
            <FriendlyErrorBanner error={error} onRetry={fetchQuotes} />
          ) : loading ? (
            <ActivityIndicator className="mt-8" size="large" color="#202326" />
          ) : quotes.length === 0 ? (
            <View
              style={{
                alignItems: 'center',
                padding: 28,
                backgroundColor: '#FFFFFF',
                borderRadius: 18,
                borderWidth: 1,
                borderColor: '#E5E7EB',
                gap: 10,
              }}
            >
              <Ionicons name="send-outline" size={40} color="#202326" />
              <Text
                style={{ fontSize: 18, fontWeight: '800', color: '#202326' }}
              >
                No quotes yet
              </Text>
              <Text
                style={{
                  color: '#6B7280',
                  textAlign: 'center',
                  fontSize: 14,
                  maxWidth: 420,
                }}
              >
                Browse opportunities and submit quotes to get hired.
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 10,
                  marginTop: 4,
                }}
              >
                <Action
                  label="Find Jobs"
                  onPress={() => router.push('/(worker)/opportunities')}
                />
                <Action
                  label="My Bookings"
                  variant="secondary"
                  onPress={() => router.push('/(worker)/bookings')}
                />
              </View>
            </View>
          ) : (
            quotes.map((q) => (
              <QuoteCard
                key={q.id}
                quote={q}
                onWithdraw={handleWithdraw}
                onOpenBooking={handleOpenBooking}
              />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
