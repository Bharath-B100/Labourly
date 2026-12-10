import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, View } from 'react-native';
import { Action, Screen, AnimatedPressable } from './ui';
import { GlassCard, palette } from './theme';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAppLanguage } from '../hooks/useAppLanguage';
import {
  formatPaiseInr,
  getMyWalletSummary,
  saveMyPayoutAccount,
  type WalletSummaryView,
} from '../api/payments';
import { hasRole, useSession } from '../auth/session';
import { formatNetworkError } from '../utils/networkError';

export interface LabourlyWalletScreenProps {
  onBack: () => void;
  enabledOverride?: boolean;
}

export function LabourlyWalletScreen({
  onBack,
  enabledOverride,
}: LabourlyWalletScreenProps) {
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const session = useSession((s) => s.session);
  const isWorker = hasRole(session, 'WORKER');
  const enabled = enabledOverride ?? features.wageGuaranteeEnabled;

  const [summary, setSummary] = useState<WalletSummaryView | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [loadError, setLoadError] = useState('');
  const [upiInput, setUpiInput] = useState('');
  const [holderInput, setHolderInput] = useState('');
  const [savingUpi, setSavingUpi] = useState(false);

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await getMyWalletSummary();
      setSummary(data);
    } catch (e: unknown) {
      setLoadError(
        formatNetworkError(
          e,
          'Could not load wallet summary. Please try again.',
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void getMyWalletSummary()
      .then((data) => {
        if (mounted) {
          setLoadError('');
          setSummary(data);
        }
      })
      .catch((e: unknown) => {
        if (mounted) {
          setLoadError(
            formatNetworkError(
              e,
              'Could not load wallet summary. Please try again.',
            ),
          );
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [enabled]);

  if (!enabled) {
    return (
      <Screen branded={false}>
        <Text
          accessibilityRole="header"
          style={{ color: palette.ink, fontSize: 28, fontWeight: '800' }}
        >
          Wallet & Payments
        </Text>
        <GlassCard style={{ gap: 16 }}>
          <Text style={{ color: palette.ink, fontSize: 22, fontWeight: '700' }}>
            Wallet and payments are not available yet
          </Text>
          <Text style={{ color: palette.ink, fontSize: 16 }}>
            You can manage quotations and bookings in Labourly. This app does
            not collect, hold or transfer money. No wallet balance or payment
            history is available.
          </Text>
        </GlassCard>
        <Action label="Go back" variant="secondary" onPress={onBack} />
      </Screen>
    );
  }

  const handleSaveUpi = async () => {
    if (!upiInput.includes('@')) {
      Alert.alert('Invalid UPI ID', 'Enter a valid UPI ID like name@okaxis.');
      return;
    }
    setSavingUpi(true);
    try {
      await saveMyPayoutAccount({
        upiHandle: upiInput.trim(),
        accountHolderName: holderInput.trim() || undefined,
      });
      setUpiInput('');
      setHolderInput('');
      await load();
      Alert.alert('Saved', 'Your UPI payout handle has been saved.');
    } catch (e: unknown) {
      Alert.alert(
        'Could not save UPI ID',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setSavingUpi(false);
    }
  };

  return (
    <Screen branded={false}>
      <Text
        accessibilityRole="header"
        style={{ color: palette.ink, fontSize: 26, fontWeight: '900' }}
      >
        🛡️ {t('wageProtected', 'Wage Protected Escrow')}
      </Text>

      {loading && !summary ? (
        <View style={{ padding: 24, alignItems: 'center' }}>
          <ActivityIndicator size="large" color={palette.ink} />
        </View>
      ) : loadError && !summary ? (
        <GlassCard style={{ gap: 12 }}>
          <Text
            accessibilityRole="alert"
            style={{ color: '#991B1B', fontSize: 15, fontWeight: '700' }}
          >
            {loadError}
          </Text>
          <Action label="Retry" onPress={() => void load()} />
        </GlassCard>
      ) : (
        <>
          <GlassCard style={{ gap: 12 }}>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
            >
              <Text style={{ color: '#475569', fontSize: 14 }}>
                {t('heldInEscrow', 'Held in Escrow')}
              </Text>
              <Text
                style={{ color: '#065F46', fontSize: 18, fontWeight: '900' }}
              >
                {formatPaiseInr(summary?.heldEscrowPaise ?? 0)}
              </Text>
            </View>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
            >
              <Text style={{ color: '#475569', fontSize: 14 }}>
                {t('releasedToWorker', 'Released Wages')}
              </Text>
              <Text
                style={{ color: palette.ink, fontSize: 16, fontWeight: '800' }}
              >
                {formatPaiseInr(summary?.releasedNetPaise ?? 0)}
              </Text>
            </View>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
            >
              <Text style={{ color: '#475569', fontSize: 14 }}>
                {t('platformFeeLabel', 'Labourly Service Fee')}
              </Text>
              <Text
                style={{ color: palette.ink, fontSize: 15, fontWeight: '700' }}
              >
                {formatPaiseInr(summary?.totalFeePaise ?? 0)}
              </Text>
            </View>
          </GlassCard>

          {isWorker && (
            <GlassCard style={{ gap: 10 }}>
              <Text
                style={{ color: palette.ink, fontSize: 16, fontWeight: '800' }}
              >
                {t('upiPayoutAccount', 'UPI Payout Account')}
              </Text>
              {summary?.payoutAccount?.upiHandleMasked ? (
                <Text
                  style={{ color: '#065F46', fontSize: 14, fontWeight: '700' }}
                >
                  Linked: {summary.payoutAccount.upiHandleMasked} (
                  {summary.payoutAccount.accountStatus})
                </Text>
              ) : (
                <Text style={{ color: '#475569', fontSize: 13 }}>
                  Add your UPI ID to receive attendance-verified wage payouts.
                </Text>
              )}
              <TextInput
                placeholder="name@okaxis"
                placeholderTextColor="#64748B"
                value={upiInput}
                onChangeText={setUpiInput}
                autoCapitalize="none"
                style={{
                  borderWidth: 1.5,
                  borderColor: '#CBD5E1',
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  color: palette.ink,
                }}
              />
              <TextInput
                placeholder="Account holder name (optional)"
                placeholderTextColor="#64748B"
                value={holderInput}
                onChangeText={setHolderInput}
                style={{
                  borderWidth: 1.5,
                  borderColor: '#CBD5E1',
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  color: palette.ink,
                }}
              />
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => void handleSaveUpi()}
                disabled={savingUpi}
                style={{
                  minHeight: 48,
                  borderRadius: 12,
                  backgroundColor: palette.yellow,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    color: palette.ink,
                    fontWeight: '800',
                    fontSize: 15,
                  }}
                >
                  {savingUpi ? 'Saving…' : 'Save UPI Payout ID'}
                </Text>
              </AnimatedPressable>
            </GlassCard>
          )}

          {summary && summary.recentTransfers.length > 0 && (
            <GlassCard style={{ gap: 8 }}>
              <Text
                style={{ color: palette.ink, fontSize: 16, fontWeight: '800' }}
              >
                Recent Payout Releases
              </Text>
              {summary.recentTransfers.map((tr) => (
                <View
                  key={tr.id}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    borderBottomWidth: 1,
                    borderBottomColor: '#E5E7EB',
                    paddingVertical: 6,
                  }}
                >
                  <Text style={{ color: palette.ink, fontSize: 13 }}>
                    {tr.triggerType.replace(/_/g, ' ')}
                  </Text>
                  <Text
                    style={{
                      color: '#065F46',
                      fontSize: 14,
                      fontWeight: '800',
                    }}
                  >
                    +{formatPaiseInr(tr.netWorkerPaise)}
                  </Text>
                </View>
              ))}
            </GlassCard>
          )}
        </>
      )}

      <Action label="Go back" variant="secondary" onPress={onBack} />
    </Screen>
  );
}
