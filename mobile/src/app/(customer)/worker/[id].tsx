import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
  AnimatedPressable,
  EmptyState,
  Loading,
  Screen,
} from '../../../components/ui';
import { palette } from '../../../components/theme';
import { SaveWorkerButton } from '../../../components/SaveWorkerButton';
import { PhotoGalleryStrip } from '../../../components/PhotoGalleryStrip';
import { getDefaultWorkerAvatar } from '../../../assets/defaultAvatars';
import { formatNetworkError } from '../../../utils/networkError';

export default function WorkerDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((state) => state.session?.userId);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const isCompact = width < 480;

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
  const isAvailable = worker.availability === 'AVAILABLE';
  const availabilityLabel =
    {
      AVAILABLE: 'Available for work',
      BUSY: 'Currently busy',
      UNAVAILABLE: 'Currently unavailable',
    }[worker.availability] ??
    worker.availability.toLowerCase().replaceAll('_', ' ');
  const locationText = [worker.city, worker.district, worker.state]
    .filter((part, idx, arr) => part && arr.indexOf(part) === idx)
    .join(', ');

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
      // handled below
    }

    Alert.alert(
      'Booking chat',
      `Text messaging, voice, and video calls with ${worker.name} are available once a quotation is accepted.\n\nPost your requirement to receive a tailored quotation!`,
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

  const actionCard = (
    <View style={styles.actionCard}>
      <View style={styles.quoteBanner}>
        <Ionicons name="pricetag-outline" size={18} color={palette.ink} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.quoteTitle}>Rates agreed by quotation</Text>
          <Text style={styles.quoteCopy}>
            Publish your requirement to receive eligible workers’ quotations.
            Accept a quotation to create a booking after schedule checks.
          </Text>
        </View>
      </View>

      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Post a requirement"
        onPress={() => router.push('/(customer)/post')}
        style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
      >
        <Ionicons name="add-circle" size={19} color={palette.ink} />
        <Text style={styles.primaryBtnText}>Post a requirement</Text>
      </AnimatedPressable>

      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={
          loadingJobs
            ? 'Loading your open jobs...'
            : `Invite ${worker.name} to an Open Job`
        }
        disabled={loadingJobs}
        onPress={() => void handleOpenInviteJobs()}
        style={({ pressed }) => [
          styles.secondaryBtn,
          loadingJobs && styles.disabledOpacity,
          pressed && !loadingJobs && styles.pressed,
        ]}
      >
        {loadingJobs ? (
          <ActivityIndicator size="small" color={palette.ink} />
        ) : (
          <Ionicons name="paper-plane-outline" size={17} color={palette.ink} />
        )}
        <Text style={styles.secondaryBtnText}>
          {loadingJobs
            ? 'Loading your open jobs...'
            : `Invite ${worker.name} to an Open Job`}
        </Text>
      </AnimatedPressable>

      <View style={styles.compactActionsRow}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Message ${worker.name}`}
          onPress={() => void handleMessageOrCall()}
          style={({ pressed }) => [
            styles.messageBtn,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={17}
            color={palette.ink}
          />
          <Text numberOfLines={1} style={styles.messageBtnText}>
            Message {worker.name}
          </Text>
        </AnimatedPressable>
        <SaveWorkerButton workerId={id} compact />
      </View>

      {openJobs !== null && (
        <View style={styles.inviteList}>
          <Text style={styles.inviteListTitle}>
            Choose an open job to invite {worker.name}
          </Text>
          {openJobs.length === 0 ? (
            <Text style={styles.mutedText}>
              You have no open requirements yet. Post a requirement first to
              invite {worker.name}.
            </Text>
          ) : (
            openJobs.map((job) => {
              const sent = invitedJobIds[job.id];
              const sending = invitingJobId === job.id;
              return (
                <View key={job.id} style={styles.inviteJobRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.inviteJobTitle}>{job.title}</Text>
                    <Text style={styles.inviteJobMeta}>
                      {job.trade} · {job.city}
                    </Text>
                  </View>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={`Send invite for ${job.title}`}
                    disabled={sent || sending}
                    onPress={() => void handleSendInvite(job.id, job.title)}
                    style={[
                      styles.inviteChipBtn,
                      sent && styles.inviteChipSent,
                    ]}
                  >
                    <Text
                      style={[
                        styles.inviteChipText,
                        sent && styles.inviteChipSentText,
                      ]}
                    >
                      {sent ? '✓ Invited' : sending ? 'Sending…' : 'Invite'}
                    </Text>
                  </AnimatedPressable>
                </View>
              );
            })
          )}
        </View>
      )}
    </View>
  );

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[
        styles.pageContent,
        isCompact && styles.pageContentCompact,
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.container, isWide && styles.containerRow]}>
        {/* Main Left Column */}
        <View style={styles.mainCol}>
          {/* Hero Profile Card */}
          <View style={[styles.heroCard, isCompact && styles.cardCompact]}>
            <View style={[styles.heroTop, !isWide && styles.heroTopMobile]}>
              <Image
                accessibilityLabel={`${worker.name} profile photo`}
                source={
                  resolveMediaUrl(worker.profilePhotoUrl)
                    ? { uri: resolveMediaUrl(worker.profilePhotoUrl)! }
                    : getDefaultWorkerAvatar(worker.trade)
                }
                resizeMode="cover"
                style={styles.avatar}
              />

              <View style={styles.heroMeta}>
                <View style={styles.badgeRow}>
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
                      {availabilityLabel}
                    </Text>
                  </View>

                  <View style={styles.typePill}>
                    <Ionicons
                      name={
                        worker.workerType === 'TEAM'
                          ? 'people-outline'
                          : 'person-outline'
                      }
                      size={13}
                      color="#374151"
                    />
                    <Text style={styles.typePillText}>
                      {worker.workerType === 'TEAM'
                        ? `Team · ${worker.teamSize ?? 'Unspecified'} workers`
                        : 'Individual worker'}
                    </Text>
                  </View>
                </View>

                <Text
                  accessibilityRole="header"
                  style={[styles.name, isCompact && styles.nameCompact]}
                >
                  {worker.name}
                </Text>

                <Text style={styles.subtitle}>
                  {worker.trade} · {worker.experienceYears} years of experience
                </Text>

                {!!locationText && (
                  <View style={styles.locRow}>
                    <Ionicons
                      name="location-outline"
                      size={15}
                      color="#4B5563"
                    />
                    <Text style={styles.locText}>{locationText}</Text>
                  </View>
                )}

                <View style={styles.badgeRow}>
                  {worker.passportTier && worker.passportTier !== 'STARTER' && (
                    <View style={styles.passportBadge}>
                      <Text style={styles.passportBadgeText}>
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
                    <View style={styles.ratingBadge}>
                      <Text style={styles.ratingText}>
                        ⭐ {worker.averageRating!.toFixed(1)} (
                        {worker.reviewCount}{' '}
                        {worker.reviewCount === 1
                          ? 'verified review'
                          : 'verified reviews'}
                        )
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.noReviewsText}>
                      No completed booking reviews yet
                    </Text>
                  )}
                </View>
              </View>
            </View>
          </View>

          {/* On narrow screens, show Hire/Contact Card directly below hero */}
          {!isWide && actionCard}

          {/* Skills & Service Area Card */}
          <View style={[styles.sectionCard, isCompact && styles.cardCompact]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <View style={styles.sectionIconBox}>
                  <Ionicons
                    name="construct-outline"
                    size={18}
                    color={palette.ink}
                  />
                </View>
                <Text style={styles.sectionTitle}>Skills & location</Text>
              </View>
            </View>

            {worker.skills.length > 0 ? (
              <View style={styles.skillsWrap}>
                {worker.skills.map((skill) => (
                  <View key={skill} style={styles.skillChip}>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={14}
                      color="#168A55"
                    />
                    <Text style={styles.skillChipText}>{skill}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.mutedText}>No skills listed yet.</Text>
            )}

            <View style={styles.availabilityBox}>
              <Ionicons name="calendar-outline" size={16} color="#4B5563" />
              <Text style={styles.availabilityNote}>
                Worker-declared availability:{' '}
                {worker.availability.toLowerCase().replaceAll('_', ' ')}.
                Availability for your dates is checked before booking.
              </Text>
            </View>
          </View>

          {/* Portfolio Photos Card */}
          {portfolioPhotos !== null ? (
            <PhotoGalleryStrip
              title="Work Photos"
              photos={portfolioPhotos}
              emptyLabel={`No work sample photos uploaded yet by ${worker.name}.`}
            />
          ) : (
            <View style={[styles.sectionCard, isCompact && styles.cardCompact]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <View style={styles.sectionIconBox}>
                    <Ionicons
                      name="images-outline"
                      size={18}
                      color={palette.ink}
                    />
                  </View>
                  <View style={styles.sectionTextCol}>
                    <Text style={styles.sectionTitle}>Past Work Photos</Text>
                    <Text style={styles.sectionSub}>
                      Browse completed project photos uploaded by {worker.name}
                    </Text>
                  </View>
                </View>
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="View worker portfolio photos"
                  disabled={loadingPhotos}
                  onPress={() => void handleLoadPortfolioPhotos()}
                  style={({ pressed }) => [
                    styles.inlineActionBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.inlineActionBtnText}>
                    {loadingPhotos ? 'Loading…' : 'View photos'}
                  </Text>
                  {!loadingPhotos && (
                    <Ionicons
                      name="arrow-forward"
                      size={14}
                      color={palette.ink}
                    />
                  )}
                </AnimatedPressable>
              </View>
            </View>
          )}

          {/* Verified Reviews Card */}
          <View style={[styles.sectionCard, isCompact && styles.cardCompact]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <View style={styles.sectionIconBox}>
                  <Ionicons name="star-outline" size={18} color={palette.ink} />
                </View>
                <View style={styles.sectionTextCol}>
                  <Text style={styles.sectionTitle}>Verified Job Reviews</Text>
                  <Text style={styles.sectionSub}>
                    Feedback submitted after completed Labourly bookings
                  </Text>
                </View>
              </View>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Load verified reviews"
                disabled={loadingReviews}
                onPress={() => void handleLoadReviews()}
                style={({ pressed }) => [
                  styles.reviewBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.reviewBtnText}>
                  {loadingReviews
                    ? 'Loading…'
                    : reviewsSummary
                      ? 'Refresh'
                      : 'See reviews'}
                </Text>
              </AnimatedPressable>
            </View>

            {reviewsError && (
              <Text style={styles.errorText}>{reviewsError}</Text>
            )}

            {reviewsSummary &&
              (reviewsSummary.recentReviews.length === 0 ? (
                <Text style={styles.mutedText}>
                  No completed job reviews submitted yet for {worker.name}.
                </Text>
              ) : (
                <View style={{ gap: 10 }}>
                  {reviewsSummary.recentReviews.map((rev) => (
                    <View key={rev.id} style={styles.reviewItem}>
                      <View style={styles.reviewTop}>
                        <Text style={styles.reviewAuthor}>
                          {rev.reviewerName}
                        </Text>
                        <Text style={styles.reviewRating}>
                          {'⭐'.repeat(Math.max(1, Math.min(5, rev.rating)))} (
                          {rev.rating}/5)
                        </Text>
                      </View>
                      {rev.comment ? (
                        <Text style={styles.reviewComment}>
                          “{rev.comment}”
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ))}
          </View>

          {/* Disclaimer */}
          <View style={styles.disclaimerBox}>
            <Ionicons
              name="information-circle-outline"
              size={16}
              color="#6B7280"
            />
            <Text style={styles.disclaimerText}>
              Government identity/KYC verification is not available in this
              version. A development profile approval is not verified identity.
            </Text>
          </View>
        </View>

        {/* Right Sticky Action Sidebar (desktop) */}
        {isWide && <View style={styles.sideCol}>{actionCard}</View>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  pageContent: {
    paddingHorizontal: 20,
    paddingVertical: 22,
    paddingBottom: 40,
    alignItems: 'center',
  },
  pageContentCompact: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    paddingBottom: 32,
  },
  cardCompact: {
    padding: 15,
    borderRadius: 16,
  },
  container: {
    width: '100%',
    maxWidth: 1080,
    gap: 18,
  },
  containerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 22,
  },
  mainCol: {
    flex: 1,
    minWidth: 0,
    gap: 16,
  },
  sideCol: {
    width: 340,
    flexShrink: 0,
    gap: 16,
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
  },
  heroTopMobile: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 14,
  },
  avatar: {
    width: 116,
    height: 128,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#FDE68A',
    backgroundColor: '#F3F4F6',
    flexShrink: 0,
  },
  heroMeta: {
    flex: 1,
    minWidth: 0,
    gap: 7,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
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
    fontSize: 12,
    fontWeight: '700',
  },
  statusTextAvailable: {
    color: '#065F46',
  },
  statusTextMuted: {
    color: '#374151',
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  typePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
  },
  name: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: -0.5,
  },
  nameCompact: {
    fontSize: 23,
    lineHeight: 29,
  },
  subtitle: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#374151',
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  locText: {
    fontSize: 14,
    color: '#4B5563',
    fontWeight: '500',
  },
  passportBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  passportBadgeText: {
    color: '#065F46',
    fontWeight: '800',
    fontSize: 12.5,
  },
  ratingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  ratingText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  noReviewsText: {
    fontSize: 13,
    color: '#6B7280',
    fontWeight: '600',
  },
  actionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 18,
    gap: 12,
  },
  quoteBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  quoteTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: palette.ink,
  },
  quoteCopy: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#4B5563',
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: palette.yellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
  },
  secondaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: palette.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: palette.ink,
    flexShrink: 1,
    textAlign: 'center',
  },
  compactActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  messageBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  messageBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink,
    flexShrink: 1,
  },
  inviteList: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 12,
    gap: 8,
  },
  inviteListTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: palette.ink,
  },
  inviteJobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  inviteJobTitle: {
    fontWeight: '700',
    color: palette.ink,
    fontSize: 13.5,
  },
  inviteJobMeta: {
    fontSize: 12,
    color: '#6B7280',
  },
  inviteChipBtn: {
    backgroundColor: palette.yellow,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  inviteChipSent: {
    backgroundColor: '#DCFCE7',
  },
  inviteChipText: {
    fontWeight: '800',
    fontSize: 12.5,
    color: palette.ink,
  },
  inviteChipSentText: {
    color: '#166534',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    gap: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 200,
  },
  sectionTextCol: {
    flex: 1,
    minWidth: 0,
  },
  sectionIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: palette.ink,
  },
  sectionSub: {
    fontSize: 12.5,
    color: '#6B7280',
    marginTop: 1,
  },
  skillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  skillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  skillChipText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: palette.ink,
  },
  availabilityBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
  },
  availabilityNote: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: '#4B5563',
  },
  inlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 38,
  },
  inlineActionBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: palette.ink,
  },
  reviewBtn: {
    backgroundColor: palette.yellow,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
  },
  reviewBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: palette.ink,
  },
  reviewItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 5,
  },
  reviewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewAuthor: {
    fontWeight: '700',
    color: palette.ink,
    fontSize: 14,
  },
  reviewRating: {
    fontWeight: '800',
    color: '#B45309',
    fontSize: 13,
  },
  reviewComment: {
    color: '#374151',
    fontSize: 13.5,
    lineHeight: 20,
  },
  disclaimerBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F3F4F6',
    borderRadius: 14,
    padding: 12,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#6B7280',
  },
  mutedText: {
    fontSize: 13.5,
    color: '#6B7280',
    lineHeight: 19,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.86,
  },
  disabledOpacity: {
    opacity: 0.65,
  },
});
