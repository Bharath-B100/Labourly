import { GlassBackdrop } from '../../../components/theme';
import {
  Action,
  KeyboardAvoidView,
  AnimatedPressable,
} from '../../../components/ui';
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Alert,
  Image,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { apiJson } from '../../../api/client';
import { useSession } from '../../../auth/session';
import { RequirementView } from '../../../api/marketplace';
import {
  submitQuote,
  getMyQuotes,
  withdrawQuote,
  editQuote,
} from '../../../api/quotations';
import { formatRequirementLocation } from '../../../location/formatLocation';
import { getDefaultWorkerAvatar } from '../../../assets/defaultAvatars';
import { useAppConfig } from '../../../hooks/useAppConfig';
import { useAppLanguage } from '../../../hooks/useAppLanguage';
import { speakJobText, stopSpeaking } from '../../../utils/speech';
import { getMyTeams, type TeamView } from '../../../api/teams';

const PRICING_OPTIONS = [
  {
    value: 'PER_DAY',
    label: 'Per Day',
    icon: '☀️',
    subKey: 'perDaySubtitle' as const,
  },
  {
    value: 'FIXED_TOTAL',
    label: 'Fixed Total',
    icon: '📦',
    subKey: 'fixedTotalSubtitle' as const,
  },
  {
    value: 'PER_WORKER_PER_DAY',
    label: 'Per Worker / Day',
    icon: '👥',
    subKey: 'perWorkerPerDay' as const,
  },
] as const;

const WAGE_PRESETS = [600, 750, 900, 1200, 2500];

type PricingBasis = 'FIXED_TOTAL' | 'PER_DAY' | 'PER_WORKER_PER_DAY';

export default function OpportunityDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const isBrowseOnlyWorker = useSession(
    (s) =>
      s.session?.onboardingState === 'IN_PROGRESS' &&
      s.session?.onboardingStep === 'BROWSE_READY',
  );
  const { features } = useAppConfig();
  const { language, t } = useAppLanguage();
  const [requirement, setRequirement] = useState<RequirementView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Crew Lead (Mestri) bid state
  const [leadTeams, setLeadTeams] = useState<TeamView[]>([]);
  const [bidAsCrew, setBidAsCrew] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [crewSplits, setCrewSplits] = useState<Record<string, number>>({});

  // existing quote for this requirement (if any)
  const [myQuoteId, setMyQuoteId] = useState<string | null>(null);
  const [myQuoteStatus, setMyQuoteStatus] = useState<string | null>(null);

  // form state
  const [amount, setAmount] = useState('');
  const [pricing, setPricing] = useState<PricingBasis>('PER_DAY');
  const [durationDays, setDurationDays] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkedAt, setCheckedAt] = useState(() => Date.now());

  // villager-friendly audio & voice note state
  const [readingAloud, setReadingAloud] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [attachedVoiceSeconds, setAttachedVoiceSeconds] = useState<
    number | null
  >(null);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isRecordingVoice) {
      interval = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecordingVoice]);

  useEffect(() => {
    let mounted = true;
    const fetchData = async () => {
      try {
        if (mounted) setLoading(true);
        const [req, myQuotes] = await Promise.all([
          apiJson<RequirementView>(`/api/v1/requirements/${id}`),
          getMyQuotes(),
        ]);
        if (mounted) {
          setRequirement(req);
          setCheckedAt(Date.now());
        }
        const existing = myQuotes.find((q) => q.requirementId === id);
        if (existing) {
          if (mounted) {
            setMyQuoteId(existing.status === 'WITHDRAWN' ? null : existing.id);
            setMyQuoteStatus(existing.status);
            setAmount(String(existing.amount));
            setPricing(existing.pricingBasis as PricingBasis);
            setDurationDays(String(existing.durationDays));
            setNote(existing.workerNote ?? '');
          }
        } else {
          // Pre-fill start date from requirement
          if (req.startsAt && mounted) {
            const days = Math.max(
              1,
              Math.round(
                (new Date(req.endsAt).getTime() -
                  new Date(req.startsAt).getTime()) /
                  86400000,
              ),
            );
            setDurationDays(String(days));
          }
        }
      } catch (e: any) {
        if (mounted) setError(e.message || 'Failed to load details');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    fetchData();
    return () => {
      mounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (!features.crewLeadEnabled) {
      return;
    }
    let mounted = true;
    void getMyTeams()
      .then((ov) => {
        if (!mounted) return;
        const eligible = ov.leadTeams.filter((tm) => tm.activeMemberCount >= 2);
        setLeadTeams(eligible);
        const first = eligible[0];
        if (first) {
          setSelectedTeamId((prev) => prev ?? first.id);
          const initSplits: Record<string, number> = {};
          for (const m of first.members) {
            if (m.status === 'ACTIVE') {
              initSplits[m.workerId] =
                m.defaultSplitBps ??
                Math.floor(10_000 / first.activeMemberCount);
            }
          }
          setCrewSplits((prev) =>
            Object.keys(prev).length > 0 ? prev : initSplits,
          );
        }
      })
      .catch(() => {
        if (mounted) setLeadTeams([]);
      });
    return () => {
      mounted = false;
    };
  }, [features.crewLeadEnabled]);

  const visibleLeadTeams = features.crewLeadEnabled ? leadTeams : [];

  const quoteBlockReason = (now: number) => {
    if (!requirement)
      return 'Job details are unavailable. Please reopen this job.';
    if (requirement.status !== 'OPEN')
      return 'This job is no longer open for quotations.';
    const start = Date.parse(requirement.startsAt);
    if (!Number.isFinite(start) || start <= now) {
      return 'The scheduled start time has passed or is unavailable. The customer needs to publish a new requirement with future dates before you can quote for this work.';
    }
    return '';
  };

  const adjustAmount = (delta: number) => {
    const current = Number(amount) || 0;
    const next = Math.max(50, current + delta);
    setAmount(String(next));
  };

  const handleToggleVoiceRecord = () => {
    if (isRecordingVoice) {
      const recorded = Math.max(1, recordingSeconds);
      setIsRecordingVoice(false);
      setAttachedVoiceSeconds(recorded);
      setRecordingSeconds(0);
    } else {
      setRecordingSeconds(0);
      setIsRecordingVoice(true);
    }
  };

  const appendQuickPhrase = (phrase: string) => {
    setNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return phrase;
      if (trimmed.includes(phrase)) return trimmed;
      return `${trimmed}\n${phrase}`;
    });
  };

  const handleSubmit = async () => {
    if (isBrowseOnlyWorker) {
      Alert.alert(
        'Complete Worker Profile First',
        'Add your trade, skills & work location before submitting a quotation.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Complete Profile',
            onPress: () => router.push('/complete-profile'),
          },
        ],
      );
      return;
    }
    const now = Date.now();
    setCheckedAt(now);
    const blocked = quoteBlockReason(now);
    if (blocked) {
      Alert.alert('Quotation unavailable', blocked);
      return;
    }
    const amt = Number(amount);
    const days = Number(durationDays);
    if (
      !/^\d+(\.\d{1,2})?$/.test(amount.trim()) ||
      !Number.isFinite(amt) ||
      amt <= 0 ||
      amt > 9999999999.99
    ) {
      Alert.alert('Validation', 'Enter a valid amount');
      return;
    }
    if (
      !/^\d+$/.test(durationDays.trim()) ||
      !Number.isInteger(days) ||
      days <= 0 ||
      days > 3650
    ) {
      Alert.alert('Validation', 'Enter a valid duration in days');
      return;
    }
    setSubmitting(true);
    try {
      const voiceTag =
        attachedVoiceSeconds !== null
          ? `[🎙️ Voice Note Attached · 0:${String(attachedVoiceSeconds).padStart(2, '0')}s]`
          : '';
      const combinedNote = [note.trim(), voiceTag].filter(Boolean).join('\n');

      const selectedTeam =
        bidAsCrew && selectedTeamId
          ? (visibleLeadTeams.find((tm) => tm.id === selectedTeamId) ?? null)
          : null;
      let memberSplitsPayload:
        { workerId: string; splitBps: number; roleLabel: string }[] | undefined;
      if (selectedTeam) {
        const activeMembers = selectedTeam.members.filter(
          (m) => m.status === 'ACTIVE',
        );
        memberSplitsPayload = activeMembers.map((m) => ({
          workerId: m.workerId,
          splitBps: crewSplits[m.workerId] ?? m.defaultSplitBps ?? 0,
          roleLabel: m.roleLabel,
        }));
        const totalBps = memberSplitsPayload.reduce(
          (acc, s) => acc + s.splitBps,
          0,
        );
        if (totalBps !== 10_000) {
          setSubmitting(false);
          Alert.alert(
            'Splits Must Sum to 100%',
            `Current total is ${(totalBps / 100).toFixed(0)}%. Adjust crew member percentages to equal 100%.`,
          );
          return;
        }
      }

      const payload = {
        amount: amt,
        pricingBasis: pricing,
        startsAt: requirement!.startsAt,
        durationDays: days,
        workerNote: combinedNote || undefined,
        teamId: selectedTeam?.id,
        memberSplits: memberSplitsPayload,
      };

      if (myQuoteId) {
        await editQuote(myQuoteId, payload);
      } else {
        await submitQuote(id, payload);
      }
      setSubmitting(false);
      if (myQuoteId) {
        Alert.alert(
          '✅ Quote Updated',
          'Your quote has been updated successfully.',
        );
      } else {
        Alert.alert(
          '✅ Quote Sent',
          'Your quote has been submitted successfully.',
        );
      }
      router.back();
    } catch (e: any) {
      setSubmitting(false);
      Alert.alert('Error', e.message ?? 'Failed to submit quote');
    }
  };

  const handleWithdraw = () => {
    if (!myQuoteId) return;
    Alert.alert('Withdraw Quote', 'Remove your quote for this job?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          setSubmitting(true);
          try {
            await withdrawQuote(myQuoteId);
            setSubmitting(false);
            setMyQuoteId(null);
            setMyQuoteStatus(null);
            Alert.alert('Withdrawn', 'Your quote has been withdrawn.');
            router.back();
          } catch (e: any) {
            setSubmitting(false);
            Alert.alert('Error', e.message ?? 'Failed to withdraw');
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center">
        <ActivityIndicator size="large" color="#202326" />
      </SafeAreaView>
    );
  }

  if (error || !requirement) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center p-6">
        <Text className="text-ink text-center">{error || 'Not found'}</Text>
      </SafeAreaView>
    );
  }

  const starts = new Date(requirement.startsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const ends = new Date(requirement.endsAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const locationDisplay = formatRequirementLocation(
    requirement.city,
    requirement.district,
    requirement.state,
  );

  const spokenSummary =
    language === 'ta'
      ? `${requirement.title}. ${requirement.trade} வேலை. இடம்: ${locationDisplay}. தேவைப்படும் ஆட்கள்: ${requirement.workerCount}. விவரம்: ${requirement.description || 'நேரடி வேலை'}.`
      : language === 'kn'
        ? `${requirement.title}. ${requirement.trade} ಕೆಲಸ. ಸ್ಥಳ: ${locationDisplay}. ಕಾರ್ಮಿಕರು: ${requirement.workerCount}. ವಿವರ: ${requirement.description || ''}.`
        : language === 'hi'
          ? `${requirement.title}. ${requirement.trade} काम। स्थान: ${locationDisplay}। श्रमिक: ${requirement.workerCount}। विवरण: ${requirement.description || ''}।`
          : `${requirement.title}. ${requirement.trade} job at ${locationDisplay}. ${requirement.workerCount} worker(s) needed from ${starts} to ${ends}. ${requirement.description || ''}`;

  const handleToggleListen = () => {
    const next = !readingAloud;
    setReadingAloud(next);
    if (next) {
      speakJobText(spokenSummary, language, () => setReadingAloud(false));
    } else {
      stopSpeaking();
    }
  };

  const blockedReason = quoteBlockReason(checkedAt);

  const alreadyActioned =
    myQuoteStatus &&
    myQuoteStatus !== 'SUBMITTED' &&
    myQuoteStatus !== 'WITHDRAWN';

  const quickChips = [
    t('toolsReadyChip', '🛠️ All tools ready'),
    t('helperChip', '👥 Coming with helper'),
    t('earlyMorningChip', '⏰ Will arrive at 8:00 AM'),
    t('siteInspectionChip', '🪵 Ready to inspect site & begin'),
  ];

  return (
    <SafeAreaView
      className="flex-1 bg-canvas"
      style={{ flex: 1, width: '100%', backgroundColor: '#F8FAFC' }}
    >
      <GlassBackdrop />
      <View className="px-4 pt-4 pb-3 bg-surface border-b border-outline shadow-sm z-10 flex-row items-center justify-between">
        <Text className="text-xl font-bold text-ink">Job Details</Text>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Listen to job details"
          onPress={handleToggleListen}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: readingAloud ? '#16A34A' : '#202326',
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 20,
            minHeight: 40,
          }}
        >
          <Ionicons
            name={readingAloud ? 'stop-circle' : 'volume-high'}
            size={18}
            color="#FFFFFF"
          />
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>
            {readingAloud
              ? language === 'ta'
                ? 'நிறுத்து'
                : 'Stop'
              : t('listenToJob', 'Listen to Job')}
          </Text>
        </AnimatedPressable>
      </View>

      <KeyboardAvoidView>
        <ScrollView className="flex-1 p-4" keyboardShouldPersistTaps="handled">
          {/* Spoken Audio Readout Card */}
          {readingAloud && (
            <View
              style={{
                backgroundColor: '#FEF9C3',
                borderWidth: 2,
                borderColor: '#EAB308',
                borderRadius: 16,
                padding: 14,
                marginBottom: 14,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Ionicons name="radio" size={24} color="#854D0E" />
              <Text
                style={{
                  flex: 1,
                  color: '#202326',
                  fontSize: 15,
                  fontWeight: '700',
                  lineHeight: 22,
                }}
              >
                {spokenSummary}
              </Text>
            </View>
          )}

          {/* Visual Work Site & Requirement Card */}
          <View
            className="bg-surface rounded-2xl border border-outline p-4 mb-4 shadow-sm"
            style={{ borderWidth: 1.5, borderColor: '#D1D5DB' }}
          >
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
              <Image
                source={getDefaultWorkerAvatar(requirement.trade)}
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 16,
                  borderWidth: 2,
                  borderColor: '#FFCC25',
                  backgroundColor: '#F3F4F6',
                }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  className="text-ink font-bold text-lg mb-1"
                  style={{ fontSize: 19, fontWeight: '800', color: '#202326' }}
                >
                  {requirement.title}
                </Text>
                <Text
                  className="text-accent text-sm font-medium"
                  style={{ fontSize: 15, fontWeight: '700', color: '#202326' }}
                >
                  {requirement.trade}
                </Text>
              </View>
            </View>

            {requirement.description ? (
              <Text
                className="text-muted mb-4"
                style={{ fontSize: 15, color: '#202326', lineHeight: 22 }}
              >
                {requirement.description}
              </Text>
            ) : null}

            <View className="gap-2">
              <View className="flex-row items-center">
                <Ionicons name="location" size={18} color="#202326" />
                <Text
                  className="text-muted text-sm ml-2"
                  style={{ fontSize: 15, fontWeight: '700', color: '#202326' }}
                >
                  {locationDisplay}
                </Text>
              </View>
              <View className="flex-row items-center">
                <Ionicons name="people" size={18} color="#202326" />
                <Text
                  className="text-muted text-sm ml-2"
                  style={{ fontSize: 15, fontWeight: '600', color: '#202326' }}
                >
                  {requirement.workerCount} workers
                </Text>
              </View>
              <View className="flex-row items-center">
                <Ionicons name="calendar" size={18} color="#202326" />
                <Text
                  className="text-muted text-sm ml-2"
                  style={{ fontSize: 15, fontWeight: '600', color: '#202326' }}
                >
                  {starts} – {ends}
                </Text>
              </View>
            </View>
          </View>

          {/* Clear notice that payment is not handled by the app yet */}
          <View
            style={{
              backgroundColor: '#FFFBEB',
              borderColor: '#F59E0B',
              borderWidth: 1.5,
              borderRadius: 16,
              padding: 14,
              marginBottom: 16,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: '#FEF3C7',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons
                name="information-circle-outline"
                size={24}
                color="#B45309"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: '#92400E',
                  fontWeight: '800',
                  fontSize: 14,
                  marginBottom: 2,
                }}
              >
                {t(
                  'paymentUnavailable',
                  'Payment handling is not available in Labourly yet',
                )}
              </Text>
              <Text
                style={{ color: '#78350F', fontSize: 12.5, lineHeight: 18 }}
              >
                {language === 'ta'
                  ? 'உங்கள் கூலி விவரம் முன்பதிவில் சேமிக்கப்படும். Labourly இன்னும் பணம் செலுத்தவோ பாதுகாப்பு அளிக்கவோ இல்லை.'
                  : 'Your quoted rate is saved with the booking. Labourly does not process or protect payments yet.'}
              </Text>
            </View>
          </View>

          {/* Quote status banner */}
          {myQuoteStatus && myQuoteStatus !== 'WITHDRAWN' && (
            <View
              className={`rounded-xl p-3 mb-4 border ${
                myQuoteStatus === 'ACCEPTED'
                  ? 'bg-tinted/10 border-outline/30'
                  : myQuoteStatus === 'REJECTED'
                    ? 'bg-tinted/10 border-outline/30'
                    : 'bg-tinted border-outline'
              }`}
            >
              <Text
                className={`font-semibold text-center ${
                  myQuoteStatus === 'ACCEPTED'
                    ? 'text-ink'
                    : myQuoteStatus === 'REJECTED'
                      ? 'text-ink'
                      : 'text-accent'
                }`}
              >
                {myQuoteStatus === 'ACCEPTED'
                  ? '✅ Your quote was accepted! Check My Bookings.'
                  : myQuoteStatus === 'REJECTED'
                    ? '❌ Your quote was rejected.'
                    : '⏳ Quote submitted — awaiting customer decision.'}
              </Text>
            </View>
          )}

          {!alreadyActioned && blockedReason ? (
            <View className="bg-surface rounded-xl border border-outline p-4 mb-4">
              <Text
                accessibilityRole="header"
                className="text-ink font-bold text-lg mb-2"
              >
                {requirement.status === 'OPEN'
                  ? 'Job dates need updating'
                  : 'Quotations closed'}
              </Text>
              <Text accessibilityRole="alert" className="text-ink mb-4">
                {blockedReason}
              </Text>
              <Action
                label="Back to jobs"
                variant="secondary"
                onPress={() => router.back()}
              />
              {myQuoteId && myQuoteStatus === 'SUBMITTED' && (
                <Action
                  label="Withdraw"
                  variant="danger"
                  disabled={submitting}
                  onPress={handleWithdraw}
                />
              )}
            </View>
          ) : null}

          {/* Quote form (only when the job can receive a future quotation) */}
          {!alreadyActioned && !blockedReason && (
            <View
              className="bg-surface rounded-2xl border border-outline p-4 shadow-sm mb-8"
              style={{ borderWidth: 1.5, borderColor: '#D1D5DB' }}
            >
              <Text
                className="text-ink font-bold text-base mb-4"
                style={{ fontSize: 18, fontWeight: '800' }}
              >
                {myQuoteId ? 'Your Quote' : 'Submit Your Quote'}
              </Text>

              {visibleLeadTeams.length > 0 && (
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderColor: '#93C5FD',
                    borderWidth: 1.5,
                    borderRadius: 14,
                    padding: 12,
                    marginBottom: 16,
                    gap: 10,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: '800',
                      color: '#1E3A8A',
                    }}
                  >
                    👷 {t('crewBidToggle', 'Bid as Crew Team')}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <AnimatedPressable
                      accessibilityRole="button"
                      onPress={() => setBidAsCrew(false)}
                      style={{
                        flex: 1,
                        minHeight: 44,
                        borderRadius: 10,
                        borderWidth: 1.5,
                        borderColor: !bidAsCrew ? '#202326' : '#CBD5E1',
                        backgroundColor: !bidAsCrew ? '#FFCC25' : '#FFFFFF',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: '800',
                          fontSize: 13,
                          color: '#202326',
                        }}
                      >
                        🧑 Solo Worker
                      </Text>
                    </AnimatedPressable>
                    <AnimatedPressable
                      accessibilityRole="button"
                      onPress={() => setBidAsCrew(true)}
                      style={{
                        flex: 1,
                        minHeight: 44,
                        borderRadius: 10,
                        borderWidth: 1.5,
                        borderColor: bidAsCrew ? '#202326' : '#CBD5E1',
                        backgroundColor: bidAsCrew ? '#FFCC25' : '#FFFFFF',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: '800',
                          fontSize: 13,
                          color: '#202326',
                        }}
                      >
                        👷 Crew Team (
                        {visibleLeadTeams[0]?.activeMemberCount ?? 0})
                      </Text>
                    </AnimatedPressable>
                  </View>

                  {bidAsCrew &&
                    (() => {
                      const activeTeam =
                        visibleLeadTeams.find(
                          (tm) => tm.id === selectedTeamId,
                        ) ?? visibleLeadTeams[0];
                      if (!activeTeam) return null;
                      const members = activeTeam.members.filter(
                        (m) => m.status === 'ACTIVE',
                      );
                      const totalBps = members.reduce(
                        (acc, m) =>
                          acc +
                          (crewSplits[m.workerId] ?? m.defaultSplitBps ?? 0),
                        0,
                      );
                      return (
                        <View style={{ gap: 6 }}>
                          <Text
                            style={{
                              fontSize: 12.5,
                              fontWeight: '800',
                              color: '#1E40AF',
                            }}
                          >
                            {activeTeam.name} · Total Split:{' '}
                            {(totalBps / 100).toFixed(0)}%
                          </Text>
                          {members.map((m) => {
                            const bps =
                              crewSplits[m.workerId] ?? m.defaultSplitBps ?? 0;
                            return (
                              <View
                                key={m.workerId}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  backgroundColor: '#FFFFFF',
                                  borderRadius: 10,
                                  paddingHorizontal: 10,
                                  paddingVertical: 8,
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 13,
                                    fontWeight: '700',
                                    color: '#202326',
                                    flex: 1,
                                  }}
                                >
                                  {m.workerName} ({m.roleLabel})
                                </Text>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                  }}
                                >
                                  <AnimatedPressable
                                    onPress={() =>
                                      setCrewSplits((prev) => ({
                                        ...prev,
                                        [m.workerId]: Math.max(100, bps - 500),
                                      }))
                                    }
                                    style={{
                                      paddingHorizontal: 8,
                                      paddingVertical: 4,
                                      borderRadius: 6,
                                      borderWidth: 1,
                                      borderColor: '#CBD5E1',
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontWeight: '800',
                                        fontSize: 12,
                                      }}
                                    >
                                      -5%
                                    </Text>
                                  </AnimatedPressable>
                                  <Text
                                    style={{
                                      fontWeight: '800',
                                      fontSize: 13,
                                      minWidth: 38,
                                      textAlign: 'center',
                                    }}
                                  >
                                    {(bps / 100).toFixed(0)}%
                                  </Text>
                                  <AnimatedPressable
                                    onPress={() =>
                                      setCrewSplits((prev) => ({
                                        ...prev,
                                        [m.workerId]: Math.min(9900, bps + 500),
                                      }))
                                    }
                                    style={{
                                      paddingHorizontal: 8,
                                      paddingVertical: 4,
                                      borderRadius: 6,
                                      backgroundColor: '#FFCC25',
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontWeight: '800',
                                        fontSize: 12,
                                      }}
                                    >
                                      +5%
                                    </Text>
                                  </AnimatedPressable>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      );
                    })()}
                </View>
              )}

              {/* Chunky Visual Pricing Basis Cards */}
              <Text
                className="text-ink font-semibold mb-2"
                style={{ fontSize: 15, fontWeight: '700' }}
              >
                Pricing Basis *
              </Text>
              <View className="gap-2 mb-5">
                {PRICING_OPTIONS.map((opt) => {
                  const selected = pricing === opt.value;
                  return (
                    <AnimatedPressable
                      key={opt.value}
                      accessibilityRole="radio"
                      accessibilityLabel={opt.label}
                      accessibilityState={{
                        checked: selected,
                        disabled: submitting,
                      }}
                      disabled={submitting}
                      onPress={() => setPricing(opt.value)}
                      style={{
                        minHeight: 58,
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 14,
                        borderWidth: selected ? 2.5 : 1.5,
                        borderColor: selected ? '#202326' : '#CBD5E1',
                        backgroundColor: selected ? '#FFCC25' : '#FFFFFF',
                        opacity: submitting ? 0.6 : 1,
                        gap: 12,
                      }}
                    >
                      <Text style={{ fontSize: 22 }}>{opt.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: '800',
                            color: '#202326',
                          }}
                        >
                          {opt.label}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: '600',
                            color: '#374151',
                          }}
                        >
                          {t(opt.subKey)}
                        </Text>
                      </View>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={24}
                        color={selected ? '#202326' : '#94A3B8'}
                      />
                    </AnimatedPressable>
                  );
                })}
              </View>

              {/* Amount with Big Presets & Easy +/- Steppers */}
              <Text
                className="text-ink font-semibold mb-2"
                style={{ fontSize: 15, fontWeight: '700' }}
              >
                Amount (₹) *
              </Text>

              {/* Quick Wage Preset Chips */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 10 }}
                contentContainerStyle={{ gap: 8 }}
              >
                {WAGE_PRESETS.map((preset) => (
                  <AnimatedPressable
                    key={preset}
                    accessibilityRole="button"
                    accessibilityLabel={`Set amount ₹${preset}`}
                    onPress={() => setAmount(String(preset))}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderColor:
                        amount === String(preset) ? '#202326' : '#CBD5E1',
                      backgroundColor:
                        amount === String(preset) ? '#FFCC25' : '#F8FAFC',
                      minHeight: 44,
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: '800',
                        fontSize: 14,
                        color: '#202326',
                      }}
                    >
                      ₹{preset}
                    </Text>
                  </AnimatedPressable>
                ))}
              </ScrollView>

              {/* Stepper + Input Row */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 16,
                }}
              >
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Decrease amount by 50 rupees"
                  onPress={() => adjustAmount(-50)}
                  style={{
                    minWidth: 58,
                    minHeight: 52,
                    borderRadius: 12,
                    backgroundColor: '#F3F4F6',
                    borderWidth: 1.5,
                    borderColor: '#9CA3AF',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontWeight: '800',
                      fontSize: 15,
                      color: '#202326',
                    }}
                  >
                    -₹50
                  </Text>
                </AnimatedPressable>

                <TextInput
                  placeholderTextColor="#6B7280"
                  testID="amount-input"
                  accessibilityLabel="Quote amount in rupees"
                  style={{
                    flex: 1,
                    minHeight: 52,
                    borderWidth: 2,
                    borderColor: '#202326',
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    fontSize: 18,
                    fontWeight: '800',
                    color: '#202326',
                    textAlign: 'center',
                    backgroundColor: '#FFFFFF',
                  }}
                  placeholder="e.g. 2500"
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={(tVal) => {
                    setAmount(tVal);
                  }}
                />

                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Increase amount by 100 rupees"
                  onPress={() => adjustAmount(100)}
                  style={{
                    minWidth: 64,
                    minHeight: 52,
                    borderRadius: 12,
                    backgroundColor: '#FFCC25',
                    borderWidth: 1.5,
                    borderColor: '#202326',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontWeight: '800',
                      fontSize: 15,
                      color: '#202326',
                    }}
                  >
                    +₹100
                  </Text>
                </AnimatedPressable>
              </View>

              {/* Duration */}
              <Text
                className="text-ink font-semibold mb-1"
                style={{ fontSize: 15, fontWeight: '700' }}
              >
                Duration (days) *
              </Text>
              <TextInput
                placeholderTextColor="#6B7280"
                className="border border-outline rounded-xl px-3 py-2.5 text-ink mb-4"
                style={{
                  minHeight: 50,
                  borderWidth: 1.5,
                  borderColor: '#9CA3AF',
                  fontSize: 16,
                  fontWeight: '700',
                }}
                accessibilityLabel="Duration in days"
                placeholder="e.g. 5"
                keyboardType="numeric"
                value={durationDays}
                onChangeText={setDurationDays}
              />

              {/* WhatsApp-Style Voice Note Recorder (Zero Typing Needed!) */}
              <Text
                className="text-ink font-semibold mb-2"
                style={{ fontSize: 15, fontWeight: '700' }}
              >
                🎙️ {t('voiceNote', 'Voice Note')} / Quick Message
              </Text>

              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={
                  isRecordingVoice
                    ? 'Stop Voice Recording'
                    : 'Record Voice Note'
                }
                onPress={handleToggleVoiceRecord}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  minHeight: 56,
                  borderRadius: 14,
                  backgroundColor: isRecordingVoice ? '#DC2626' : '#16A34A',
                  marginBottom: 12,
                  paddingHorizontal: 16,
                }}
              >
                <Ionicons
                  name={isRecordingVoice ? 'stop-circle' : 'mic'}
                  size={24}
                  color="#FFFFFF"
                />
                <Text
                  style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}
                >
                  {isRecordingVoice
                    ? `Recording... 0:${String(recordingSeconds).padStart(2, '0')} (Tap to Stop)`
                    : t('recordVoiceNote', 'Record Voice Note')}
                </Text>
              </AnimatedPressable>

              {attachedVoiceSeconds !== null && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ECFDF5',
                    borderColor: '#10B981',
                    borderWidth: 1.5,
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 12,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Ionicons name="mic-circle" size={24} color="#059669" />
                    <Text
                      style={{
                        color: '#065F46',
                        fontWeight: '700',
                        fontSize: 14,
                      }}
                    >
                      {t('voiceNoteAttached', 'Voice note attached')} · 0:
                      {String(attachedVoiceSeconds).padStart(2, '0')}s
                    </Text>
                  </View>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove voice note"
                    onPress={() => setAttachedVoiceSeconds(null)}
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="trash-outline" size={20} color="#DC2626" />
                  </AnimatedPressable>
                </View>
              )}

              {/* Quick Carpenter One-Tap Chips */}
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                {quickChips.map((chip) => (
                  <AnimatedPressable
                    key={chip}
                    accessibilityRole="button"
                    onPress={() => appendQuickPhrase(chip)}
                    style={{
                      backgroundColor: '#F3F4F6',
                      borderWidth: 1,
                      borderColor: '#D1D5DB',
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      minHeight: 42,
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: '#202326',
                      }}
                    >
                      {chip}
                    </Text>
                  </AnimatedPressable>
                ))}
              </View>

              {/* Note */}
              <Text className="text-ink font-semibold mb-1">
                Note to customer (optional)
              </Text>
              <TextInput
                placeholderTextColor="#6B7280"
                className="border border-outline rounded-xl px-3 py-2.5 text-ink mb-5 h-20"
                style={{
                  borderWidth: 1.5,
                  borderColor: '#9CA3AF',
                  fontSize: 15,
                }}
                accessibilityLabel="Note to customer"
                placeholder="Any relevant experience, equipment, or clarifications..."
                multiline
                value={note}
                onChangeText={setNote}
                textAlignVertical="top"
              />

              {isBrowseOnlyWorker && (
                <View
                  style={{
                    backgroundColor: '#FFFBEB',
                    borderColor: '#FFC928',
                    borderWidth: 1.5,
                    borderRadius: 12,
                    padding: 12,
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    Complete your Worker Profile (Trade & Skills) before sending
                    a quote.
                  </Text>
                  <Action
                    label="Complete Worker Profile"
                    onPress={() => router.push('/complete-profile')}
                  />
                </View>
              )}

              {/* Action buttons */}
              {!myQuoteId ? (
                <Action
                  label="Send Quote"
                  loading={submitting}
                  onPress={handleSubmit}
                />
              ) : (
                <View className="gap-3">
                  <Action
                    label="Update Quote"
                    loading={submitting}
                    onPress={handleSubmit}
                  />
                  <Action
                    label="Withdraw"
                    variant="danger"
                    disabled={submitting}
                    onPress={handleWithdraw}
                  />
                </View>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidView>
    </SafeAreaView>
  );
}
