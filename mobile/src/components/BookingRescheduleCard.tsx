import { AnimatedPressable } from './ui';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import {
  listRescheduleRequests,
  proposeBookingReschedule,
  respondBookingReschedule,
  type RescheduleRequestView,
} from '../api/bookingExtras';
import { useAppLanguage } from '../hooks/useAppLanguage';

const SHIFT_OPTIONS = [
  { label: '+1 Day', days: 1 },
  { label: '+2 Days', days: 2 },
  { label: '+3 Days', days: 3 },
  { label: '+7 Days', days: 7 },
];

const QUICK_REASONS = [
  'Rain / weather delay',
  'Materials arriving late',
  'Personal / family reason',
];

export function BookingRescheduleCard({
  bookingId,
  currentStartsAt,
  currentEndsAt,
  currentUserId,
  onUpdated,
}: {
  bookingId: string;
  currentStartsAt: string;
  currentEndsAt: string;
  currentUserId?: string | null;
  onUpdated?: (resultingBookingId?: string | null) => void;
}) {
  const { t } = useAppLanguage();
  const [expanded, setExpanded] = useState(false);
  const [requests, setRequests] = useState<RescheduleRequestView[]>([]);
  const [loading, setLoading] = useState(false);
  const [shiftDays, setShiftDays] = useState(1);
  const [reason, setReason] = useState(QUICK_REASONS[0]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const items = await listRescheduleRequests(bookingId);
      setRequests(items);
    } catch {
      // keep silent
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) void load();
  };

  const handlePropose = async () => {
    setBusy(true);
    try {
      const startMs = new Date(currentStartsAt).getTime();
      const endMs = new Date(currentEndsAt).getTime();
      const deltaMs = shiftDays * 24 * 60 * 60 * 1000;
      await proposeBookingReschedule(bookingId, {
        proposedStartsAt: new Date(startMs + deltaMs).toISOString(),
        proposedEndsAt: new Date(endMs + deltaMs).toISOString(),
        reason,
      });
      await load();
      Alert.alert(
        'Reschedule Sent',
        `Proposed moving the job by +${shiftDays} day(s). Waiting for the other party to confirm.`,
      );
    } catch (err: unknown) {
      Alert.alert(
        'Could not request reschedule',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (
    requestId: string,
    decision: 'ACCEPTED' | 'REJECTED',
  ) => {
    setBusy(true);
    try {
      const updated = await respondBookingReschedule(
        bookingId,
        requestId,
        decision,
      );
      await load();
      if (decision === 'ACCEPTED' && updated.resultingBookingId) {
        Alert.alert(
          'New Dates Confirmed',
          'A linked booking with the rescheduled dates has been created.',
        );
      }
      onUpdated?.(updated.resultingBookingId);
    } catch (err: unknown) {
      Alert.alert(
        'Could not respond',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        backgroundColor: '#FFFFFF',
        borderColor: '#D1D5DB',
        borderWidth: 1.5,
        borderRadius: 14,
        padding: 14,
        marginBottom: 14,
        gap: 10,
      }}
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Request or view booking reschedule"
        onPress={handleToggle}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: '800', color: '#202326' }}>
          📅 {t('rescheduleJob', 'Change / Reschedule Date')}
        </Text>
        <Text style={{ fontSize: 13, fontWeight: '700', color: '#B45309' }}>
          {expanded ? 'Hide ▲' : 'Open ▼'}
        </Text>
      </AnimatedPressable>

      {expanded && (
        <View style={{ gap: 10 }}>
          {loading ? (
            <Text style={{ fontSize: 13, color: '#64748B' }}>
              Loading date requests...
            </Text>
          ) : null}

          {requests.map((req) => {
            const canRespond =
              req.status === 'PENDING' &&
              currentUserId &&
              req.requestedBy !== currentUserId;
            return (
              <View
                key={req.id}
                style={{
                  backgroundColor: '#FFFBEB',
                  borderColor: '#FDE68A',
                  borderWidth: 1,
                  borderRadius: 12,
                  padding: 10,
                  gap: 6,
                }}
              >
                <Text
                  style={{ fontSize: 13, fontWeight: '700', color: '#202326' }}
                >
                  {req.requestedByName} proposed{' '}
                  {new Date(req.proposedStartsAt).toLocaleDateString('en-IN')} –{' '}
                  {new Date(req.proposedEndsAt).toLocaleDateString('en-IN')} (
                  {req.status})
                </Text>
                {req.reason ? (
                  <Text style={{ fontSize: 12.5, color: '#4B5563' }}>
                    Reason: {req.reason}
                  </Text>
                ) : null}
                {canRespond && (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <AnimatedPressable
                      disabled={busy}
                      onPress={() => void handleRespond(req.id, 'ACCEPTED')}
                      style={{
                        flex: 1,
                        backgroundColor: '#16A34A',
                        paddingVertical: 8,
                        borderRadius: 8,
                        alignItems: 'center',
                      }}
                    >
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontWeight: '800',
                          fontSize: 13,
                        }}
                      >
                        ✓ Accept New Date
                      </Text>
                    </AnimatedPressable>
                    <AnimatedPressable
                      disabled={busy}
                      onPress={() => void handleRespond(req.id, 'REJECTED')}
                      style={{
                        flex: 1,
                        backgroundColor: '#DC2626',
                        paddingVertical: 8,
                        borderRadius: 8,
                        alignItems: 'center',
                      }}
                    >
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontWeight: '800',
                          fontSize: 13,
                        }}
                      >
                        ✕ Decline
                      </Text>
                    </AnimatedPressable>
                  </View>
                )}
              </View>
            );
          })}

          <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#374151' }}>
            Shift job start &amp; end date by:
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SHIFT_OPTIONS.map((opt) => (
              <AnimatedPressable
                key={opt.days}
                onPress={() => setShiftDays(opt.days)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 10,
                  borderWidth: 1.5,
                  borderColor: shiftDays === opt.days ? '#202326' : '#D1D5DB',
                  backgroundColor:
                    shiftDays === opt.days ? '#FFCC25' : '#F8FAFC',
                }}
              >
                <Text
                  style={{ fontSize: 13, fontWeight: '800', color: '#202326' }}
                >
                  {opt.label}
                </Text>
              </AnimatedPressable>
            ))}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {QUICK_REASONS.map((r) => (
              <AnimatedPressable
                key={r}
                onPress={() => setReason(r)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: reason === r ? '#B45309' : '#E5E7EB',
                  backgroundColor: reason === r ? '#FEF3C7' : '#FFFFFF',
                }}
              >
                <Text style={{ fontSize: 12, color: '#202326' }}>{r}</Text>
              </AnimatedPressable>
            ))}
          </View>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Send reschedule request"
            disabled={busy}
            onPress={() => void handlePropose()}
            style={{
              minHeight: 46,
              borderRadius: 12,
              backgroundColor: '#202326',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: busy ? 0.6 : 1,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>
              {busy ? 'Sending...' : `Send +${shiftDays} Day Request`}
            </Text>
          </AnimatedPressable>
        </View>
      )}
    </View>
  );
}
