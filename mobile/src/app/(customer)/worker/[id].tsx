import { useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  getMyRequirements,
  getWorkerDetails,
  inviteWorkerToRequirement,
  type RequirementView,
} from '../../../api/marketplace';
import { getMyBookings } from '../../../api/quotations';
import {
  getWorkerRatingSummary,
  type WorkerRatingSummary,
} from '../../../api/reviews';
import {
  listEntityMedia,
  resolveMediaUrl,
  type MediaAssetView,
} from '../../../api/media';
import { useSession } from '../../../auth/session';
import {
  Action,
  EmptyState,
  Loading,
  Screen,
  AnimatedPressable,
} from '../../../components/ui';
import { GlassCard, palette } from '../../../components/theme';
import { SaveWorkerButton } from '../../../components/SaveWorkerButton';
import { PhotoGalleryStrip } from '../../../components/PhotoGalleryStrip';
import { getDefaultWorkerAvatar } from '../../../assets/defaultAvatars';
import { formatNetworkError } from '../../../utils/networkError';

export default function WorkerDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((state) => state.session?.userId);
  const router = useRouter();
  const [reviewsSummary, setReviewsSummary] =
    useState<WorkerRatingSummary | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [portfolioPhotos, setPortfolioPhotos] = useState<
    MediaAssetView[] | null
  >(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [openJobs, setOpenJobs] = useState<RequirementView[] | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [invitingJobId, setInvitingJobId] = useState<string | null>(null);
  const [invitedJobIds, setInvitedJobIds] = useState<Record<string, boolean>>(
    {},
  );

  const query = useQuery({
    queryKey: ['worker-profile', userId, id],
    queryFn: () => getWorkerDetails(id),
    enabled: !!id && !!userId,
  });

  if (!id)
    return (
      <Screen>
        <EmptyState
          title="Worker unavailable"
          description="This worker link is incomplete. Return to Workers and choose a profile."
        />
      </Screen>
    );

  if (query.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );

  if (query.isError)
    return (
      <Screen>
        <EmptyState
          title="Unable to load this worker"
          description={formatNetworkError(
            query.error,
            'Could not load this worker. Please try again.',
          )}
        />
        <Action
          label="Retry"
          onPress={() => {
            void query.refetch();
          }}
        />
      </Screen>
    );

  const worker = query.data;
  const hasVerifiedRating =
    worker.averageRating != null && (worker.reviewCount ?? 0) > 0;

  const handleLoadReviews = async () => {
    if (!id || loadingReviews) return;
    setLoadingReviews(true);
    setReviewsError(null);
    try {
      const data = await getWorkerRatingSummary(id);
      setReviewsSummary(data);
    } catch (err: unknown) {
      setReviewsError(formatNetworkError(err, 'Unable to load reviews.'));
    } finally {
      setLoadingReviews(false);
    }
  };

  const handleLoadPortfolioPhotos = async () => {
    if (!id || loadingPhotos) return;
    setLoadingPhotos(true);
    try {
      const photos = await listEntityMedia('WORKER_PORTFOLIO', id);
      setPortfolioPhotos(photos);
    } catch {
      setPortfolioPhotos([]);
    } finally {
      setLoadingPhotos(false);
    }
  };

  const handleOpenInviteJobs = async () => {
    if (loadingJobs) return;
    setLoadingJobs(true);
    try {
      const page = await getMyRequirements(0, 20);
      setOpenJobs((page.items ?? []).filter((r) => r.status === 'OPEN'));
    } catch (err: unknown) {
      Alert.alert(
        'Could not load your jobs',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setLoadingJobs(false);
    }
  };

  const handleSendInvite = async (requirementId: string, title: string) => {
    if (!id) return;
    setInvitingJobId(requirementId);
    try {
      await inviteWorkerToRequirement(requirementId, id);
      setInvitedJobIds((prev) => ({ ...prev, [requirementId]: true }));
      Alert.alert(
        'Invitation sent',
        `${worker.name} has been notified about "${title}".`,
      );
    } catch (err: unknown) {
      Alert.alert(
        'Could not send invite',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setInvitingJobId(null);
    }
  };

  const handleMessageOrCall = async () => {
    try {
      const bookings = await getMyBookings();
      const matching = bookings.find(
        (b) => b.workerId === id && b.status !== 'CANCELLED',
      );
      if (matching) {
        router.push({
          pathname: '/(customer)/chat',
          params: { bookingId: matching.id },
        });
        return;
      }
    } catch {
      // handled
    }

    Alert.alert(
      'Booking chat',
      `Text messaging with ${worker.name} is available after a quotation is accepted. Voice and video calls are not available yet.\n\nPost your requirement to receive a tailored quotation!`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Post Requirement',
          onPress: () => router.push('/(customer)/post'),
        },
        {
          text: 'Open Chat',
          onPress: () => router.push('/(customer)/chat'),
        },
      ],
    );
  };

  return (
    <Screen branded={false}>
      <Image
        accessibilityLabel={`${worker.name} profile photo`}
        source={
          resolveMediaUrl(worker.profilePhotoUrl)
            ? { uri: resolveMediaUrl(worker.profilePhotoUrl)! }
            : getDefaultWorkerAvatar(worker.trade)
        }
        resizeMode="cover"
        style={{
          width: '100%',
          height: 280,
          borderRadius: 16,
          backgroundColor: palette.grey,
        }}
      />
      <View style={{ gap: 8 }}>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 28, fontWeight: '700', color: palette.ink }}
        >
          {worker.name}
        </Text>
        <Text style={{ fontSize: 16, color: palette.ink }}>
          {worker.trade} · {worker.experienceYears} years of experience
        </Text>
        <Text style={{ color: palette.ink }}>
          {worker.workerType === 'TEAM'
            ? `Team · ${worker.teamSize ?? 'Unspecified'} workers`
            : 'Individual worker'}
        </Text>
        {worker.passportTier && worker.passportTier !== 'STARTER' && (
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: '#ECFDF5',
              borderColor: '#10B981',
              borderWidth: 1.5,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text style={{ color: '#065F46', fontWeight: '800', fontSize: 13 }}>
              {worker.passportTier === 'GOLD'
                ? '🥇 Gold'
                : worker.passportTier === 'SILVER'
                  ? '🥈 Silver'
                  : '🥉 Bronze'}{' '}
              Verified Work Passport
              {typeof worker.verifiedDays === 'number' &&
              worker.verifiedDays > 0
                ? ` · ${worker.verifiedDays} verified days`
                : ''}
            </Text>
          </View>
        )}
        {hasVerifiedRating ? (
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: '#FFFBEB',
              borderColor: '#FDE68A',
              borderWidth: 1.5,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text
              style={{
                fontSize: 15,
                fontWeight: '800',
                color: '#92400E',
              }}
            >
              ⭐ {worker.averageRating!.toFixed(1)} ({worker.reviewCount}{' '}
              {worker.reviewCount === 1
                ? 'verified review'
                : 'verified reviews'}
              )
            </Text>
          </View>
        ) : (
          <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>
            No completed booking reviews yet
          </Text>
        )}
      </View>
      <SaveWorkerButton workerId={id} />

      {/* Action: Direct Message & Call */}
      <Action
        label={`💬 Message ${worker.name}`}
        variant="secondary"
        onPress={handleMessageOrCall}
      />

      {/* Action: Direct Invite to one of customer's open jobs */}
      <Action
        label={
          loadingJobs
            ? 'Loading your open jobs...'
            : `📩 Invite ${worker.name} to an Open Job`
        }
        variant="secondary"
        onPress={() => void handleOpenInviteJobs()}
      />
      {openJobs !== null && (
        <View
          style={{
            backgroundColor: palette.white,
            borderColor: palette.grey,
            borderWidth: 1.5,
            borderRadius: 14,
            padding: 14,
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: '800', color: palette.ink }}>
            Choose an open job to invite {worker.name}
          </Text>
          {openJobs.length === 0 ? (
            <Text style={{ fontSize: 13.5, color: '#64748B' }}>
              You have no open requirements yet. Post a requirement first to
              invite {worker.name}.
            </Text>
          ) : (
            openJobs.map((job) => {
              const sent = invitedJobIds[job.id];
              const sending = invitingJobId === job.id;
              return (
                <View
                  key={job.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    paddingVertical: 8,
                    borderTopWidth: 1,
                    borderColor: palette.grey,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontWeight: '700',
                        color: palette.ink,
                        fontSize: 14,
                      }}
                    >
                      {job.title}
                    </Text>
                    <Text style={{ fontSize: 12, color: '#64748B' }}>
                      {job.trade} · {job.city}
                    </Text>
                  </View>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={`Send invite for ${job.title}`}
                    disabled={sent || sending}
                    onPress={() => void handleSendInvite(job.id, job.title)}
                    style={{
                      backgroundColor: sent ? '#DCFCE7' : palette.yellow,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: '800',
                        fontSize: 12.5,
                        color: sent ? '#166534' : palette.ink,
                      }}
                    >
                      {sent ? '✓ Invited' : sending ? 'Sending...' : 'Invite'}
                    </Text>
                  </AnimatedPressable>
                </View>
              );
            })
          )}
        </View>
      )}

      <GlassCard style={{ gap: 8, backgroundColor: palette.grey }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: palette.ink }}>
          Rates agreed by quotation
        </Text>
        <Text style={{ color: palette.ink, lineHeight: 22 }}>
          Publish your requirement to receive eligible workers’ quotations.
          Accept a quotation to create a booking after schedule checks.
        </Text>
      </GlassCard>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: palette.ink }}>
          Skills & location
        </Text>
        <Text style={{ color: palette.ink }}>
          {worker.skills.length
            ? worker.skills.join(' · ')
            : 'No skills listed'}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {worker.skills.map((skill) => (
            <View
              key={skill}
              style={{
                backgroundColor: palette.grey,
                padding: 10,
                borderRadius: 10,
              }}
            >
              <Text style={{ color: palette.ink }}>{skill}</Text>
            </View>
          ))}
        </View>
        <Text style={{ color: palette.ink }}>
          {[worker.city, worker.district, worker.state]
            .filter(Boolean)
            .join(', ')}
        </Text>
      </View>
      <Text style={{ color: palette.ink }}>
        Worker-declared availability:{' '}
        {worker.availability.toLowerCase().replaceAll('_', ' ')}. Availability
        for your dates is checked before booking.
      </Text>
      {/* Worker Portfolio Photos (lazy-loaded on tap) */}
      {portfolioPhotos !== null ? (
        <PhotoGalleryStrip
          title="Work Photos"
          photos={portfolioPhotos}
          emptyLabel={`No work sample photos uploaded yet by ${worker.name}.`}
        />
      ) : (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="View worker portfolio photos"
          onPress={() => void handleLoadPortfolioPhotos()}
          style={{
            backgroundColor: palette.white,
            borderColor: palette.grey,
            borderWidth: 1.5,
            borderRadius: 14,
            padding: 14,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Text
            style={{ fontSize: 15.5, fontWeight: '700', color: palette.ink }}
          >
            📷 Past Work Photos
          </Text>
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#B45309' }}>
            {loadingPhotos ? 'Loading...' : 'View photos →'}
          </Text>
        </AnimatedPressable>
      )}

      {/* Verified Customer Reviews (loaded on tap to stay lightweight) */}
      <View
        style={{
          backgroundColor: palette.white,
          borderColor: palette.grey,
          borderWidth: 1.5,
          borderRadius: 16,
          padding: 14,
          gap: 10,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Text style={{ fontSize: 17, fontWeight: '800', color: palette.ink }}>
            ⭐ Verified Job Reviews
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Load verified reviews"
            onPress={() => void handleLoadReviews()}
            style={{
              backgroundColor: palette.yellow,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 10,
            }}
          >
            <Text
              style={{ fontWeight: '800', color: palette.ink, fontSize: 13 }}
            >
              {loadingReviews
                ? 'Loading...'
                : reviewsSummary
                  ? 'Refresh'
                  : 'See reviews'}
            </Text>
          </AnimatedPressable>
        </View>
        {reviewsError && (
          <Text style={{ color: '#B91C1C', fontSize: 13 }}>{reviewsError}</Text>
        )}
        {reviewsSummary &&
          (reviewsSummary.recentReviews.length === 0 ? (
            <Text style={{ color: '#64748B', fontSize: 13.5 }}>
              No completed job reviews submitted yet for {worker.name}.
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {reviewsSummary.recentReviews.map((rev) => (
                <View
                  key={rev.id}
                  style={{
                    backgroundColor: '#F9FAFB',
                    borderRadius: 12,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: palette.grey,
                    gap: 4,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: '700',
                        color: palette.ink,
                        fontSize: 14,
                      }}
                    >
                      {rev.reviewerName}
                    </Text>
                    <Text
                      style={{
                        fontWeight: '800',
                        color: '#B45309',
                        fontSize: 13,
                      }}
                    >
                      {'⭐'.repeat(Math.max(1, Math.min(5, rev.rating)))} (
                      {rev.rating}/5)
                    </Text>
                  </View>
                  {rev.comment ? (
                    <Text style={{ color: '#374151', fontSize: 13.5 }}>
                      “{rev.comment}”
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ))}
      </View>

      <Text style={{ color: palette.ink, lineHeight: 22 }}>
        Government identity/KYC verification is not available in this version. A
        development profile approval is not verified identity.
      </Text>
      <Action
        label="Post a requirement"
        onPress={() => router.push('/(customer)/post')}
      />
    </Screen>
  );
}
