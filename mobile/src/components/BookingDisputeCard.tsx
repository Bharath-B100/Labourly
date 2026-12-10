import { AnimatedPressable } from './ui';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  getBookingDispute,
  respondToDispute,
  type DisputeView,
} from '../api/disputes';
import { formatPaiseInr } from '../api/payments';
import { pickAndUploadPhoto } from '../utils/imagePicker';
import { environment } from '../api/client';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAppLanguage } from '../hooks/useAppLanguage';

function formatSlaHint(targetIso: string, overdue: boolean): string {
  if (overdue) return 'SLA Overdue';
  const diffMs = new Date(targetIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Due now';
  const hours = Math.max(1, Math.ceil(diffMs / 3_600_000));
  return `${hours}h remaining`;
}

export function BookingDisputeCard({
  bookingId,
  bookingStatus,
  isCustomer,
  onUpdated,
  enabledOverride,
}: {
  bookingId: string;
  bookingStatus: string;
  isCustomer: boolean;
  onUpdated?: () => void;
  enabledOverride?: boolean;
}) {
  const router = useRouter();
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const enabled = enabledOverride ?? features.disputesEnabled;

  const [dispute, setDispute] = useState<DisputeView | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [note, setNote] = useState('');
  const [offerRework, setOfferRework] = useState(false);
  const [uploadedMediaIds, setUploadedMediaIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const data = await getBookingDispute(bookingId);
      setDispute(data);
    } catch {
      // swallow transient errors cleanly
    } finally {
      setLoading(false);
    }
  }, [bookingId, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void getBookingDispute(bookingId)
      .then((data) => {
        if (mounted) setDispute(data);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [bookingId, enabled]);

  if (!enabled) return null;

  const eligibleToOpen =
    isCustomer &&
    !dispute &&
    (bookingStatus === 'CONFIRMED' ||
      bookingStatus === 'IN_PROGRESS' ||
      bookingStatus === 'COMPLETED');

  if (loading && !dispute) {
    return (
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 16,
          padding: 14,
          marginBottom: 14,
          borderWidth: 1.5,
          borderColor: '#E5E7EB',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <ActivityIndicator size="small" color="#202326" />
        <Text style={{ color: '#202326', fontWeight: '700' }}>
          Checking dispute & rework status…
        </Text>
      </View>
    );
  }

  if (!dispute) {
    if (!eligibleToOpen) return null;
    return (
      <View style={{ marginBottom: 14 }}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={t(
            'reportWorkIssue',
            'Work Issue / Request Rework',
          )}
          onPress={() => router.push(`/(customer)/dispute/${bookingId}`)}
          style={{
            minHeight: 54,
            borderRadius: 16,
            backgroundColor: '#FEF2F2',
            borderWidth: 1.5,
            borderColor: '#FECACA',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 16,
          }}
        >
          <Text style={{ color: '#991B1B', fontWeight: '800', fontSize: 15 }}>
            🛠️ {t('reportWorkIssue', 'Work Issue / Request Rework')}
          </Text>
        </AnimatedPressable>
      </View>
    );
  }

  const canWorkerRespond =
    !isCustomer &&
    (dispute.status === 'OPEN' || dispute.status === 'WORKER_RESPONDED');

  const handleUploadPhoto = async () => {
    try {
      const uploaded = await pickAndUploadPhoto({
        entityType: 'DISPUTE_EVIDENCE',
        entityId: dispute.id,
      });
      if (uploaded) {
        setUploadedMediaIds((prev) => [...prev, uploaded.id]);
        Alert.alert('Photo Ready', 'Site photo attached for your response.');
      }
    } catch (e: unknown) {
      Alert.alert(
        'Upload failed',
        e instanceof Error ? e.message : 'Unable to upload photo.',
      );
    }
  };

  const handleWorkerSubmit = async () => {
    if (note.trim().length < 5 && !offerRework) {
      Alert.alert(
        'Response required',
        'Explain your work status or toggle Offer Free Rework.',
      );
      return;
    }
    setSubmitting(true);
    try {
      await respondToDispute(dispute.id, {
        responseNote: note.trim(),
        offerFreeRework: offerRework,
        mediaIds: uploadedMediaIds,
      });
      setNote('');
      setUploadedMediaIds([]);
      await reload();
      onUpdated?.();
      Alert.alert('Submitted', 'Your response and evidence have been logged.');
    } catch (e: unknown) {
      Alert.alert(
        'Unable to submit',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setSubmitting(false);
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
        borderColor: dispute.status === 'RESOLVED' ? '#16A34A' : '#EF4444',
        gap: 10,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
          ⚖️ Dispute: {dispute.reasonCode.replace(/_/g, ' ')}
        </Text>
        <View
          style={{
            backgroundColor:
              dispute.status === 'RESOLVED' ? '#ECFDF5' : '#FEF2F2',
            borderColor: dispute.status === 'RESOLVED' ? '#16A34A' : '#EF4444',
            borderWidth: 1,
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              fontWeight: '800',
              color: dispute.status === 'RESOLVED' ? '#14532D' : '#991B1B',
            }}
          >
            {dispute.status.replace(/_/g, ' ')}
          </Text>
        </View>
      </View>

      <Text style={{ color: '#334155', fontSize: 13.5, lineHeight: 19 }}>
        {dispute.description}
      </Text>

      {dispute.status !== 'RESOLVED' && (
        <View
          style={{
            backgroundColor: '#FFFBEB',
            borderRadius: 12,
            padding: 10,
            gap: 4,
          }}
        >
          <Text style={{ color: '#92400E', fontSize: 12.5, fontWeight: '700' }}>
            🛡️{' '}
            {t(
              'escrowPausedForDispute',
              'Remaining wage held safely while issue is reviewed.',
            )}
          </Text>
          <Text style={{ color: '#B45309', fontSize: 12 }}>
            {dispute.status === 'OPEN'
              ? `Worker Response SLA: ${formatSlaHint(dispute.slaRespondBy, dispute.respondOverdue)}`
              : `Resolution SLA: ${formatSlaHint(dispute.slaResolveBy, dispute.resolveOverdue)}`}
          </Text>
        </View>
      )}

      {dispute.workerResponseNote && (
        <View
          style={{
            backgroundColor: '#F8FAFC',
            borderRadius: 12,
            padding: 10,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: '800', color: '#202326' }}>
            Worker Response{' '}
            {dispute.reworkOffered ? '· 🛠️ Free Rework Offered' : ''}
          </Text>
          <Text style={{ fontSize: 13, color: '#334155' }}>
            {dispute.workerResponseNote}
          </Text>
        </View>
      )}

      {dispute.evidence.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {dispute.evidence
            .filter((e) => e.mediaUrl)
            .map((e) => (
              <Image
                key={e.id}
                source={{ uri: `${environment.apiUrl}${e.mediaUrl}` }}
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 10,
                  backgroundColor: '#E2E8F0',
                }}
              />
            ))}
        </View>
      )}

      {dispute.status === 'RESOLVED' && (
        <View
          style={{
            backgroundColor: '#ECFDF5',
            borderRadius: 12,
            padding: 12,
            gap: 4,
          }}
        >
          <Text style={{ color: '#065F46', fontWeight: '800', fontSize: 13.5 }}>
            ✓ Resolved: {dispute.resolutionType?.replace(/_/g, ' ')}
          </Text>
          {dispute.resolutionNote && (
            <Text style={{ color: '#14532D', fontSize: 13 }}>
              {dispute.resolutionNote}
            </Text>
          )}
          {(dispute.workerReleasePaise > 0 ||
            dispute.customerRefundPaise > 0) && (
            <Text
              style={{ color: '#065F46', fontSize: 12.5, fontWeight: '700' }}
            >
              Worker: {formatPaiseInr(dispute.workerReleasePaise)} · Customer
              Refund: {formatPaiseInr(dispute.customerRefundPaise)}
            </Text>
          )}
        </View>
      )}

      {canWorkerRespond && (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: '#E2E8F0',
            paddingTop: 10,
            gap: 10,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text style={{ fontWeight: '700', color: '#202326', fontSize: 14 }}>
              🛠️ {t('offerFreeRework', 'Offer Free Rework')}
            </Text>
            <Switch value={offerRework} onValueChange={setOfferRework} />
          </View>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Explain your work or propose a rework visit..."
            placeholderTextColor="#64748B"
            multiline
            style={{
              borderWidth: 1.5,
              borderColor: '#CBD5E1',
              borderRadius: 12,
              padding: 10,
              minHeight: 72,
              textAlignVertical: 'top',
              color: '#202326',
            }}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t('uploadSitePhoto', 'Upload Site Photo')}
              onPress={() => void handleUploadPhoto()}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#F8FAFC',
                borderWidth: 1.5,
                borderColor: '#CBD5E1',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{ color: '#202326', fontWeight: '700', fontSize: 13 }}
              >
                📷 {t('uploadSitePhoto', 'Upload Site Photo')} (
                {uploadedMediaIds.length})
              </Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t(
                'sendWorkerResponse',
                'Submit Response & Evidence',
              )}
              disabled={submitting}
              onPress={() => void handleWorkerSubmit()}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: '#FFCC25',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{ color: '#202326', fontWeight: '800', fontSize: 13 }}
              >
                {submitting
                  ? 'Sending…'
                  : t('sendWorkerResponse', 'Submit Response & Evidence')}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      )}
    </View>
  );
}
