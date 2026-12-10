import { AnimatedPressable } from './ui';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatPaiseInr,
  getBookingPayment,
  initiateBookingCheckout,
  type BookingPaymentView,
} from '../api/payments';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { speakJobText, stopSpeaking } from '../utils/speech';

const STATE_COLORS: Record<
  string,
  { bg: string; border: string; text: string; label: string }
> = {
  PENDING: {
    bg: '#FFFBEB',
    border: '#F59E0B',
    text: '#92400E',
    label: 'Payment Required Before Start',
  },
  HELD: {
    bg: '#ECFDF5',
    border: '#10B981',
    text: '#065F46',
    label: 'Wage Protected in Escrow',
  },
  PARTIALLY_RELEASED: {
    bg: '#EFF6FF',
    border: '#2563EB',
    text: '#1E40AF',
    label: 'Daily Wages Releasing',
  },
  RELEASED: {
    bg: '#ECFDF5',
    border: '#16A34A',
    text: '#14532D',
    label: 'All Wages Released',
  },
  DISPUTED: {
    bg: '#FEF2F2',
    border: '#EF4444',
    text: '#991B1B',
    label: 'Hold Under Review',
  },
  REFUNDED: {
    bg: '#F1F5F9',
    border: '#64748B',
    text: '#334155',
    label: 'Refund Settled',
  },
  PENDING_REFUND: {
    bg: '#FFF7ED',
    border: '#EA580C',
    text: '#9A3412',
    label: 'Refund Retrying Automatically',
  },
  FAILED: {
    bg: '#FEF2F2',
    border: '#DC2626',
    text: '#991B1B',
    label: 'Checkout Expired / Failed',
  },
};

export function BookingWageGuaranteeCard({
  bookingId,
  isCustomer,
  onConfirmed,
  enabledOverride,
}: {
  bookingId: string;
  isCustomer: boolean;
  onConfirmed?: () => void;
  enabledOverride?: boolean;
}) {
  const { features } = useAppConfig();
  const { language, t } = useAppLanguage();
  const enabled = enabledOverride ?? features.wageGuaranteeEnabled;

  const [payment, setPayment] = useState<BookingPaymentView | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [paying, setPaying] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setErr(null);
    try {
      const data = await getBookingPayment(bookingId);
      setPayment(data);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Unable to load payment status.');
    } finally {
      setLoading(false);
    }
  }, [bookingId, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void getBookingPayment(bookingId)
      .then((data) => {
        if (mounted) {
          setPayment(data);
          setErr(null);
        }
      })
      .catch((e: unknown) => {
        if (mounted) {
          setErr(
            e instanceof Error ? e.message : 'Unable to load payment status.',
          );
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [bookingId, enabled]);

  if (!enabled) return null;

  if (loading && !payment) {
    return (
      <View
        style={{
          backgroundColor: '#FFFBEB',
          borderRadius: 16,
          padding: 16,
          marginBottom: 14,
          borderWidth: 1.5,
          borderColor: '#FDE68A',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <ActivityIndicator size="small" color="#202326" />
        <Text style={{ color: '#202326', fontWeight: '700' }}>
          Checking Wage Guarantee status…
        </Text>
      </View>
    );
  }

  if (!payment) {
    return err ? null : null;
  }

  const badge = STATE_COLORS[payment.state] ?? STATE_COLORS.PENDING!;
  const feePct = (payment.platformFeeBps / 100).toFixed(
    payment.platformFeeBps % 100 === 0 ? 0 : 1,
  );

  const handleCheckout = async () => {
    setPaying(true);
    try {
      const order = await initiateBookingCheckout(bookingId);
      Alert.alert(
        'UPI Order Created',
        `Order ${order.providerOrderId} for ${formatPaiseInr(order.amountPaise)} is ready. Complete UPI payment in Razorpay checkout.`,
      );
      await load();
      onConfirmed?.();
    } catch (e: unknown) {
      Alert.alert(
        'Payment Unavailable',
        e instanceof Error
          ? e.message
          : 'Could not start Razorpay UPI checkout right now.',
      );
    } finally {
      setPaying(false);
    }
  };

  return (
    <View
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 16,
        marginBottom: 14,
        borderWidth: 1.5,
        borderColor: badge.border,
        gap: 10,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
          🛡️ {t('wageProtected', 'Wage Protected Escrow')}
        </Text>
        <View
          style={{
            backgroundColor: badge.bg,
            borderColor: badge.border,
            borderWidth: 1,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
          }}
        >
          <Text
            style={{ fontSize: 11.5, fontWeight: '800', color: badge.text }}
          >
            {payment.state === 'PENDING_REFUND'
              ? t('pendingRefundRetry', badge.label)
              : payment.state === 'HELD'
                ? t('wageProtectedCompact', badge.label)
                : badge.label}
          </Text>
        </View>
      </View>

      {features.voiceUxEnabled && (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={
            speaking
              ? t('voiceStopAudio', 'Stop Audio')
              : t('voiceReadAloud', 'Listen')
          }
          onPress={() => {
            if (speaking) {
              stopSpeaking();
              setSpeaking(false);
              return;
            }
            setSpeaking(true);
            speakJobText(
              `${t('wageProtectedCompact', 'Wage Protected')}: ${formatPaiseInr(payment.netWorkerTotalPaise)}. ${t('autoReleaseHint', 'Releases automatically after confirmation.')}`,
              language,
              () => setSpeaking(false),
            );
          }}
          style={{
            minHeight: 46,
            borderRadius: 12,
            backgroundColor: speaking ? '#DC2626' : '#F8FAFC',
            borderWidth: 1.5,
            borderColor: speaking ? '#DC2626' : '#CBD5E1',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingHorizontal: 12,
          }}
        >
          <Ionicons
            name={speaking ? 'stop' : 'volume-high'}
            size={18}
            color={speaking ? '#FFFFFF' : '#202326'}
          />
          <Text
            style={{
              fontSize: 13,
              fontWeight: '800',
              color: speaking ? '#FFFFFF' : '#202326',
            }}
          >
            {speaking
              ? t('voiceStopAudio', 'Stop Audio')
              : `🔊 ${t('voiceReadAloud', 'Listen')}`}
          </Text>
        </AnimatedPressable>
      )}

      <View
        style={{
          backgroundColor: '#F8FAFC',
          borderRadius: 12,
          padding: 12,
          gap: 6,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: '#475569', fontSize: 13.5 }}>Agreed Wage</Text>
          <Text style={{ color: '#202326', fontWeight: '800', fontSize: 14 }}>
            {formatPaiseInr(payment.grossAmountPaise)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: '#475569', fontSize: 13.5 }}>
            {t('platformFeeLabel', 'Labourly Service Fee')} ({feePct}%
            {payment.isRepeatPair ? ' · Repeat Crew' : ''})
          </Text>
          <Text style={{ color: '#202326', fontWeight: '700', fontSize: 13.5 }}>
            {formatPaiseInr(payment.platformFeeTotalPaise)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: '#475569', fontSize: 13.5 }}>
            Worker Net Total
          </Text>
          <Text style={{ color: '#15803D', fontWeight: '800', fontSize: 14 }}>
            {formatPaiseInr(payment.netWorkerTotalPaise)}
          </Text>
        </View>

        {payment.fundedPaise > 0 && (
          <View
            style={{
              marginTop: 6,
              paddingTop: 6,
              borderTopWidth: 1,
              borderTopColor: '#E2E8F0',
              flexDirection: 'row',
              justifyContent: 'space-between',
            }}
          >
            <Text style={{ color: '#065F46', fontWeight: '700', fontSize: 13 }}>
              {t('heldInEscrow', 'Held in Escrow')}:{' '}
              {formatPaiseInr(payment.remainingHeldPaise)}
            </Text>
            <Text style={{ color: '#1E40AF', fontWeight: '700', fontSize: 13 }}>
              {t('releasedToWorker', 'Released')}:{' '}
              {formatPaiseInr(payment.releasedWorkerPaise)}
            </Text>
          </View>
        )}
      </View>

      <Text style={{ fontSize: 12.5, color: '#475569', lineHeight: 18 }}>
        {t(
          'autoReleaseHint',
          'Releases automatically after both confirm attendance or 24h post log.',
        )}
      </Text>

      {isCustomer && payment.state === 'PENDING' && (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={t('payViaUpi', 'Pay Safely via UPI')}
          disabled={paying}
          onPress={() => void handleCheckout()}
          style={{
            minHeight: 54,
            borderRadius: 14,
            backgroundColor: '#FFCC25',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 16,
          }}
        >
          <Text style={{ color: '#202326', fontSize: 16, fontWeight: '900' }}>
            {paying
              ? 'Opening UPI Checkout…'
              : `${t('payViaUpi', 'Pay Safely via UPI')} (${formatPaiseInr(payment.customerPayablePaise)})`}
          </Text>
        </AnimatedPressable>
      )}

      {payment.transfers.length > 0 && (
        <View style={{ gap: 6, marginTop: 4 }}>
          <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#202326' }}>
            Payout Releases ({payment.transfers.length})
          </Text>
          {payment.transfers.map((tr) => (
            <View
              key={tr.id}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                backgroundColor: '#ECFDF5',
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text
                style={{ fontSize: 12.5, fontWeight: '700', color: '#065F46' }}
              >
                ✓ {tr.triggerType.replace(/_/g, ' ')}
              </Text>
              <Text
                style={{ fontSize: 12.5, fontWeight: '800', color: '#065F46' }}
              >
                {formatPaiseInr(tr.netWorkerPaise)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
