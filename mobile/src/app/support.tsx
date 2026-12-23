import { useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiJson } from '../api/client';
import { hasRole, useSession } from '../auth/session';
import { Action, AnimatedPressable, Input, Screen } from '../components/ui';
import { palette } from '../components/theme';
import { openLegalDocument } from '../utils/legalLinks';
import { WebAppShell } from '../web/WebAppShell';

type SupportRequest = {
  id: string;
  kind: string;
  status: string;
  details: string;
  resolution: string | null;
};

const STATUS_BADGE: Record<string, { bg: string; border: string; fg: string }> =
  {
    OPEN: { bg: '#FFFBEB', border: '#FDE68A', fg: '#92400E' },
    IN_PROGRESS: { bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E40AF' },
    IN_REVIEW: { bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E40AF' },
    RESOLVED: { bg: '#ECFDF5', border: '#A7F3D0', fg: '#065F46' },
    CLOSED: { bg: '#F3F4F6', border: '#D1D5DB', fg: '#374151' },
    REJECTED: { bg: '#FEF2F2', border: '#FECACA', fg: '#991B1B' },
  };

export default function SupportRequests() {
  const session = useSession((s) => s.session);
  const account = session?.userId;
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const initialKind =
    kind === 'ACCOUNT_DELETION' ? 'ACCOUNT_DELETION' : 'SUPPORT';
  const shellRole: 'CUSTOMER' | 'WORKER' | null = hasRole(session, 'CUSTOMER')
    ? 'CUSTOMER'
    : hasRole(session, 'WORKER')
      ? 'WORKER'
      : null;

  const content = account ? (
    <SupportForm
      key={`${account}:${initialKind}`}
      account={account}
      initialKind={initialKind}
    />
  ) : (
    <Screen branded={Platform.OS !== 'web'}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Support & account requests</Text>
        <Text style={styles.bodyText}>Sign in to manage your requests.</Text>
      </View>
    </Screen>
  );

  if (Platform.OS === 'web' && shellRole) {
    return <WebAppShell role={shellRole}>{content}</WebAppShell>;
  }
  return content;
}

function SupportForm({
  account,
  initialKind,
}: {
  account: string;
  initialKind: 'SUPPORT' | 'ACCOUNT_DELETION';
}) {
  const cache = useQueryClient();
  const { width } = useWindowDimensions();
  const isWide = Platform.OS === 'web' && width >= 980;
  const isCompact = width < 520;

  const [kind, setKind] = useState<'SUPPORT' | 'ACCOUNT_DELETION'>(initialKind);
  const [details, setDetails] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleteNotice, setDeleteNotice] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'success' | 'error'>('success');
  const pending = useRef(false);
  const deletePending = useRef(false);
  const key = ['support-requests', account];

  const requests = useQuery({
    queryKey: key,
    enabled: !!account,
    queryFn: () => apiJson<SupportRequest[]>('/api/v1/support/requests'),
  });

  const deleteNow = useMutation({
    mutationFn: () =>
      apiJson<{ status: string }>('/api/v1/account/delete', {
        method: 'POST',
        body: JSON.stringify({ confirmation: deletePhrase.trim() }),
      }),
    onSuccess: async () => {
      if (useSession.getState().session?.userId !== account) return;
      cache.clear();
      await useSession
        .getState()
        .logout()
        .catch(() => undefined);
    },
    onError: (err) => {
      if (useSession.getState().session?.userId !== account) return;
      if (err instanceof ApiError && err.status === 401) {
        setDeleteNotice(
          'For your security, please sign out and sign in again within the last 5 minutes before deleting your account.',
        );
      } else if (err instanceof ApiError && err.status === 409) {
        setDeleteNotice(
          'Finish any active bookings, open disputes, or pending refunds first — or submit a deletion request below.',
        );
      } else {
        setDeleteNotice(
          'Could not delete your account right now. Please try again or submit a deletion request below.',
        );
      }
    },
    onSettled: () => {
      deletePending.current = false;
    },
  });

  const submit = useMutation({
    mutationFn: () =>
      apiJson<SupportRequest>('/api/v1/support/requests', {
        method: 'POST',
        body: JSON.stringify({ kind, details }),
      }),
    onSuccess: async () => {
      if (useSession.getState().session?.userId !== account) return;
      setNoticeTone('success');
      setNotice(
        kind === 'ACCOUNT_DELETION'
          ? 'Deletion request received. Your account has not been deleted. Support must review retention and complete the request.'
          : 'Support request received. Track its status below.',
      );
      setDetails('');
      setConfirmed(false);
      await cache.invalidateQueries({ queryKey: key });
    },
    onError: () => {
      if (useSession.getState().session?.userId !== account) return;
      setNoticeTone('error');
      setNotice(
        'Could not confirm submission. Your details are preserved. Retry safely; an existing open request will be returned.',
      );
    },
    onSettled: () => {
      pending.current = false;
    },
  });

  if (!account) {
    return (
      <Screen branded={Platform.OS !== 'web'}>
        <View style={styles.card}>
          <Text style={styles.bodyText}>Sign in to manage your requests.</Text>
        </View>
      </Screen>
    );
  }

  const isDeletion = kind === 'ACCOUNT_DELETION';

  const formCard = (
    <View style={[styles.card, isCompact && styles.cardCompact]}>
      {/* Mode Switcher */}
      <View style={[styles.modeRow, isCompact && styles.modeRowCompact]}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Booking or account help"
          accessibilityState={{ selected: !isDeletion }}
          disabled={submit.isPending}
          onPress={() => {
            setKind('SUPPORT');
            setConfirmed(false);
            setNotice('');
          }}
          style={[
            styles.modeBtn,
            !isDeletion ? styles.modeBtnSupportActive : styles.modeBtnInactive,
            submit.isPending && styles.disabledOpacity,
          ]}
        >
          <Text
            style={[
              styles.modeBtnTitle,
              !isDeletion && styles.modeBtnTitleActive,
            ]}
          >
            Booking or account help
          </Text>
          <Text
            style={[
              styles.modeBtnHint,
              !isDeletion && styles.modeBtnHintSupportActive,
            ]}
          >
            Issues with jobs, bookings, or profile
          </Text>
        </AnimatedPressable>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Request account deletion"
          accessibilityState={{ selected: isDeletion }}
          disabled={submit.isPending}
          onPress={() => {
            setKind('ACCOUNT_DELETION');
            setConfirmed(false);
            setNotice('');
          }}
          style={[
            styles.modeBtn,
            isDeletion ? styles.modeBtnDeleteActive : styles.modeBtnInactive,
            submit.isPending && styles.disabledOpacity,
          ]}
        >
          <Text
            style={[
              styles.modeBtnTitle,
              isDeletion ? styles.modeBtnTitleDelete : styles.modeBtnTitleMuted,
            ]}
          >
            Request account deletion
          </Text>
          <Text
            style={[styles.modeBtnHint, isDeletion && styles.modeBtnHintDelete]}
          >
            Remove profile & personal data
          </Text>
        </AnimatedPressable>
      </View>

      <Text style={styles.helperText}>
        {isDeletion
          ? 'Request deletion of your account and associated personal data. This submits a request, not an immediate deletion. Booking, dispute and legally required records may need retention; support must explain what is retained and why.'
          : 'Tell us what happened and what help you need.'}
      </Text>

      {isDeletion && (
        <View style={styles.dangerBox}>
          <Text accessibilityRole="header" style={styles.dangerTitle}>
            Delete account now (instant)
          </Text>
          <Text style={styles.dangerCopy}>
            Permanently anonymizes your profile, removes saved contact details
            and unlinked media, and signs you out immediately. Requires signing
            in within the last 5 minutes and having no active bookings, open
            disputes, or pending refunds.
          </Text>
          <Input
            label="Type DELETE MY ACCOUNT to confirm"
            value={deletePhrase}
            onChangeText={(value) => {
              setDeletePhrase(value);
              if (deleteNotice) setDeleteNotice('');
            }}
            autoCapitalize="characters"
            editable={!deleteNow.isPending && !submit.isPending}
          />
          <Action
            label={
              deleteNow.isPending
                ? 'Deleting account…'
                : 'Delete my account permanently'
            }
            variant="danger"
            disabled={
              deletePhrase.trim().toUpperCase() !== 'DELETE MY ACCOUNT' ||
              submit.isPending
            }
            loading={deleteNow.isPending}
            onPress={() => {
              if (deletePending.current) return;
              deletePending.current = true;
              setDeleteNotice('');
              deleteNow.mutate();
            }}
          />
          {!!deleteNotice && (
            <View accessibilityRole="alert" style={styles.inlineErrorBox}>
              <Text style={styles.inlineErrorText}>{deleteNotice}</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.fieldGroup}>
        <Input
          label="Request details"
          value={details}
          onChangeText={setDetails}
          multiline
          maxLength={2000}
          editable={!submit.isPending}
          style={styles.textarea}
        />
        <Text style={styles.charCount}>{details.length}/2000</Text>
      </View>

      {isDeletion && (
        <View style={styles.deletionActions}>
          <Action
            label={
              confirmed
                ? 'Deletion request confirmed'
                : 'Confirm I want to request deletion'
            }
            variant={confirmed ? 'primary' : 'secondary'}
            onPress={() => setConfirmed(!confirmed)}
            disabled={submit.isPending}
          />
          <Action
            label="Open web account deletion page"
            variant="secondary"
            onPress={() => {
              void openLegalDocument('delete-account').then((opened) => {
                if (!opened) {
                  setNoticeTone('error');
                  setNotice(
                    'Could not open browser. Visit https://labourly-api.onrender.com/legal/delete-account.html or email labourly.work@gmail.com.',
                  );
                }
              });
            }}
            disabled={submit.isPending}
          />
        </View>
      )}

      <Action
        label={submit.isPending ? 'Sending request…' : 'Submit request'}
        disabled={!details.trim() || (isDeletion && !confirmed)}
        loading={submit.isPending}
        onPress={() => {
          if (pending.current) return;
          pending.current = true;
          setNotice('');
          submit.mutate();
        }}
      />

      {!!notice && (
        <View
          accessibilityRole="alert"
          style={[
            styles.noticeBox,
            noticeTone === 'error'
              ? styles.noticeBoxError
              : styles.noticeBoxSuccess,
          ]}
        >
          <Text
            style={[
              styles.noticeText,
              noticeTone === 'error'
                ? styles.noticeTextError
                : styles.noticeTextSuccess,
            ]}
          >
            {notice}
          </Text>
        </View>
      )}
    </View>
  );

  const historyCard = (
    <View style={[styles.card, isCompact && styles.cardCompact]}>
      <View style={styles.historyHeader}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Your requests
        </Text>
        {requests.data && requests.data.length > 0 && (
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{requests.data.length}</Text>
          </View>
        )}
      </View>

      {requests.isLoading && (
        <Text style={styles.mutedText}>Loading requests…</Text>
      )}

      {requests.isError && (
        <View style={styles.inlineErrorBox}>
          <Text accessibilityRole="alert" style={styles.inlineErrorText}>
            Could not load requests.
          </Text>
          <Action
            label="Retry loading requests"
            variant="secondary"
            onPress={() => void requests.refetch()}
          />
        </View>
      )}

      {requests.data?.length === 0 && (
        <View style={styles.emptyHistoryBox}>
          <Text style={styles.emptyHistoryTitle}>No requests yet.</Text>
          <Text style={styles.emptyHistoryCopy}>
            Any support or deletion requests you submit will appear here with
            live status updates.
          </Text>
        </View>
      )}

      {requests.data && requests.data.length > 0 && (
        <View style={styles.requestList}>
          {requests.data.map((r) => {
            const badge = STATUS_BADGE[r.status] ?? {
              bg: '#F3F4F6',
              border: '#D1D5DB',
              fg: '#374151',
            };
            return (
              <View key={r.id} style={styles.requestItem}>
                <View style={styles.requestTopRow}>
                  <Text style={styles.requestKind}>
                    {r.kind === 'ACCOUNT_DELETION'
                      ? 'Account deletion'
                      : 'Support'}
                  </Text>
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: badge.bg, borderColor: badge.border },
                    ]}
                  >
                    <Text style={[styles.statusPillText, { color: badge.fg }]}>
                      {r.status.replaceAll('_', ' ')}
                    </Text>
                  </View>
                </View>
                <Text selectable style={styles.refText}>
                  Reference: {r.id}
                </Text>
                <Text style={styles.requestDetails}>{r.details}</Text>
                {r.resolution && (
                  <View style={styles.resolutionBox}>
                    <Text style={styles.resolutionLabel}>Support response</Text>
                    <Text style={styles.resolutionText}>{r.resolution}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );

  return (
    <Screen branded={Platform.OS !== 'web'}>
      {/* Intro Header Card */}
      <View style={[styles.headerCard, isCompact && styles.cardCompact]}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>SUPPORT & PRIVACY</Text>
        </View>
        <Text accessibilityRole="header" style={styles.pageTitle}>
          Support & account requests
        </Text>
        <Text style={styles.subtitle}>
          For help, contact{' '}
          <Text style={styles.emailHighlight}>labourly.work@gmail.com</Text>. Do
          not include passwords, verification codes or payment-card details.
        </Text>
      </View>

      {/* Main Content: 2-column on wide desktop web, stacked on mobile */}
      <View style={[styles.grid, isWide && styles.gridWide]}>
        <View style={[styles.mainCol, isWide && styles.mainColWide]}>
          {formCard}
        </View>
        <View style={[styles.sideCol, isWide && styles.sideColWide]}>
          {historyCard}
          <View style={[styles.tipCard, isCompact && styles.cardCompact]}>
            <Text style={styles.tipTitle}>Helpful links</Text>
            <View style={styles.tipActions}>
              <Action
                label="Privacy Policy"
                variant="secondary"
                onPress={() => void openLegalDocument('privacy')}
              />
              <Action
                label="Terms & Conditions"
                variant="secondary"
                onPress={() => void openLegalDocument('terms')}
              />
            </View>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    gap: 8,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: '#92400E',
  },
  pageTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4B5563',
  },
  emailHighlight: {
    fontWeight: '800',
    color: palette.ink,
  },
  grid: {
    gap: 16,
  },
  gridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
  },
  mainCol: {
    gap: 16,
  },
  mainColWide: {
    flex: 1.25,
    minWidth: 0,
  },
  sideCol: {
    gap: 16,
  },
  sideColWide: {
    flex: 0.9,
    minWidth: 300,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    gap: 14,
  },
  cardCompact: {
    padding: 15,
    borderRadius: 16,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modeRowCompact: {
    flexDirection: 'column',
  },
  modeBtn: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
    gap: 4,
  },
  modeBtnInactive: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E5E7EB',
  },
  modeBtnSupportActive: {
    backgroundColor: '#FFFBEB',
    borderColor: '#E5B400',
  },
  modeBtnDeleteActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#EF4444',
  },
  modeBtnTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: palette.ink,
  },
  modeBtnTitleActive: {
    color: palette.ink,
  },
  modeBtnTitleMuted: {
    color: '#374151',
  },
  modeBtnTitleDelete: {
    color: '#991B1B',
  },
  modeBtnHint: {
    fontSize: 12,
    lineHeight: 17,
    color: '#6B7280',
  },
  modeBtnHintSupportActive: {
    color: '#78350F',
  },
  modeBtnHintDelete: {
    color: '#991B1B',
  },
  helperText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#4B5563',
  },
  dangerBox: {
    padding: 16,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    gap: 10,
  },
  dangerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#991B1B',
  },
  dangerCopy: {
    fontSize: 13,
    lineHeight: 19,
    color: '#7F1D1D',
  },
  fieldGroup: {
    gap: 4,
  },
  textarea: {
    minHeight: 112,
    textAlignVertical: 'top',
  },
  charCount: {
    fontSize: 11.5,
    color: '#6B7280',
    textAlign: 'right',
  },
  deletionActions: {
    gap: 10,
  },
  noticeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  noticeBoxSuccess: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  noticeBoxError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  noticeText: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  noticeTextSuccess: {
    color: '#065F46',
  },
  noticeTextError: {
    color: '#991B1B',
  },
  inlineErrorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  inlineErrorText: {
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '600',
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: palette.ink,
  },
  countPill: {
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: palette.ink,
  },
  bodyText: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
  },
  mutedText: {
    fontSize: 13.5,
    color: '#6B7280',
  },
  emptyHistoryBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyHistoryTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
  },
  emptyHistoryCopy: {
    fontSize: 13,
    lineHeight: 19,
    color: '#6B7280',
    textAlign: 'center',
  },
  requestList: {
    gap: 10,
  },
  requestItem: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  requestTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  requestKind: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  refText: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '600',
  },
  requestDetails: {
    fontSize: 13.5,
    lineHeight: 19,
    color: '#1F2937',
  },
  resolutionBox: {
    marginTop: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  resolutionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#065F46',
  },
  resolutionText: {
    fontSize: 13,
    color: '#064E3B',
    lineHeight: 18,
  },
  tipCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 18,
    gap: 10,
  },
  tipTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
  },
  tipActions: {
    gap: 8,
  },
  disabledOpacity: {
    opacity: 0.65,
  },
});
