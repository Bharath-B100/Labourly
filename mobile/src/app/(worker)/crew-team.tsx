import { AnimatedPressable } from '../../components/ui';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { formatPaiseInr } from '../../api/payments';
import {
  createCrewTeam,
  getMyCrewEarnings,
  getMyTeams,
  inviteCrewMember,
  removeCrewMember,
  respondCrewInvite,
  updateCrewDefaultSplits,
  type MemberEarningsResponse,
  type TeamOverviewResponse,
  type TeamView,
} from '../../api/teams';
import { FriendlyErrorBanner } from '../../components/FriendlyErrorBanner';

export default function CrewTeamScreen() {
  const router = useRouter();
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const [overview, setOverview] = useState<TeamOverviewResponse | null>(null);
  const [earnings, setEarnings] = useState<MemberEarningsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [newTeamName, setNewTeamName] = useState('');
  const [inviteWorkerId, setInviteWorkerId] = useState('');
  const [inviteRoleLabel, setInviteRoleLabel] = useState('HELPER');
  const [draftSplits, setDraftSplits] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    if (!features.crewLeadEnabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [ov, earn] = await Promise.all([
        getMyTeams(),
        getMyCrewEarnings().catch(() => null),
      ]);
      setOverview(ov);
      setEarnings(earn);
      const initial: Record<string, number> = {};
      for (const team of ov.leadTeams) {
        for (const m of team.members) {
          if (m.status === 'ACTIVE' && m.defaultSplitBps != null) {
            initial[`${team.id}:${m.workerId}`] = m.defaultSplitBps;
          }
        }
      }
      setDraftSplits(initial);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load crew teams.');
    } finally {
      setLoading(false);
    }
  }, [features.crewLeadEnabled]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!features.crewLeadEnabled) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center p-6">
        <Ionicons name="people-outline" size={44} color="#64748B" />
        <Text
          style={{
            marginTop: 12,
            fontSize: 17,
            fontWeight: '800',
            color: '#202326',
            textAlign: 'center',
          }}
        >
          {t('crewTeamTitle', 'Crew Team & Splits (Mestri)')}
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontSize: 14,
            color: '#64748B',
            textAlign: 'center',
          }}
        >
          Crew Lead team accounts are not enabled on this server yet.
        </Text>
      </SafeAreaView>
    );
  }

  const handleCreateTeam = async () => {
    if (newTeamName.trim().length < 2) {
      Alert.alert(
        'Enter Team Name',
        'Type a short crew name (at least 2 characters).',
      );
      return;
    }
    setBusy(true);
    try {
      await createCrewTeam({ name: newTeamName.trim() });
      setNewTeamName('');
      await load();
    } catch (e: unknown) {
      Alert.alert(
        'Could not create team',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (teamId: string) => {
    const workerId = inviteWorkerId.trim();
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        workerId,
      )
    ) {
      Alert.alert(
        'Worker ID needed',
        'Enter the helper’s Labourly account ID. Contact numbers are optional and unverified, so they cannot be used to select an account.',
      );
      return;
    }
    setBusy(true);
    try {
      await inviteCrewMember(teamId, {
        workerId,
        roleLabel: inviteRoleLabel,
      });
      setInviteWorkerId('');
      Alert.alert(
        'Invite Sent',
        'Your helper must accept the invitation from their app before joining Crew bids.',
      );
      await load();
    } catch (e: unknown) {
      Alert.alert(
        'Could not invite helper',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRespondInvite = async (
    teamId: string,
    decision: 'ACCEPT' | 'DECLINE',
  ) => {
    setBusy(true);
    try {
      await respondCrewInvite(teamId, decision);
      await load();
    } catch (e: unknown) {
      Alert.alert(
        'Error',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = (
    teamId: string,
    workerId: string,
    name: string,
  ) => {
    Alert.alert('Remove Crew Member', `Remove ${name} from this crew?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await removeCrewMember(teamId, workerId);
            await load();
          } catch (e: unknown) {
            Alert.alert(
              'Error',
              e instanceof Error ? e.message : 'Could not remove member.',
            );
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const adjustSplit = (teamId: string, workerId: string, deltaBps: number) => {
    const key = `${teamId}:${workerId}`;
    const current = draftSplits[key] ?? 0;
    const next = Math.max(100, Math.min(9900, current + deltaBps));
    setDraftSplits((prev) => ({ ...prev, [key]: next }));
  };

  const handleSaveSplits = async (team: TeamView) => {
    const activeMembers = team.members.filter((m) => m.status === 'ACTIVE');
    const splits = activeMembers.map((m) => ({
      workerId: m.workerId,
      splitBps:
        draftSplits[`${team.id}:${m.workerId}`] ?? m.defaultSplitBps ?? 0,
    }));
    const sum = splits.reduce((acc, s) => acc + s.splitBps, 0);
    if (sum !== 10_000) {
      Alert.alert(
        'Total Must Be 100%',
        `Your split percentages currently add up to ${(sum / 100).toFixed(0)}%. Adjust until the total equals 100%.`,
      );
      return;
    }
    setBusy(true);
    try {
      await updateCrewDefaultSplits(team.id, splits);
      Alert.alert('Saved', 'Transparent wage splits updated.');
      await load();
    } catch (e: unknown) {
      Alert.alert(
        'Could not save splits',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView
      className="flex-1 bg-canvas"
      style={{ flex: 1, width: '100%', backgroundColor: '#F8FAFC' }}
      edges={['left', 'right', 'bottom']}
    >
      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 36,
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth: 1080 }}>
          {loading && !overview ? (
            <ActivityIndicator className="mt-8" size="large" color="#202326" />
          ) : error ? (
            <FriendlyErrorBanner error={error} onRetry={() => void load()} />
          ) : (
            <View style={{ gap: 16, paddingBottom: 32 }}>
              {/* 1. Pending Invites (Worker Consent Required) */}
              {overview && overview.pendingInvites.length > 0 && (
                <View
                  style={{
                    backgroundColor: '#FFFBEB',
                    borderColor: '#F59E0B',
                    borderWidth: 2,
                    borderRadius: 16,
                    padding: 14,
                    gap: 10,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: '900',
                      color: '#202326',
                    }}
                  >
                    📩 Crew Invitations ({overview.pendingInvites.length})
                  </Text>
                  {overview.pendingInvites.map((inv) => (
                    <View
                      key={inv.teamId}
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: 12,
                        padding: 12,
                        borderWidth: 1,
                        borderColor: '#FDE68A',
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: '800',
                          color: '#202326',
                        }}
                      >
                        {inv.teamName}
                      </Text>
                      <Text style={{ fontSize: 13.5, color: '#374151' }}>
                        Lead (Mestri): {inv.leadWorkerName} · Role:{' '}
                        {inv.roleLabel}
                        {inv.proposedSplitBps != null
                          ? ` · Proposed Share: ${(inv.proposedSplitBps / 100).toFixed(0)}%`
                          : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <AnimatedPressable
                          accessibilityRole="button"
                          accessibilityLabel={`Join Crew Team ${inv.teamName}`}
                          disabled={busy}
                          onPress={() =>
                            void handleRespondInvite(inv.teamId, 'ACCEPT')
                          }
                          style={{
                            flex: 1,
                            minHeight: 52,
                            borderRadius: 12,
                            backgroundColor: '#16A34A',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Text
                            style={{
                              color: '#FFFFFF',
                              fontWeight: '800',
                              fontSize: 14,
                            }}
                          >
                            ✓ {t('acceptCrewInvite', 'Join Crew Team')}
                          </Text>
                        </AnimatedPressable>
                        <AnimatedPressable
                          accessibilityRole="button"
                          accessibilityLabel={`Decline invite from ${inv.teamName}`}
                          disabled={busy}
                          onPress={() =>
                            void handleRespondInvite(inv.teamId, 'DECLINE')
                          }
                          style={{
                            flex: 1,
                            minHeight: 52,
                            borderRadius: 12,
                            backgroundColor: '#FEE2E2',
                            borderWidth: 1.5,
                            borderColor: '#DC2626',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Text
                            style={{
                              color: '#991B1B',
                              fontWeight: '800',
                              fontSize: 14,
                            }}
                          >
                            ✕ {t('declineCrewInvite', 'Decline')}
                          </Text>
                        </AnimatedPressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {/* 2. Create New Mestri Crew Team */}
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D1D5DB',
                  borderWidth: 1.5,
                  borderRadius: 16,
                  padding: 16,
                  gap: 10,
                }}
              >
                <Text
                  style={{ fontSize: 17, fontWeight: '800', color: '#202326' }}
                >
                  👷 {t('crewTeamTitle', 'Crew Team & Splits (Mestri)')}
                </Text>
                <Text
                  style={{ fontSize: 13.5, color: '#4B5563', lineHeight: 19 }}
                >
                  Build your trusted crew, define exact % wage shares on every
                  job, and show every helper transparent payout records.
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    placeholder="e.g. Kovai Star Electricals Crew"
                    placeholderTextColor="#6B7280"
                    value={newTeamName}
                    onChangeText={setNewTeamName}
                    style={{
                      flex: 1,
                      minHeight: 50,
                      borderWidth: 1.5,
                      borderColor: '#9CA3AF',
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      color: '#202326',
                      fontWeight: '700',
                    }}
                  />
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Create Crew Team"
                    disabled={busy}
                    onPress={() => void handleCreateTeam()}
                    style={{
                      minHeight: 50,
                      paddingHorizontal: 16,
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
                        color: '#202326',
                        fontWeight: '800',
                        fontSize: 14,
                      }}
                    >
                      + Create
                    </Text>
                  </AnimatedPressable>
                </View>
              </View>

              {/* 3. Owned Lead Teams (Roster & Default Split Editor) */}
              {overview?.leadTeams.map((team) => {
                const activeMembers = team.members.filter(
                  (m) => m.status === 'ACTIVE',
                );
                const draftTotalBps = activeMembers.reduce(
                  (acc, m) =>
                    acc +
                    (draftSplits[`${team.id}:${m.workerId}`] ??
                      m.defaultSplitBps ??
                      0),
                  0,
                );
                return (
                  <View
                    key={team.id}
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#202326',
                      borderWidth: 1.5,
                      borderRadius: 16,
                      padding: 16,
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <View>
                        <Text
                          style={{
                            fontSize: 18,
                            fontWeight: '900',
                            color: '#202326',
                          }}
                        >
                          {team.name}
                        </Text>
                        <Text style={{ fontSize: 13, color: '#4B5563' }}>
                          {team.activeMemberCount} active member(s)
                          {team.city ? ` · ${team.city}` : ''}
                        </Text>
                      </View>
                      <View
                        style={{
                          backgroundColor:
                            draftTotalBps === 10_000 ? '#DCFCE7' : '#FEF3C7',
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: 10,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: '800',
                            color:
                              draftTotalBps === 10_000 ? '#166534' : '#92400E',
                          }}
                        >
                          Total: {(draftTotalBps / 100).toFixed(0)}%
                        </Text>
                      </View>
                    </View>

                    {team.members.map((m) => {
                      const bps =
                        draftSplits[`${team.id}:${m.workerId}`] ??
                        m.defaultSplitBps ??
                        0;
                      const isLeadOwner = m.workerId === team.ownerId;
                      return (
                        <View
                          key={m.workerId}
                          style={{
                            backgroundColor: '#F8FAFC',
                            borderColor: '#E2E8F0',
                            borderWidth: 1,
                            borderRadius: 12,
                            padding: 10,
                            gap: 6,
                          }}
                        >
                          <View
                            style={{
                              flexDirection: 'row',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <View style={{ flex: 1 }}>
                              <Text
                                style={{
                                  fontSize: 14.5,
                                  fontWeight: '800',
                                  color: '#202326',
                                }}
                              >
                                {m.workerName} {isLeadOwner ? '👑' : ''}
                              </Text>
                              <Text style={{ fontSize: 12, color: '#64748B' }}>
                                {m.roleLabel} · {m.phoneMasked} · Status:{' '}
                                {m.status}
                              </Text>
                            </View>
                            {!isLeadOwner && (
                              <AnimatedPressable
                                accessibilityRole="button"
                                accessibilityLabel={`Remove ${m.workerName}`}
                                disabled={busy}
                                onPress={() =>
                                  handleRemoveMember(
                                    team.id,
                                    m.workerId,
                                    m.workerName,
                                  )
                                }
                                style={{ padding: 6 }}
                              >
                                <Ionicons
                                  name="trash-outline"
                                  size={18}
                                  color="#DC2626"
                                />
                              </AnimatedPressable>
                            )}
                          </View>

                          {m.status === 'ACTIVE' &&
                            activeMembers.length >= 2 && (
                              <View
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  marginTop: 4,
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 13,
                                    fontWeight: '700',
                                    color: '#334155',
                                  }}
                                >
                                  {t('wageSplitLabel', 'Wage Split')}:{' '}
                                  {(bps / 100).toFixed(0)}%
                                </Text>
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                  <AnimatedPressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`Decrease split for ${m.workerName}`}
                                    onPress={() =>
                                      adjustSplit(team.id, m.workerId, -500)
                                    }
                                    style={{
                                      minWidth: 48,
                                      minHeight: 40,
                                      borderRadius: 10,
                                      backgroundColor: '#FFFFFF',
                                      borderWidth: 1.5,
                                      borderColor: '#CBD5E1',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontWeight: '800',
                                        color: '#202326',
                                      }}
                                    >
                                      -5%
                                    </Text>
                                  </AnimatedPressable>
                                  <AnimatedPressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`Increase split for ${m.workerName}`}
                                    onPress={() =>
                                      adjustSplit(team.id, m.workerId, 500)
                                    }
                                    style={{
                                      minWidth: 48,
                                      minHeight: 40,
                                      borderRadius: 10,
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
                                        color: '#202326',
                                      }}
                                    >
                                      +5%
                                    </Text>
                                  </AnimatedPressable>
                                </View>
                              </View>
                            )}
                        </View>
                      );
                    })}

                    {activeMembers.length >= 2 && (
                      <AnimatedPressable
                        accessibilityRole="button"
                        accessibilityLabel={`Save default wage splits for ${team.name}`}
                        disabled={busy}
                        onPress={() => void handleSaveSplits(team)}
                        style={{
                          minHeight: 48,
                          borderRadius: 12,
                          backgroundColor: '#202326',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text
                          style={{
                            color: '#FFCC25',
                            fontWeight: '800',
                            fontSize: 14,
                          }}
                        >
                          Save Default Splits (100%)
                        </Text>
                      </AnimatedPressable>
                    )}

                    {/* Invite helper by stable Labourly account ID */}
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: '#E5E7EB',
                        paddingTop: 10,
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontWeight: '800',
                          color: '#202326',
                        }}
                      >
                        +{' '}
                        {t(
                          'inviteHelperId',
                          'Invite Helper by Labourly Account ID',
                        )}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {(['HELPER', 'SENIOR_TECH', 'APPRENTICE'] as const).map(
                          (rl) => (
                            <AnimatedPressable
                              key={rl}
                              onPress={() => setInviteRoleLabel(rl)}
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor:
                                  inviteRoleLabel === rl
                                    ? '#202326'
                                    : '#CBD5E1',
                                backgroundColor:
                                  inviteRoleLabel === rl
                                    ? '#FFCC25'
                                    : '#F8FAFC',
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 12,
                                  fontWeight: '700',
                                  color: '#202326',
                                }}
                              >
                                {rl}
                              </Text>
                            </AnimatedPressable>
                          ),
                        )}
                      </View>
                      <Text
                        style={{
                          color: '#475569',
                          fontSize: 12,
                          lineHeight: 17,
                        }}
                      >
                        Ask the worker to share their account ID from Profile.
                        Phone numbers are optional and unverified.
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          placeholder="Worker account ID"
                          placeholderTextColor="#6B7280"
                          autoCapitalize="none"
                          autoCorrect={false}
                          value={inviteWorkerId}
                          onChangeText={setInviteWorkerId}
                          style={{
                            flex: 1,
                            minHeight: 48,
                            borderWidth: 1.5,
                            borderColor: '#9CA3AF',
                            borderRadius: 12,
                            paddingHorizontal: 12,
                            color: '#202326',
                            fontWeight: '700',
                          }}
                        />
                        <AnimatedPressable
                          accessibilityRole="button"
                          accessibilityLabel="Send helper team invite"
                          disabled={busy}
                          onPress={() => void handleInvite(team.id)}
                          style={{
                            minHeight: 48,
                            paddingHorizontal: 16,
                            borderRadius: 12,
                            backgroundColor: '#16A34A',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Text
                            style={{
                              color: '#FFFFFF',
                              fontWeight: '800',
                              fontSize: 13.5,
                            }}
                          >
                            Invite
                          </Text>
                        </AnimatedPressable>
                      </View>
                    </View>
                  </View>
                );
              })}

              {/* 4. Teams Where User Is a Helper */}
              {overview && overview.memberTeams.length > 0 && (
                <View
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#D1D5DB',
                    borderWidth: 1.5,
                    borderRadius: 16,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    🤝 Crews I Belong To ({overview.memberTeams.length})
                  </Text>
                  {overview.memberTeams.map((mt) => (
                    <View
                      key={mt.id}
                      style={{
                        backgroundColor: '#ECFDF5',
                        borderColor: '#A7F3D0',
                        borderWidth: 1,
                        borderRadius: 12,
                        padding: 12,
                        gap: 4,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: '800',
                          color: '#065F46',
                        }}
                      >
                        {mt.name} (Lead: {mt.ownerName})
                      </Text>
                      <Text style={{ fontSize: 12.5, color: '#047857' }}>
                        {mt.activeMemberCount} crew members · Transparent ledger
                        splits enabled
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* 5. Read-Only Helper Transparent Earnings from Mestri Bookings */}
              {earnings && (
                <View
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#D1D5DB',
                    borderWidth: 1.5,
                    borderRadius: 16,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    💰 {t('myCrewEarnings', 'My Earnings from Mestri Teams')}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: '#F8FAFC',
                        borderRadius: 10,
                        padding: 10,
                      }}
                    >
                      <Text style={{ fontSize: 11.5, color: '#64748B' }}>
                        Planned Crew
                      </Text>
                      <Text
                        style={{
                          fontSize: 16,
                          fontWeight: '900',
                          color: '#202326',
                        }}
                      >
                        {formatPaiseInr(earnings.totalPlannedPaise)}
                      </Text>
                    </View>
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: '#ECFDF5',
                        borderRadius: 10,
                        padding: 10,
                      }}
                    >
                      <Text style={{ fontSize: 11.5, color: '#065F46' }}>
                        Released Share
                      </Text>
                      <Text
                        style={{
                          fontSize: 16,
                          fontWeight: '900',
                          color: '#065F46',
                        }}
                      >
                        {formatPaiseInr(earnings.totalReleasedNetPaise)}
                      </Text>
                    </View>
                  </View>

                  {earnings.splits.length === 0 ? (
                    <Text style={{ fontSize: 13, color: '#64748B' }}>
                      No crew ledger releases recorded yet. Every Mestri crew
                      payout shows your exact percentage share here.
                    </Text>
                  ) : (
                    earnings.splits.map((sp) => (
                      <AnimatedPressable
                        key={sp.id}
                        onPress={() =>
                          router.push(`/(worker)/booking/${sp.bookingId}`)
                        }
                        style={{
                          backgroundColor: '#F9FAFB',
                          borderWidth: 1,
                          borderColor: '#E5E7EB',
                          borderRadius: 12,
                          padding: 10,
                          gap: 3,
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
                              fontSize: 13.5,
                              fontWeight: '800',
                              color: '#202326',
                              flex: 1,
                            }}
                            numberOfLines={1}
                          >
                            {sp.requirementTitle}
                          </Text>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: '900',
                              color: '#065F46',
                            }}
                          >
                            +{formatPaiseInr(sp.netSharePaise)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 12, color: '#4B5563' }}>
                          {sp.teamName} · Lead: {sp.leadWorkerName} · Share:{' '}
                          {(sp.splitBps / 100).toFixed(0)}%
                          {sp.workDate ? ` · ${sp.workDate}` : ''}
                        </Text>
                      </AnimatedPressable>
                    ))
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
