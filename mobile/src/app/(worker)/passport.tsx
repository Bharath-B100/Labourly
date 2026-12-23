import { AnimatedPressable } from '../../components/ui';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  Share,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getMyPassport,
  updatePassportPrivacy,
  type WorkerPassportView,
} from '../../api/passport';
import { formatPaiseInr } from '../../api/payments';
import { environment } from '../../api/client';
import { QrMatrixView } from '../../components/QrMatrixView';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAppLanguage } from '../../hooks/useAppLanguage';

const TIER_STYLE: Record<string, { bg: string; border: string; icon: string }> =
  {
    GOLD: { bg: '#FFFBEB', border: '#F59E0B', icon: '🥇' },
    SILVER: { bg: '#F1F5F9', border: '#64748B', icon: '🥈' },
    BRONZE: { bg: '#FFF7ED', border: '#EA580C', icon: '🥉' },
    STARTER: { bg: '#F8FAFC', border: '#CBD5E1', icon: '🛡️' },
  };

export default function WorkerPassportScreen() {
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const enabled = features.workPassportEnabled;

  const [passport, setPassport] = useState<WorkerPassportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await getMyPassport();
      setPassport(data);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Work Passport unavailable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void getMyPassport()
      .then((data) => {
        if (mounted) {
          setPassport(data);
          setErr(null);
        }
      })
      .catch((e: unknown) => {
        if (mounted) {
          setErr(e instanceof Error ? e.message : 'Work Passport unavailable.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggle = async (
    field:
      | 'shareEnabled'
      | 'showEarnings'
      | 'showRatings'
      | 'showDistrict'
      | 'financialExportConsent',
    val: boolean,
  ) => {
    setSaving(true);
    try {
      const updated = await updatePassportPrivacy({ [field]: val });
      setPassport(updated);
    } catch (e: unknown) {
      Alert.alert(
        'Update failed',
        e instanceof Error ? e.message : 'Could not update privacy setting.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    if (!passport) return;
    if (!passport.shareEnabled) {
      Alert.alert(
        'Public Link Disabled',
        'Turn on "Share Public QR Link" below before sharing your Work Passport.',
      );
      return;
    }
    try {
      await Share.share({
        message: `${passport.workerName} — Labourly ${passport.tier} Verified Work Passport (${passport.verifiedDays} verified days)\n${passport.publicUrl}`,
      });
    } catch {
      // user dismissed
    }
  };

  const handleOpenPrintable = async () => {
    if (!passport || !passport.shareEnabled) return;
    const certUrl = `${environment.apiUrl}/api/v1/passport/public/${encodeURIComponent(passport.publicSlug)}/pdf`;
    try {
      await Linking.openURL(certUrl);
    } catch {
      Alert.alert('Certificate unavailable', certUrl);
    }
  };

  if (!enabled && !passport && !loading) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: '#F8FAFC', padding: 20 }}
      >
        <Text style={{ fontSize: 20, fontWeight: '900', color: '#202326' }}>
          {t('workPassport', 'Verified Work Passport')}
        </Text>
        <Text style={{ marginTop: 8, color: '#475569' }}>
          Work Passport is currently disabled on this deployment.
        </Text>
      </SafeAreaView>
    );
  }

  if (loading && !passport) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: '#F8FAFC',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color="#202326" />
      </SafeAreaView>
    );
  }

  if (err || !passport) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: '#F8FAFC', padding: 20 }}
      >
        <Text style={{ fontSize: 18, fontWeight: '800', color: '#991B1B' }}>
          {err ?? 'Work Passport unavailable'}
        </Text>
        <AnimatedPressable
          accessibilityRole="button"
          onPress={() => void refresh()}
          style={{
            marginTop: 14,
            minHeight: 48,
            borderRadius: 12,
            backgroundColor: '#FFCC25',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontWeight: '800', color: '#202326' }}>Retry</Text>
        </AnimatedPressable>
      </SafeAreaView>
    );
  }

  const tierStyle = TIER_STYLE[passport.tier] ?? TIER_STYLE.STARTER!;

  return (
    <SafeAreaView
      style={{
        flex: 1,
        width: '100%',
        backgroundColor: '#F8FAFC',
      }}
    >
      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{
          padding: 20,
          gap: 16,
          paddingBottom: 40,
          width: '100%',
          maxWidth: 1040,
          alignSelf: 'center',
        }}
      >
        <View
          style={{
            backgroundColor: tierStyle.bg,
            borderColor: tierStyle.border,
            borderWidth: 2,
            borderRadius: 20,
            padding: 18,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#475569' }}>
            {t('workPassport', 'Verified Work Passport')}
          </Text>
          <Text style={{ fontSize: 24, fontWeight: '900', color: '#202326' }}>
            {tierStyle.icon} {passport.tier} · {passport.workerName}
          </Text>
          <Text style={{ fontSize: 14, color: '#334155', fontWeight: '700' }}>
            {passport.tradeName} · {passport.experienceYears} yrs exp
          </Text>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {[
            {
              label: t('verifiedDaysLabel', 'Verified Days'),
              val: String(passport.verifiedDays),
            },
            {
              label: t('completionRateLabel', 'Completion'),
              val: `${Math.round(passport.completionRateBps / 100)}%`,
            },
            {
              label: t('repeatCustomersLabel', 'Repeat Clients'),
              val: String(passport.repeatCustomerCount),
            },
            {
              label: 'Verified Earnings',
              val: formatPaiseInr(passport.verifiedEarningsPaise),
            },
          ].map((stat) => (
            <View
              key={stat.label}
              style={{
                width: '47%',
                backgroundColor: '#FFFFFF',
                borderRadius: 14,
                borderWidth: 1,
                borderColor: '#E2E8F0',
                padding: 14,
              }}
            >
              <Text
                style={{ fontSize: 12, color: '#64748B', fontWeight: '700' }}
              >
                {stat.label}
              </Text>
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: '900',
                  color: '#202326',
                  marginTop: 4,
                }}
              >
                {stat.val}
              </Text>
            </View>
          ))}
        </View>

        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 18,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            padding: 16,
            gap: 12,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
            📲 {t('shareQrPassport', 'Public QR Work Card')}
          </Text>
          <QrMatrixView matrix={passport.qrMatrix} moduleSize={4} />
          <Text
            style={{
              fontSize: 12,
              color: '#475569',
              textAlign: 'center',
            }}
          >
            {passport.publicUrl}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={() => void handleShare()}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#FFCC25',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#202326', fontWeight: '800' }}>
                Share Link
              </Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={() => void handleOpenPrintable()}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#202326',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#FFCC25', fontWeight: '800' }}>
                Printable Certificate
              </Text>
            </AnimatedPressable>
          </View>
        </View>

        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 18,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            padding: 16,
            gap: 12,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
            🔒 Privacy Controls
          </Text>
          {[
            {
              key: 'shareEnabled' as const,
              label: 'Share Public QR Link',
              val: passport.shareEnabled,
            },
            {
              key: 'showEarnings' as const,
              label: t('hideEarningsPrivacy', 'Show Earnings on Public Link'),
              val: passport.showEarnings,
            },
            {
              key: 'showRatings' as const,
              label: 'Show Customer Rating',
              val: passport.showRatings,
            },
            {
              key: 'showDistrict' as const,
              label: 'Show Work City / District',
              val: passport.showDistrict,
            },
            {
              key: 'financialExportConsent' as const,
              label: 'Consent for Financial / Insurance Export',
              val: passport.financialExportConsent,
            },
          ].map((row) => (
            <View
              key={row.key}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <Text style={{ flex: 1, fontSize: 14, color: '#202326' }}>
                {row.label}
              </Text>
              <Switch
                disabled={saving}
                value={row.val}
                onValueChange={(next) => void handleToggle(row.key, next)}
              />
            </View>
          ))}
        </View>

        {passport.workHistory.length > 0 && (
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 18,
              borderWidth: 1,
              borderColor: '#E2E8F0',
              padding: 16,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
              Verified Work Log (Customer Names Masked)
            </Text>
            {passport.workHistory.map((item) => (
              <View
                key={item.bookingId}
                style={{
                  borderBottomWidth: 1,
                  borderBottomColor: '#F1F5F9',
                  paddingVertical: 8,
                }}
              >
                <Text style={{ fontWeight: '700', color: '#202326' }}>
                  {item.tradeName} · {item.durationDays}d (
                  {item.completedMonthYear})
                </Text>
                <Text style={{ fontSize: 12.5, color: '#64748B' }}>
                  {item.localityLabel} ·{' '}
                  {item.verifiedAttendance
                    ? '✓ Attendance Verified'
                    : 'Completed'}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
