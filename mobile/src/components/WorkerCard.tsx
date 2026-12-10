import { AnimatedPressable } from './ui';
import { View, Text, Image, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import type { WorkerCard as WorkerCardType } from '../api/marketplace';
import { palette } from './theme';
import { resolveMediaUrl } from '../api/media';
import { SaveWorkerButton } from './SaveWorkerButton';

export function WorkerCard({ worker }: { worker: WorkerCardType }) {
  const router = useRouter();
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
        style={styles.profile}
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
          <Text style={styles.text}>
            {worker.trade} · {worker.experienceYears} years experience
          </Text>
          <Text style={styles.text}>
            {[worker.city, worker.state].filter(Boolean).join(', ')}
          </Text>
          <Text style={styles.text}>Price by quotation</Text>
          <Text
            style={[
              styles.status,
              worker.availability === 'AVAILABLE' && styles.available,
            ]}
          >
            {availability}
          </Text>
          {worker.availability !== 'AVAILABLE' && (
            <Text style={styles.text}>Next available date not provided</Text>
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
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderColor: palette.grey,
    gap: 4,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  profile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minHeight: 48,
  },
  avatar: { width: 64, height: 76, borderRadius: 12 },
  placeholder: {
    backgroundColor: palette.grey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 26, fontWeight: '700', color: palette.ink },
  details: { flex: 1, minWidth: 0, gap: 5 },
  name: { fontSize: 16, fontWeight: '700', color: palette.ink },
  text: { fontSize: 13, color: palette.ink },
  status: {
    color: palette.ink,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 4,
  },
  available: {
    backgroundColor: palette.yellow,
    borderRadius: 6,
    paddingHorizontal: 6,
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
