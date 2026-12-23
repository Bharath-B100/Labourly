import { Ionicons } from '@expo/vector-icons';
import { AnimatedPressable } from './ui';
import { View, Text, Image, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import type { WorkerCard as WorkerCardType } from '../api/marketplace';
import { palette } from './theme';
import { resolveMediaUrl } from '../api/media';
import { SaveWorkerButton } from './SaveWorkerButton';

export function WorkerCard({ worker }: { worker: WorkerCardType }) {
  const router = useRouter();
  const isAvailable = worker.availability === 'AVAILABLE';
  const availability =
    {
      AVAILABLE: 'Available — confirm dates when hiring',
      BUSY: 'Currently busy',
      UNAVAILABLE: 'Currently unavailable',
    }[worker.availability] ?? 'Availability not provided';
  return (
    <View style={styles.card}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`View ${worker.name}, ${worker.trade}`}
        onPress={() => router.push(`/(customer)/worker/${worker.id}`)}
        style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
      >
        {resolveMediaUrl(worker.profilePhotoUrl) ? (
          <Image
            source={{ uri: resolveMediaUrl(worker.profilePhotoUrl)! }}
            style={styles.avatar}
          />
        ) : (
          <View style={[styles.avatar, styles.placeholder]}>
            <Text style={styles.initial}>
              {worker.name?.trim().charAt(0).toUpperCase() || '?'}
            </Text>
          </View>
        )}
        <View style={styles.details}>
          <Text style={styles.name}>{worker.name}</Text>
          {worker.passportTier && worker.passportTier !== 'STARTER' && (
            <View style={styles.passportBadge}>
              <Text style={styles.passportBadgeText}>
                {worker.passportTier === 'GOLD'
                  ? '🥇'
                  : worker.passportTier === 'SILVER'
                    ? '🥈'
                    : '🥉'}{' '}
                {worker.passportTier} Passport
                {typeof worker.verifiedDays === 'number' &&
                worker.verifiedDays > 0
                  ? ` · ${worker.verifiedDays} verified days`
                  : ''}
              </Text>
            </View>
          )}
          {worker.averageRating != null && (worker.reviewCount ?? 0) > 0 && (
            <View style={styles.ratingBadge}>
              <Text style={styles.ratingText}>
                ⭐ {worker.averageRating.toFixed(1)} ({worker.reviewCount}{' '}
                {worker.reviewCount === 1 ? 'review' : 'reviews'})
              </Text>
            </View>
          )}
          <Text style={styles.meta}>
            {worker.trade} · {worker.experienceYears} years experience
          </Text>
          <Text style={styles.meta}>
            {[worker.city, worker.state].filter(Boolean).join(', ')}
          </Text>
          <Text style={styles.priceHint}>Price by quotation</Text>

          <View style={styles.footerRow}>
            <View
              style={[
                styles.statusPill,
                isAvailable ? styles.statusAvailable : styles.statusMuted,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  isAvailable ? styles.dotAvailable : styles.dotMuted,
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  isAvailable
                    ? styles.statusTextAvailable
                    : styles.statusTextMuted,
                ]}
              >
                {availability}
              </Text>
            </View>

            <View style={styles.viewBtn}>
              <Text style={styles.viewBtnText}>View profile</Text>
              <Ionicons name="arrow-forward" size={14} color={palette.ink} />
            </View>
          </View>

          {!isAvailable && (
            <Text style={styles.meta}>Next available date not provided</Text>
          )}
        </View>
      </AnimatedPressable>
      <SaveWorkerButton key={worker.id} workerId={worker.id} compact />
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.white,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  profile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    minHeight: 48,
    minWidth: 0,
  },
  pressed: {
    opacity: 0.88,
  },
  avatar: { width: 64, height: 72, borderRadius: 14 },
  placeholder: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 24, fontWeight: '800', color: palette.ink },
  details: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 16.5, fontWeight: '800', color: palette.ink },
  meta: { fontSize: 13.5, color: '#4B5563' },
  priceHint: { fontSize: 13, fontWeight: '600', color: '#374151' },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '100%',
    flexShrink: 1,
  },
  statusAvailable: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  statusMuted: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotAvailable: {
    backgroundColor: '#16A34A',
  },
  dotMuted: {
    backgroundColor: '#6B7280',
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  statusTextAvailable: {
    color: '#065F46',
  },
  statusTextMuted: {
    color: '#374151',
  },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.yellow,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 34,
  },
  viewBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: palette.ink,
  },
  ratingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ratingText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400E',
  },
  passportBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  passportBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
  },
});
