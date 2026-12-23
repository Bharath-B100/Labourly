import { AnimatedPressable } from '../../../components/ui';
import { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  openBookingDispute,
  type DisputeReasonCode,
} from '../../../api/disputes';
import { useAppLanguage } from '../../../hooks/useAppLanguage';
import { pickAndUploadPhoto } from '../../../utils/imagePicker';

const REASONS: { code: DisputeReasonCode; icon: string; label: string }[] = [
  { code: 'INCOMPLETE_WORK', icon: '🧱', label: 'Work Incomplete' },
  { code: 'QUALITY_ISSUE', icon: '🔧', label: 'Rework / Quality' },
  { code: 'NO_SHOW', icon: '⏰', label: 'Worker Did Not Come' },
  { code: 'DAMAGE', icon: '⚠️', label: 'Property Damage' },
  { code: 'OVERCHARGE', icon: '₹', label: 'Extra Cash Demanded' },
  { code: 'OTHER', icon: '💬', label: 'Other Issue' },
];

export default function OpenDisputeWizardScreen() {
  const router = useRouter();
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { t } = useAppLanguage();

  const [reason, setReason] = useState<DisputeReasonCode>('QUALITY_ISSUE');
  const [description, setDescription] = useState('');
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const handleAttachPhoto = async () => {
    try {
      const uploaded = await pickAndUploadPhoto({
        entityType: 'DISPUTE_EVIDENCE',
        entityId: bookingId,
      });
      if (uploaded) {
        setMediaIds((prev) => [...prev, uploaded.id]);
        Alert.alert('Photo Added', 'Photo evidence attached.');
      }
    } catch (e: unknown) {
      Alert.alert(
        'Upload failed',
        e instanceof Error ? e.message : 'Unable to upload photo.',
      );
    }
  };

  const handleSubmit = async () => {
    if (!bookingId) return;
    if (description.trim().length < 10) {
      Alert.alert(
        'Add short details',
        'Please describe the issue in at least 10 characters.',
      );
      return;
    }
    setSubmitting(true);
    try {
      await openBookingDispute(bookingId, {
        reasonCode: reason,
        description: description.trim(),
        mediaIds,
      });
      Alert.alert(
        'Issue Submitted',
        'Remaining escrow payout is paused. The worker has 24 hours to respond or offer free rework.',
      );
      router.back();
    } catch (e: unknown) {
      Alert.alert(
        'Could not open dispute',
        e instanceof Error ? e.message : 'Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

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
          gap: 14,
          paddingBottom: 40,
          width: '100%',
          maxWidth: 820,
          alignSelf: 'center',
        }}
      >
        <Text style={{ fontSize: 22, fontWeight: '900', color: '#202326' }}>
          🛠️ {t('reportWorkIssue', 'Work Issue / Request Rework')}
        </Text>
        <Text style={{ color: '#475569', fontSize: 14 }}>
          {t(
            'escrowPausedForDispute',
            'Remaining wage held safely while issue is reviewed.',
          )}
        </Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {REASONS.map((item) => {
            const active = reason === item.code;
            return (
              <AnimatedPressable
                key={item.code}
                accessibilityRole="button"
                onPress={() => setReason(item.code)}
                style={{
                  minWidth: 140,
                  flexGrow: 1,
                  flexBasis: '45%',
                  minHeight: 68,
                  borderRadius: 16,
                  padding: 12,
                  borderWidth: 2,
                  borderColor: active ? '#202326' : '#E2E8F0',
                  backgroundColor: active ? '#FFCC25' : '#FFFFFF',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: 20 }}>{item.icon}</Text>
                <Text
                  style={{
                    fontSize: 13.5,
                    fontWeight: '800',
                    color: '#202326',
                  }}
                >
                  {item.label}
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>

        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="What needs fixing or completion?"
          placeholderTextColor="#64748B"
          multiline
          style={{
            backgroundColor: '#FFFFFF',
            borderWidth: 1.5,
            borderColor: '#CBD5E1',
            borderRadius: 16,
            padding: 14,
            minHeight: 110,
            textAlignVertical: 'top',
            fontSize: 15,
            color: '#202326',
          }}
        />

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={t('uploadSitePhoto', 'Upload Site Photo')}
          onPress={() => void handleAttachPhoto()}
          style={{
            minHeight: 52,
            borderRadius: 14,
            backgroundColor: '#FFFFFF',
            borderWidth: 1.5,
            borderColor: '#CBD5E1',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#202326', fontWeight: '800', fontSize: 15 }}>
            📷 {t('uploadSitePhoto', 'Upload Site Photo')} ({mediaIds.length})
          </Text>
        </AnimatedPressable>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={t('submitDispute', 'Submit Issue & Pause Payout')}
          disabled={submitting}
          onPress={() => void handleSubmit()}
          style={{
            minHeight: 56,
            borderRadius: 16,
            backgroundColor: '#202326',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#FFCC25', fontWeight: '900', fontSize: 16 }}>
            {submitting
              ? 'Submitting…'
              : t('submitDispute', 'Submit Issue & Pause Payout')}
          </Text>
        </AnimatedPressable>
      </ScrollView>
    </SafeAreaView>
  );
}
