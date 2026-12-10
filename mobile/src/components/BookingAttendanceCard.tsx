import { AnimatedPressable } from './ui';
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  confirmBookingAttendance,
  listBookingAttendance,
  markBookingAttendance,
  type AttendanceLogView,
} from '../api/bookingExtras';
import type { CrewBookingSplitMemberView } from '../api/teams';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { speakJobText, stopSpeaking } from '../utils/speech';

export function BookingAttendanceCard({
  bookingId,
  currentUserId,
  crewMembers,
}: {
  bookingId: string;
  currentUserId?: string | null;
  crewMembers?: CrewBookingSplitMemberView[];
}) {
  const { features } = useAppConfig();
  const { language, t } = useAppLanguage();
  const [expanded, setExpanded] = useState(false);
  const [logs, setLogs] = useState<AttendanceLogView[]>([]);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const isCrew = (crewMembers?.length ?? 0) > 1;
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | undefined>(
    undefined,
  );

  const defaultWorkerId =
    isCrew && crewMembers && crewMembers.length > 0
      ? (crewMembers.find((m) => m.workerId === currentUserId)?.workerId ??
        crewMembers[0]?.workerId)
      : undefined;
  const activeWorkerId =
    selectedWorkerId &&
    crewMembers?.some((m) => m.workerId === selectedWorkerId)
      ? selectedWorkerId
      : defaultWorkerId;

  const load = async () => {
    try {
      const items = await listBookingAttendance(bookingId);
      setLogs(items);
    } catch {
      // keep silent
    }
  };

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) void load();
  };

  const handleMarkToday = async (status: 'PRESENT' | 'HALF_DAY') => {
    setBusy(true);
    try {
      const updated = await markBookingAttendance(bookingId, {
        status,
        workerId: isCrew ? activeWorkerId : undefined,
      });
      setLogs(updated);
    } catch (err: unknown) {
      Alert.alert(
        'Could not log attendance',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (logId: string) => {
    setBusy(true);
    try {
      const updated = await confirmBookingAttendance(bookingId, logId);
      setLogs(updated);
    } catch (err: unknown) {
      Alert.alert(
        'Could not confirm day',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const fullDays = logs.filter((l) => l.status === 'PRESENT').length;
  const halfDays = logs.filter((l) => l.status === 'HALF_DAY').length;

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
        accessibilityLabel="Open daily attendance log"
        onPress={handleToggle}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: '800', color: '#202326' }}>
          📋 {t('dailyAttendance', 'Daily Work Attendance Log')}
        </Text>
        <Text style={{ fontSize: 13, fontWeight: '700', color: '#15803D' }}>
          {expanded ? 'Hide ▲' : 'Open ▼'}
        </Text>
      </AnimatedPressable>

      {expanded && (
        <View style={{ gap: 10 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#374151' }}>
            Logged so far: {fullDays} full day(s), {halfDays} half day(s)
          </Text>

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
                  `${t('dailyAttendance', 'Daily Work Attendance Log')}: ${fullDays} full, ${halfDays} half. ${t('confirmTodayWorkBtn', "Confirm Today's Work")}`,
                  language,
                  () => setSpeaking(false),
                );
              }}
              style={{
                minHeight: 44,
                borderRadius: 10,
                backgroundColor: speaking ? '#DC2626' : '#FFFBEB',
                borderWidth: 1,
                borderColor: speaking ? '#DC2626' : '#F59E0B',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingHorizontal: 10,
              }}
            >
              <Ionicons
                name={speaking ? 'stop' : 'volume-high'}
                size={16}
                color={speaking ? '#FFFFFF' : '#202326'}
              />
              <Text
                style={{
                  fontSize: 12.5,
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

          {isCrew && crewMembers && (
            <View style={{ gap: 6 }}>
              <Text
                style={{ fontSize: 12.5, fontWeight: '700', color: '#202326' }}
              >
                👷 {t('markCrewAttendance', 'Select Crew Member')}:
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {crewMembers.map((cm) => {
                  const active = activeWorkerId === cm.workerId;
                  return (
                    <AnimatedPressable
                      key={cm.workerId}
                      accessibilityRole="button"
                      onPress={() => setSelectedWorkerId(cm.workerId)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                        borderWidth: 1.5,
                        borderColor: active ? '#202326' : '#CBD5E1',
                        backgroundColor: active ? '#FFCC25' : '#F8FAFC',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: '800',
                          color: '#202326',
                        }}
                      >
                        {cm.workerName} ({(cm.splitBps / 100).toFixed(0)}%)
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Mark today full day present"
              disabled={busy}
              onPress={() => void handleMarkToday('PRESENT')}
              style={{
                flex: 1,
                minHeight: 46,
                borderRadius: 12,
                backgroundColor: '#16A34A',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 8,
              }}
            >
              <Text
                style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 }}
              >
                ✅ Full Day Today
              </Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Mark today half day"
              disabled={busy}
              onPress={() => void handleMarkToday('HALF_DAY')}
              style={{
                flex: 1,
                minHeight: 46,
                borderRadius: 12,
                backgroundColor: '#FFCC25',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 8,
              }}
            >
              <Text
                style={{ color: '#202326', fontWeight: '800', fontSize: 13.5 }}
              >
                🌗 Half Day Today
              </Text>
            </AnimatedPressable>
          </View>

          {logs.map((item) => {
            const canConfirm =
              !item.confirmedBy &&
              currentUserId &&
              item.markedBy !== currentUserId;
            return (
              <View
                key={item.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: '#F9FAFB',
                  borderRadius: 10,
                  padding: 10,
                  borderWidth: 1,
                  borderColor: '#E5E7EB',
                  gap: 8,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: '700',
                      color: '#202326',
                    }}
                  >
                    {item.workDate}
                    {item.workerName ? ` · ${item.workerName}` : ''} ·{' '}
                    {item.status === 'PRESENT'
                      ? 'Full Day'
                      : item.status === 'HALF_DAY'
                        ? 'Half Day'
                        : 'Absent'}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#64748B' }}>
                    Marked by {item.markedByName}
                    {item.confirmedBy ? ' · ✓ Confirmed' : ' · Pending confirm'}
                  </Text>
                </View>
                {canConfirm && (
                  <AnimatedPressable
                    disabled={busy}
                    onPress={() => void handleConfirm(item.id)}
                    style={{
                      backgroundColor: '#202326',
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                    }}
                  >
                    <Text
                      style={{
                        color: '#FFFFFF',
                        fontWeight: '700',
                        fontSize: 12,
                      }}
                    >
                      Confirm
                    </Text>
                  </AnimatedPressable>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
