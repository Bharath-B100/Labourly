import { useSession } from '../../../auth/session';
import { GlassBackdrop } from '../../../components/theme';
import { Action, AnimatedPressable } from '../../../components/ui';
import { FriendlyErrorBanner } from '../../../components/FriendlyErrorBanner';
import { BookingLifecycleControls } from '../../../components/BookingLifecycleControls';
import { BookingReviewCard } from '../../../components/BookingReviewCard';
import { BookingRescheduleCard } from '../../../components/BookingRescheduleCard';
import { BookingAttendanceCard } from '../../../components/BookingAttendanceCard';
import { BookingWageGuaranteeCard } from '../../../components/BookingWageGuaranteeCard';
import { BookingDisputeCard } from '../../../components/BookingDisputeCard';
import { formatRequirementLocation } from '../../../location/formatLocation';
import { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  Alert,
  TextInput,
  Linking,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusedResource } from '../../../hooks/useFocusedResource';
import { getBookingDetails, cancelBooking } from '../../../api/quotations';
import {
  getBookingCrewBreakdown,
  type BookingCrewBreakdownView,
} from '../../../api/teams';
import { formatPaiseInr } from '../../../api/payments';
import { useAppConfig } from '../../../hooks/useAppConfig';
import { useAppLanguage } from '../../../hooks/useAppLanguage';

const STATUS_COLOR: Record<string, string> = {
  PENDING: '#D97706',
  CONFIRMED: '#16A34A',
  IN_PROGRESS: '#2563EB',
  COMPLETED: '#202326',
  CANCELLED: '#DC2626',
};

const PRICING_LABEL: Record<string, string> = {
  FIXED_TOTAL: 'Fixed total',
  PER_DAY: 'Per day',
  PER_WORKER_PER_DAY: 'Per worker/day',
};

const QUICK_CANCEL_REASONS = [
  'Health / personal emergency',
  'Transport or travel problem',
  'Schedule date changed',
  'Work postponed by agreement',
];

function getProgressIndex(status: string): number {
  switch (status) {
    case 'PENDING':
      return 0;
    case 'CONFIRMED':
      return 1;
    case 'IN_PROGRESS':
      return 2;
    case 'COMPLETED':
      return 3;
    default:
      return 0;
  }
}

export default function BookingDetailsScreen() {
  const router = useRouter();
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const userId = useSession((state) => state.session?.userId);
  const { id } = useLocalSearchParams<{ id: string }>();
  const loader = useCallback(() => getBookingDetails(id), [id]);
  const {
    data: booking,
    loading,
    error,
    refresh: fetchDetails,
  } = useFocusedResource(loader);

  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [crewBreakdown, setCrewBreakdown] =
    useState<BookingCrewBreakdownView | null>(null);

  useEffect(() => {
    if (!features.crewLeadEnabled || !booking?.id || !booking.teamId) {
      return;
    }
    let mounted = true;
    void getBookingCrewBreakdown(booking.id)
      .then((res) => {
        if (mounted) setCrewBreakdown(res);
      })
      .catch(() => {
        if (mounted) setCrewBreakdown(null);
      });
    return () => {
      mounted = false;
    };
  }, [features.crewLeadEnabled, booking?.id, booking?.teamId]);
  const visibleCrewBreakdown =
    features.crewLeadEnabled &&
    booking?.teamId &&
    crewBreakdown?.bookingId === booking.id
      ? crewBreakdown
      : null;

  const locationDisplay = booking
    ? formatRequirementLocation(booking.city, booking.district, booking.state)
    : '';

  const handleOpenDirections = async () => {
    const hasCoords =
      typeof booking?.latitude === 'number' &&
      Number.isFinite(booking.latitude) &&
      typeof booking?.longitude === 'number' &&
      Number.isFinite(booking.longitude);

    let url = '';
    if (hasCoords) {
      url = `https://www.google.com/maps/dir/?api=1&destination=${booking!.latitude},${booking!.longitude}`;
    } else if (locationDisplay) {
      url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationDisplay)}`;
    } else {
      Alert.alert(
        'Location unavailable',
        'Ask the customer for the exact address or landmark in Chat.',
      );
      return;
    }

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        'Maps unavailable',
        'Could not open Google Maps on this device.',
      );
    }
  };

  const handleShareReceipt = async () => {
    if (!booking) return;
    const startText = new Date(booking.startsAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const endText = new Date(booking.endsAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const rateLabel =
      PRICING_LABEL[booking.pricingBasis] ?? booking.pricingBasis;
    const lines = [
      '🧾 Labourly — Agreed Job Receipt',
      `Job: ${booking.requirementTitle}`,
      `Worker: ${booking.workerName}`,
      `Agreed Wage: ₹${booking.amount} (${rateLabel})`,
      `Dates: ${startText} – ${endText}`,
      locationDisplay ? `Location: ${locationDisplay}` : null,
      `Status: ${booking.status}`,
      `Booking Ref: ${booking.id.slice(0, 8).toUpperCase()}`,
    ].filter((l): l is string => l !== null);

    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      // user cancelled or share unavailable
    }
  };

  const handleCallCounterparty = async (phone: string) => {
    const clean = phone.replace(/[^\d+]/g, '');
    if (!clean) return;
    try {
      await Linking.openURL(`tel:${clean}`);
    } catch {
      Alert.alert(
        'Phone unavailable',
        `Call ${clean} directly from your dialer.`,
      );
    }
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      Alert.alert('Required', 'Please provide a reason for cancellation');
      return;
    }
    Alert.alert(
      'Cancel Booking',
      'Are you sure you want to cancel this booking?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              setCancelling(true);
              await cancelBooking(id, cancelReason);
              Alert.alert('Cancelled', 'Booking has been cancelled.');
              void fetchDetails();
              setShowCancel(false);
            } catch (e: any) {
              Alert.alert('Error', e.message ?? 'Failed to cancel booking');
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  if (loading && !booking) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center">
        <ActivityIndicator size="large" color="#202326" />
      </SafeAreaView>
    );
  }

  if (error || !booking) {
    return (
      <SafeAreaView className="flex-1 bg-canvas justify-center p-6">
        <FriendlyErrorBanner
          error={error || 'Not found'}
          retryLabel="Retry booking"
          onRetry={() => void fetchDetails()}
        />
      </SafeAreaView>
    );
  }

  const color = STATUS_COLOR[booking.status] ?? '#202326';
  const starts = new Date(booking.startsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const ends = new Date(booking.endsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const progressIdx = getProgressIndex(booking.status);
  const progressSteps = [
    { icon: '📝', label: t('stepBooked', 'Booked') },
    { icon: '✅', label: t('stepConfirmed', 'Confirmed') },
    { icon: '🔨', label: t('stepWorking', 'Working') },
    { icon: '💰', label: t('stepDone', 'Completed') },
  ];

  return (
    <SafeAreaView
      className="flex-1 bg-canvas"
      style={{ flex: 1, width: '100%', backgroundColor: '#F8FAFC' }}
    >
      <GlassBackdrop />
      <View className="px-4 pt-4 pb-2 bg-surface border-b border-outline shadow-sm z-10 flex-row justify-between items-center">
        <Text className="text-xl font-bold text-ink">Booking Details</Text>
        <View
          style={{ backgroundColor: color + '22', borderColor: color }}
          className="px-2.5 py-1 rounded-full border"
        >
          <Text style={{ color }} className="text-xs font-bold">
            {booking.status}
          </Text>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth: 1040, alignSelf: 'center' }}>
          {/* Visual 4-Step Progress Tracker */}
          {booking.status !== 'CANCELLED' && (
            <View
              style={{
                backgroundColor: '#FFFFFF',
                borderColor: '#D1D5DB',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 14,
                marginBottom: 14,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                {progressSteps.map((step, idx) => {
                  const reached = idx <= progressIdx;
                  return (
                    <View
                      key={step.label}
                      style={{ flex: 1, alignItems: 'center', gap: 4 }}
                    >
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: reached ? '#FFCC25' : '#F3F4F6',
                          borderWidth: 2,
                          borderColor: reached ? '#202326' : '#CBD5E1',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 16 }}>{step.icon}</Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 11.5,
                          fontWeight: reached ? '800' : '600',
                          color: reached ? '#202326' : '#6B7280',
                        }}
                      >
                        {step.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          <BookingLifecycleControls
            bookingId={id}
            onChanged={() => void fetchDetails()}
          />
          <View
            className="bg-surface rounded-2xl border border-outline p-4 mb-4 shadow-sm"
            style={{ borderWidth: 1.5, borderColor: '#D1D5DB' }}
          >
            <Text className="text-muted text-xs font-semibold mb-1">
              REQUIREMENT
            </Text>
            <Text className="text-ink font-bold text-lg mb-4">
              {booking.requirementTitle}
            </Text>

            <Text className="text-muted text-xs font-semibold mb-1">
              WORKER
            </Text>
            <View className="flex-row items-center mb-4">
              <Ionicons
                name="person-circle-outline"
                size={24}
                color="#202326"
              />
              <Text className="text-ink font-semibold text-base ml-2">
                {booking.workerName}
              </Text>
            </View>

            <Text className="text-muted text-xs font-semibold mb-1">TERMS</Text>
            <View className="bg-tinted rounded-xl p-3 mb-4 flex-row items-center">
              <Ionicons name="cash-outline" size={24} color="#202326" />
              <View className="ml-3">
                <Text className="text-accent font-bold text-xl">
                  ₹{Number(booking.amount).toLocaleString('en-IN')}
                </Text>
                <Text className="text-accent text-sm">
                  {PRICING_LABEL[booking.pricingBasis] ?? booking.pricingBasis}
                </Text>
              </View>
            </View>

            <Text className="text-muted text-xs font-semibold mb-1">
              SCHEDULE
            </Text>
            <View className="bg-surface rounded-xl p-3 border border-outline flex-row items-center mb-4">
              <Ionicons name="calendar-outline" size={20} color="#202326" />
              <View className="ml-3">
                <Text className="text-ink font-semibold">
                  {starts} – {ends}
                </Text>
              </View>
            </View>

            {!!locationDisplay && (
              <>
                <Text className="text-muted text-xs font-semibold mb-1">
                  WORK LOCATION
                </Text>
                <View className="bg-surface rounded-xl p-3 border border-outline flex-row items-center">
                  <Ionicons name="location" size={20} color="#202326" />
                  <View className="ml-3 flex-1">
                    <Text className="text-ink font-semibold">
                      {locationDisplay}
                    </Text>
                  </View>
                </View>
              </>
            )}
          </View>

          {booking.status === 'COMPLETED' && (
            <BookingReviewCard
              bookingId={booking.id}
              revieweeName={
                booking.workerId === userId ? 'Customer' : booking.workerName
              }
            />
          )}

          {booking.status === 'CANCELLED' && (
            <View className="bg-surface rounded-2xl border border-outline/30 p-4 mb-4 gap-2">
              <Text className="text-ink font-bold text-lg">
                Booking cancelled
              </Text>
              <Text className="font-semibold text-ink">
                Cancellation reason
              </Text>
              <Text className="text-ink">
                {booking.cancelReason ||
                  'Reason unavailable for this older cancellation.'}
              </Text>
              <Text className="text-ink">
                Cancelled by:{' '}
                {booking.cancelledByRole === 'CUSTOMER'
                  ? 'Customer'
                  : booking.cancelledByRole === 'WORKER'
                    ? 'Worker'
                    : 'Unavailable'}
                {booking.cancelledByName ? ` (${booking.cancelledByName})` : ''}
              </Text>
              <Text className="text-ink">
                Cancelled at:{' '}
                {booking.cancelledAt
                  ? new Date(booking.cancelledAt).toLocaleString('en-IN')
                  : 'Unavailable'}
              </Text>
            </View>
          )}

          {booking.status !== 'CANCELLED' && (
            <View style={{ gap: 10, marginBottom: 14 }}>
              {/* One-Tap Confirmed Call Button (only when CONFIRMED or IN_PROGRESS) */}
              {(booking.status === 'CONFIRMED' ||
                booking.status === 'IN_PROGRESS') &&
                (() => {
                  const isWorkerViewer = booking.workerId === userId;
                  const phone = isWorkerViewer
                    ? booking.customerPhone
                    : booking.workerPhone;
                  if (!phone) return null;
                  const callLabel = isWorkerViewer
                    ? `📞 ${t('callCustomer', 'Call Customer')}${booking.customerName ? ` (${booking.customerName})` : ''}`
                    : `📞 ${t('callWorker', 'Call Worker')} (${booking.workerName})`;
                  return (
                    <AnimatedPressable
                      accessibilityRole="button"
                      accessibilityLabel={callLabel}
                      onPress={() => void handleCallCounterparty(phone)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        minHeight: 54,
                        borderRadius: 14,
                        backgroundColor: '#16A34A',
                        paddingHorizontal: 16,
                      }}
                    >
                      <Ionicons name="call" size={20} color="#FFFFFF" />
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontWeight: '800',
                          fontSize: 15.5,
                        }}
                      >
                        {callLabel}
                      </Text>
                    </AnimatedPressable>
                  );
                })()}

              {/* One-Tap Google Maps Directions */}
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Open Directions in Google Maps"
                onPress={() => void handleOpenDirections()}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  minHeight: 54,
                  borderRadius: 14,
                  backgroundColor: '#2563EB',
                  paddingHorizontal: 16,
                }}
              >
                <Ionicons name="navigate" size={20} color="#FFFFFF" />
                <Text
                  style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}
                >
                  🗺️ {t('openMaps', 'Open Directions in Google Maps')}
                </Text>
              </AnimatedPressable>

              <Action
                label={
                  booking.workerId === userId
                    ? booking.customerName
                      ? `Chat with ${booking.customerName}`
                      : 'Chat with customer'
                    : `Chat with ${booking.workerName}`
                }
                variant="primary"
                onPress={() =>
                  router.push({
                    pathname:
                      booking.workerId === userId
                        ? '/(worker)/chat'
                        : '/(customer)/chat',
                    params: { bookingId: booking.id },
                  })
                }
              />
            </View>
          )}

          {/* Phase 1: Wage Guarantee Escrow & UPI Payment Card (feature-flagged) */}
          <BookingWageGuaranteeCard
            bookingId={booking.id}
            isCustomer={booking.workerId !== userId}
            onConfirmed={() => void fetchDetails()}
          />

          {/* Phase 2: Disputes & Rework Guarantee Card (feature-flagged) */}
          <BookingDisputeCard
            bookingId={booking.id}
            bookingStatus={booking.status}
            isCustomer={booking.workerId !== userId}
            onUpdated={() => void fetchDetails()}
          />

          {/* Phase 5: Crew Team Roster & Transparent Wage Splits */}
          {visibleCrewBreakdown && visibleCrewBreakdown.members.length > 0 && (
            <View
              style={{
                backgroundColor: '#FFFFFF',
                borderColor: '#3B82F6',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 14,
                marginBottom: 14,
                gap: 8,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    fontSize: 15.5,
                    fontWeight: '800',
                    color: '#202326',
                  }}
                >
                  👷 {visibleCrewBreakdown.teamName}
                </Text>
                <Text
                  style={{ fontSize: 12, fontWeight: '800', color: '#1D4ED8' }}
                >
                  {visibleCrewBreakdown.members.length} members
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, color: '#475569' }}>
                {t('wageSplitLabel', 'Transparent Wage Split')} (visible to
                customer &amp; every crew member)
              </Text>
              {visibleCrewBreakdown.members.map((m) => (
                <View
                  key={m.workerId}
                  style={{
                    backgroundColor: '#F8FAFC',
                    borderColor: '#E2E8F0',
                    borderWidth: 1,
                    borderRadius: 10,
                    padding: 10,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '800',
                        color: '#202326',
                      }}
                    >
                      {m.workerName} ({m.roleLabel})
                    </Text>
                    <Text style={{ fontSize: 12, color: '#64748B' }}>
                      Share: {(m.splitBps / 100).toFixed(0)}% · Planned{' '}
                      {formatPaiseInr(m.plannedAmountPaise)} ·{' '}
                      {m.verifiedDaysCount} day(s)
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: '900',
                      color: '#065F46',
                    }}
                  >
                    {formatPaiseInr(m.releasedNetPaise)}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Mutual Booking Reschedule Flow */}
          {booking.status === 'CONFIRMED' && (
            <BookingRescheduleCard
              bookingId={booking.id}
              currentStartsAt={booking.startsAt}
              currentEndsAt={booking.endsAt}
              currentUserId={userId}
              onUpdated={(resultingBookingId) => {
                if (resultingBookingId) {
                  const isWorkerViewer = booking.workerId === userId;
                  router.replace(
                    isWorkerViewer
                      ? `/(worker)/booking/${resultingBookingId}`
                      : `/(customer)/booking/${resultingBookingId}`,
                  );
                } else {
                  void fetchDetails();
                }
              }}
            />
          )}

          {/* Daily Attendance / Work Log */}
          {(booking.status === 'CONFIRMED' ||
            booking.status === 'IN_PROGRESS' ||
            booking.status === 'COMPLETED') && (
            <BookingAttendanceCard
              bookingId={booking.id}
              currentUserId={userId}
              crewMembers={visibleCrewBreakdown?.members}
            />
          )}

          {/* Book Again shortcut for Customers on Completed Bookings */}
          {booking.status === 'COMPLETED' && booking.workerId !== userId && (
            <View style={{ marginBottom: 14 }}>
              <Action
                label={t('bookAgain', 'Book Again')}
                icon="repeat-outline"
                variant="secondary"
                onPress={() => router.push('/(customer)/post')}
              />
            </View>
          )}

          {/* Job Wage Receipt Share & Issue Report */}
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Share Job Receipt"
              onPress={() => void handleShareReceipt()}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#FFFBEB',
                borderWidth: 1.5,
                borderColor: '#FDE68A',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 10,
              }}
            >
              <Text
                style={{ color: '#92400E', fontWeight: '800', fontSize: 13.5 }}
              >
                🧾 {t('shareReceipt', 'Share Receipt')}
              </Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Report booking issue"
              onPress={() => router.push('/support')}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#F8FAFC',
                borderWidth: 1.5,
                borderColor: '#CBD5E1',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 10,
              }}
            >
              <Text
                style={{ color: '#334155', fontWeight: '700', fontSize: 13.5 }}
              >
                ⚠️ {t('reportIssue', 'Report Issue')}
              </Text>
            </AnimatedPressable>
          </View>

          {booking.status === 'CONFIRMED' && !showCancel && (
            <Action
              label="Cancel Booking"
              variant="danger"
              onPress={() => setShowCancel(true)}
            />
          )}

          {showCancel && (
            <View className="bg-surface rounded-2xl border border-outline/30 p-4 mb-6 shadow-sm">
              <Text className="text-ink font-bold text-base mb-2">
                Cancel Booking
              </Text>
              <Text className="text-muted text-sm mb-3">
                Tap a quick reason below or write your own reason:
              </Text>

              {/* Quick One-Tap Cancel Reason Chips */}
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                {QUICK_CANCEL_REASONS.map((reason) => {
                  const active = cancelReason === reason;
                  return (
                    <AnimatedPressable
                      key={reason}
                      accessibilityRole="button"
                      onPress={() => setCancelReason(reason)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderColor: active ? '#DC2626' : '#D1D5DB',
                        backgroundColor: active ? '#FEF2F2' : '#F8FAFC',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '700',
                          color: active ? '#991B1B' : '#202326',
                        }}
                      >
                        {reason}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </View>

              <TextInput
                placeholderTextColor="#202326"
                className="border border-outline rounded-xl px-3 py-2.5 text-ink mb-4 h-20"
                accessibilityLabel="Reason for cancellation"
                placeholder="Reason for cancellation..."
                multiline
                value={cancelReason}
                onChangeText={(text) => {
                  setCancelReason(text);
                }}
                textAlignVertical="top"
              />
              <View className="gap-3">
                <Action
                  label="Confirm Cancel"
                  variant="danger"
                  loading={cancelling}
                  onPress={handleCancel}
                />
                <Action
                  label="Back"
                  variant="secondary"
                  disabled={cancelling}
                  onPress={() => setShowCancel(false)}
                />
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
