import { GlassBackdrop } from '../../../components/theme';
import { Action, AnimatedPressable } from '../../../components/ui';
import { FriendlyErrorBanner } from '../../../components/FriendlyErrorBanner';
import { ChatHeaderButton } from '../../../components/ChatHeaderButton';
import { useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useFocusEffect, useRouter } from 'expo-router';
import {
  getRequirementQuotes,
  acceptQuote,
  rejectQuote,
  QuoteView,
} from '../../../api/quotations';
import { formatPaiseInr, getQuotePaymentPreview } from '../../../api/payments';
import { useAppConfig } from '../../../hooks/useAppConfig';

const PRICING_LABEL: Record<string, string> = {
  FIXED_TOTAL: 'Fixed total',
  PER_DAY: 'Per day',
  PER_WORKER_PER_DAY: 'Per worker/day',
};

const STATUS_STYLE: Record<
  string,
  { color: string; bg: string; icon: string }
> = {
  SUBMITTED: { color: '#B45309', bg: '#FEF3C7', icon: '⏳' },
  ACCEPTED: { color: '#15803D', bg: '#DCFCE7', icon: '✅' },
  REJECTED: { color: '#B91C1C', bg: '#FEE2E2', icon: '❌' },
  WITHDRAWN: { color: '#475569', bg: '#F1F5F9', icon: '↩️' },
};

function QuoteCard({
  quote,
  isBestPrice,
  disabled,
  onAccept,
  onReject,
  onOpenChat,
}: {
  quote: QuoteView;
  isBestPrice: boolean;
  disabled: boolean;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onOpenChat: (bookingId?: string | null) => void;
}) {
  const style = STATUS_STYLE[quote.status] ?? {
    color: '#202326',
    bg: '#F3F4F6',
    icon: '•',
  };
  const isSubmitted = quote.status === 'SUBMITTED';
  const isAccepted = quote.status === 'ACCEPTED';
  const hasVoiceNote = Boolean(quote.workerNote?.includes('🎙️'));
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
        borderColor: isAccepted
          ? '#16A34A'
          : isBestPrice
            ? '#F59E0B'
            : '#D1D5DB',
      }}
    >
      {/* Header */}
      <View className="flex-row items-start justify-between mb-3">
        <View className="flex-1 mr-2">
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <Text
              className="text-ink font-semibold text-base"
              style={{ fontSize: 17, fontWeight: '800', color: '#202326' }}
            >
              {quote.workerName}
            </Text>
            {quote.teamId && (
              <View
                style={{
                  backgroundColor: '#EFF6FF',
                  borderColor: '#3B82F6',
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 10,
                }}
              >
                <Text
                  style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}
                >
                  👷 {quote.teamName || 'Crew Team'} (
                  {quote.memberSplits?.length ?? 2} workers)
                </Text>
              </View>
            )}
            {isBestPrice && (
              <View
                style={{
                  backgroundColor: '#FFCC25',
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 10,
                }}
              >
                <Text
                  style={{ fontSize: 11, fontWeight: '800', color: '#202326' }}
                >
                  ⭐ Best Price
                </Text>
              </View>
            )}
          </View>
          <Text className="text-muted text-xs mt-0.5">
            Submitted {new Date(quote.createdAt).toLocaleDateString('en-IN')}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: style.bg,
            borderColor: style.color,
            borderWidth: 1.5,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}
          className="px-2.5 py-1 rounded-full"
        >
          <Text className="text-xs">{style.icon}</Text>
          <Text
            style={{ color: style.color, fontWeight: '800' }}
            className="text-xs"
          >
            {quote.status}
          </Text>
        </View>
      </View>

      {quote.teamId && quote.memberSplits && quote.memberSplits.length > 0 && (
        <View
          style={{
            backgroundColor: '#EFF6FF',
            borderColor: '#BFDBFE',
            borderWidth: 1,
            borderRadius: 12,
            padding: 10,
            marginBottom: 10,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E40AF' }}>
            Transparent Crew Split ({quote.memberSplits.length} members)
          </Text>
          {quote.memberSplits.map((ms) => (
            <View
              key={ms.workerId}
              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
            >
              <Text
                style={{ fontSize: 12.5, color: '#1E293B', fontWeight: '600' }}
              >
                {ms.workerName} ({ms.roleLabel})
              </Text>
              <Text
                style={{ fontSize: 12.5, color: '#1D4ED8', fontWeight: '800' }}
              >
                {(ms.splitBps / 100).toFixed(0)}%
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Amount */}
      <View className="bg-tinted rounded-xl p-3 mb-3 flex-row items-center">
        <Ionicons name="cash" size={22} color="#16A34A" />
        <View className="ml-2.5">
          <Text
            className="text-accent font-bold text-lg"
            style={{ fontSize: 20, fontWeight: '800', color: '#202326' }}
          >
            ₹{Number(quote.amount).toLocaleString('en-IN')}
          </Text>
          <Text
            className="text-accent text-xs"
            style={{ fontSize: 13, fontWeight: '600', color: '#374151' }}
          >
            {PRICING_LABEL[quote.pricingBasis] ?? quote.pricingBasis}
          </Text>
        </View>
      </View>

      {/* Schedule */}
      <View className="flex-row gap-4 mb-3">
        <View className="flex-row items-center">
          <Ionicons name="calendar" size={15} color="#202326" />
          <Text
            className="text-muted text-sm ml-1.5"
            style={{ fontSize: 14, fontWeight: '600', color: '#202326' }}
          >
            From {starts}
          </Text>
        </View>
        <View className="flex-row items-center">
          <Ionicons name="time" size={15} color="#202326" />
          <Text
            className="text-muted text-sm ml-1.5"
            style={{ fontSize: 14, fontWeight: '600', color: '#202326' }}
          >
            {quote.durationDays}d
          </Text>
        </View>
      </View>

      {/* Worker note / Voice note highlight */}
      {quote.workerNote ? (
        <View
          className="rounded-xl p-3 mb-3 border"
          style={{
            backgroundColor: hasVoiceNote ? '#ECFDF5' : '#F8FAFC',
            borderColor: hasVoiceNote ? '#10B981' : '#E2E8F0',
          }}
        >
          <Text
            className="text-xs font-semibold mb-1"
            style={{
              color: hasVoiceNote ? '#065F46' : '#475569',
              fontWeight: '800',
            }}
          >
            {hasVoiceNote ? '🎙️ Worker Voice Note & Message' : 'Worker note'}
          </Text>
          <Text
            className="text-ink text-sm"
            style={{ fontSize: 14, color: '#202326', lineHeight: 20 }}
          >
            {quote.workerNote}
          </Text>
        </View>
      ) : null}

      {/* Actions */}
      {isSubmitted && (
        <View className="flex-row gap-3 mt-1">
          <View className="flex-1">
            <Action
              label="Hire worker"
              variant="primary"
              disabled={disabled}
              onPress={() => onAccept(quote.id)}
            />
          </View>
          <View className="flex-1">
            <Action
              label="Reject"
              variant="danger"
              disabled={disabled}
              onPress={() => onReject(quote.id)}
            />
          </View>
        </View>
      )}

      {isAccepted && (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Chat with ${quote.workerName}`}
          onPress={() => onOpenChat(quote.bookingId)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            minHeight: 50,
            borderRadius: 12,
            backgroundColor: '#16A34A',
            marginTop: 4,
          }}
        >
          <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
            Chat & Call {quote.workerName}
          </Text>
        </AnimatedPressable>
      )}
    </View>
  );
}

export default function RequirementQuotesScreen() {
  const router = useRouter();
  const { features } = useAppConfig();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [quotes, setQuotes] = useState<QuoteView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [acting, setActing] = useState(false);
  const [bookingCreated, setBookingCreated] = useState<{
    id: string;
    workerName: string;
  } | null>(null);
  const mutationPending = useRef(false);

  const fetchQuotes = useCallback(
    async (mounted: { current: boolean }) => {
      if (!id || typeof id !== 'string') {
        if (mounted.current) {
          setError(
            'Requirement ID is missing. Return to My Jobs and reopen quotes.',
          );
          setLoading(false);
        }
        return;
      }
      try {
        if (mounted.current) {
          setLoading(true);
          setError('');
        }
        const data = await getRequirementQuotes(id);
        if (mounted.current) setQuotes(data);
      } catch (e: any) {
        if (mounted.current) setError(e.message ?? 'Failed to load quotes');
      } finally {
        if (mounted.current) setLoading(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      const mounted = { current: true };
      fetchQuotes(mounted);
      return () => {
        mounted.current = false;
      };
    }, [fetchQuotes]),
  );

  const handleAccept = async (quoteId: string) => {
    if (features.wageGuaranteeEnabled) {
      try {
        setActing(true);
        const preview = await getQuotePaymentPreview(quoteId);
        const feePct = (preview.platformFeeBps / 100).toFixed(
          preview.platformFeeBps % 100 === 0 ? 0 : 1,
        );
        const title = 'Review Wage Guarantee & Hire';
        const message =
          `Total Wage: ${formatPaiseInr(preview.grossAmountPaise)}\n` +
          `Service Fee (${feePct}%${preview.isRepeatPair ? ' Repeat Discount' : ''}): ${formatPaiseInr(preview.platformFeePaise)}\n` +
          `Worker Receives: ${formatPaiseInr(preview.netWorkerPaise)}\n\n` +
          `${preview.cancellationPolicySummary}\n\n` +
          `Proceed to UPI Wage Guarantee checkout?`;
        Alert.alert(title, message, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Hire & Pay via UPI',
            onPress: async () => {
              if (mutationPending.current) return;
              mutationPending.current = true;
              try {
                setActing(true);
                const bookingId = await acceptQuote(quoteId);
                router.push(`/(customer)/booking/${bookingId}`);
              } catch (e: any) {
                Alert.alert('Error', e.message ?? 'Failed to accept quote');
              } finally {
                mutationPending.current = false;
                setActing(false);
              }
            },
          },
        ]);
        return;
      } catch (e: any) {
        Alert.alert(
          'Fee Preview Unavailable',
          e.message ?? 'Please try again.',
        );
        return;
      } finally {
        setActing(false);
      }
    }

    Alert.alert(
      'Hire this worker?',
      'Accepting this quote creates a booking with the worker. Review the price and schedule above before confirming.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create booking',
          onPress: async () => {
            if (mutationPending.current) return;
            mutationPending.current = true;
            try {
              setActing(true);
              const bookingId = await acceptQuote(quoteId);
              const workerName =
                quotes.find((quote) => quote.id === quoteId)?.workerName ||
                'Your worker';
              setBookingCreated({ id: bookingId, workerName });
              await fetchQuotes({ current: true });
            } catch (e: any) {
              Alert.alert('Error', e.message ?? 'Failed to accept quote');
            } finally {
              mutationPending.current = false;
              setActing(false);
            }
          },
        },
      ],
    );
  };

  const handleReject = (quoteId: string) => {
    Alert.alert('Reject Quote', "Decline this worker's quote?", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: async () => {
          if (mutationPending.current) return;
          mutationPending.current = true;
          try {
            setActing(true);
            await rejectQuote(quoteId);
            await fetchQuotes({ current: true });
          } catch (e: any) {
            Alert.alert('Error', e.message ?? 'Failed to reject quote');
          } finally {
            mutationPending.current = false;
            setActing(false);
          }
        },
      },
    ]);
  };

  const handleOpenChat = (bookingId?: string | null) => {
    if (bookingId) {
      router.push({
        pathname: '/(customer)/chat',
        params: { bookingId },
      });
    } else {
      router.push('/(customer)/chat');
    }
  };

  const submittedQuotes = quotes.filter((q) => q.status === 'SUBMITTED');
  const lowestAmount =
    submittedQuotes.length >= 2
      ? Math.min(...submittedQuotes.map((q) => Number(q.amount) || Infinity))
      : null;

  return (
    <SafeAreaView
      className="flex-1 bg-canvas"
      style={{ flex: 1, width: '100%', backgroundColor: '#F8FAFC' }}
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
        <View style={{ flex: 1 }}>
          <Text className="text-xl font-bold text-ink">Quotes Received</Text>
          <Text className="text-muted text-sm mt-0.5">
            Review and hire from submitted quotes
          </Text>
        </View>
        <ChatHeaderButton role="CUSTOMER" />
      </View>

      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        <View style={{ width: '100%', maxWidth: 1040, alignSelf: 'center' }}>
          {bookingCreated && (
            <View
              accessibilityLiveRegion="polite"
              style={{
                backgroundColor: '#F0FDF4',
                borderColor: '#86EFAC',
                borderWidth: 1,
                borderRadius: 16,
                padding: 16,
                gap: 8,
                marginBottom: 16,
              }}
            >
              <Text
                style={{ color: '#166534', fontWeight: '800', fontSize: 17 }}
              >
                Booking created
              </Text>
              <Text style={{ color: '#202326' }}>
                {bookingCreated.workerName} is booked. Open the booking to
                review the details and continue the conversation.
              </Text>
              <Action
                label="View booking"
                onPress={() => {
                  const bookingId = bookingCreated.id;
                  setBookingCreated(null);
                  router.push(`/(customer)/booking/${bookingId}`);
                }}
              />
              <Action
                label="Dismiss booking message"
                variant="quiet"
                onPress={() => setBookingCreated(null)}
              />
            </View>
          )}
          {acting && (
            <View
              accessibilityLiveRegion="polite"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                backgroundColor: '#FFFBEB',
                borderColor: '#FDE68A',
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
                marginBottom: 14,
              }}
            >
              <ActivityIndicator size="small" color="#202326" />
              <Text
                style={{ color: '#202326', fontSize: 13.5, fontWeight: '700' }}
              >
                Processing your request…
              </Text>
            </View>
          )}
          {!loading && !error && submittedQuotes.length > 0 && (
            <View
              style={{
                backgroundColor: '#F8FAFC',
                borderColor: '#E2E8F0',
                borderWidth: 1,
                borderRadius: 14,
                padding: 14,
                marginBottom: 14,
                gap: 4,
              }}
            >
              <Text
                style={{ color: '#202326', fontSize: 13.5, fontWeight: '800' }}
              >
                How hiring works
              </Text>
              <Text style={{ color: '#475569', fontSize: 13, lineHeight: 19 }}>
                1. Compare each worker’s price, pricing basis, start date, and
                duration.
                {'\n'}2. Click Hire worker to review the confirmation details
                and create a booking.
                {'\n'}3. After hiring, use Chat & Call to coordinate safely
                without sharing your phone number.
              </Text>
            </View>
          )}
          {error ? (
            <FriendlyErrorBanner
              error={error}
              onRetry={() => {
                void fetchQuotes({ current: true });
              }}
            />
          ) : loading ? (
            <ActivityIndicator className="mt-8" size="large" color="#202326" />
          ) : quotes.length === 0 ? (
            <View className="items-center mt-8 p-6 bg-surface rounded-xl border border-outline">
              <Ionicons
                name="document-text-outline"
                size={40}
                color="#202326"
              />
              <Text className="text-ink text-lg font-semibold mt-3 mb-1">
                No quotes yet
              </Text>
              <Text className="text-muted text-center text-sm">
                Workers will submit quotes for your requirement here.
              </Text>
            </View>
          ) : (
            quotes.map((q) => (
              <QuoteCard
                key={q.id}
                quote={q}
                disabled={acting}
                isBestPrice={
                  q.status === 'SUBMITTED' &&
                  lowestAmount !== null &&
                  Number(q.amount) === lowestAmount
                }
                onAccept={handleAccept}
                onReject={handleReject}
                onOpenChat={handleOpenChat}
              />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
