import { AnimatedPressable } from './ui';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { palette } from './theme';
import { resolveMediaUrl } from '../api/media';
import { getDefaultWorkerAvatar } from '../assets/defaultAvatars';

export interface SavedWorker {
  id: string;
  name: string;
  trade: string;
  rating?: number | null;
  dailyRate?: number | string | null;
  location: string;
  experienceYears?: number;
  avatarEmoji?: string;
  profilePhotoUrl?: string;
  isSaved: boolean;
}

export interface LabourlySavedWorkersScreenProps {
  workers?: SavedWorker[];
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onBack?: () => void;
  onSelectWorker?: (worker: SavedWorker) => void;
  onToggleSave?: (workerId: string, nextState: boolean) => void;
  onExploreWorkers?: () => void;
  onPostJob?: () => void;
  onGoToJobs?: () => void;
  onGoToBookings?: () => void;
  onGoToMessages?: () => void;
  /** Hide the inner mobile header when a web navigation shell already renders it. */
  hideHeader?: boolean;
  /** Widen and use desktop grid spacing when inside the desktop web shell. */
  isDesktopWeb?: boolean;
  isTwoColumn?: boolean;
  /** Disable inner top safe-area inset when a parent container already handles top insets. */
  safeAreaTop?: boolean;
}

export function LabourlySavedWorkersScreen({
  workers: incomingWorkers,
  loading = false,
  error = null,
  onRefresh,
  onBack,
  onSelectWorker,
  onToggleSave,
  onExploreWorkers,
  onPostJob,
  onGoToJobs,
  onGoToBookings,
  onGoToMessages,
  hideHeader = false,
  isDesktopWeb = false,
  isTwoColumn = false,
  safeAreaTop = true,
}: LabourlySavedWorkersScreenProps) {
  const [internalWorkers, setInternalWorkers] = useState<SavedWorker[]>(
    incomingWorkers ?? [],
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const displayedWorkers =
    incomingWorkers !== undefined ? incomingWorkers : internalWorkers;

  const handleToggleHeart = (worker: SavedWorker) => {
    const nextState = !worker.isSaved;
    if (onToggleSave) {
      onToggleSave(worker.id, nextState);
    } else {
      setInternalWorkers((prev) =>
        prev.map((w) =>
          w.id === worker.id ? { ...w, isSaved: nextState } : w,
        ),
      );
    }
    setToastMessage(
      nextState
        ? `${worker.name} saved to favorites`
        : `${worker.name} removed from saved`,
    );
    setTimeout(() => setToastMessage(null), 2500);
  };

  const quickLinks = [
    onExploreWorkers && { label: 'Find Workers', onPress: onExploreWorkers },
    onPostJob && { label: 'Post a Job', onPress: onPostJob },
    onGoToJobs && { label: 'My Jobs', onPress: onGoToJobs },
    onGoToBookings && { label: 'Bookings', onPress: onGoToBookings },
    onGoToMessages && { label: 'Messages', onPress: onGoToMessages },
  ].filter(Boolean) as { label: string; onPress: () => void }[];

  const workerRows: SavedWorker[][] = [];
  if (isTwoColumn) {
    for (let i = 0; i < displayedWorkers.length; i += 2) {
      workerRows.push(displayedWorkers.slice(i, i + 2));
    }
  }

  const renderCard = (worker: SavedWorker) => (
    <View key={worker.id} style={styles.cardContainer}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`Worker ${worker.name}, ${worker.trade}`}
        onPress={() => onSelectWorker?.(worker)}
        style={styles.cardPressable}
      >
        {/* Left Portrait Avatar */}
        <View style={styles.avatarContainer}>
          <Image
            source={
              resolveMediaUrl(worker.profilePhotoUrl)
                ? { uri: resolveMediaUrl(worker.profilePhotoUrl)! }
                : getDefaultWorkerAvatar(worker.trade)
            }
            style={styles.avatarImage}
            resizeMode="cover"
          />
          <View style={styles.hardHatBadge}>
            <Text style={styles.hardHatGlyph}>👷</Text>
          </View>
        </View>

        {/* Center Content */}
        <View style={styles.cardBody}>
          <View style={styles.nameRow}>
            <Text style={styles.workerName} numberOfLines={1}>
              {worker.name}
            </Text>
            {worker.rating ? (
              <View style={styles.ratingBadge}>
                <Text style={styles.starGlyph}>★</Text>
                <Text style={styles.ratingText}>
                  {worker.rating.toFixed(1)}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.tradeRow}>
            <View style={styles.tradeBadge}>
              <Text style={styles.tradeBadgeText}>{worker.trade}</Text>
            </View>
            {worker.experienceYears !== undefined && (
              <Text style={styles.experienceText}>
                {worker.experienceYears} yrs exp
              </Text>
            )}
          </View>

          <Text style={styles.dailyRate}>
            {worker.dailyRate !== null && worker.dailyRate !== undefined
              ? typeof worker.dailyRate === 'number'
                ? `₹ ${worker.dailyRate} / day`
                : worker.dailyRate
              : 'Price by quotation'}
          </Text>

          <View style={styles.locationRow}>
            <Text style={styles.locationPin}>📍</Text>
            <Text style={styles.locationText} numberOfLines={1}>
              {worker.location}
            </Text>
          </View>
        </View>

        {/* Top-Right Heart Toggle */}
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Heart for ${worker.name}`}
          onPress={(e) => {
            e.stopPropagation();
            handleToggleHeart(worker);
          }}
          style={[
            styles.heartButton,
            worker.isSaved ? styles.heartButtonSaved : styles.heartButtonIdle,
          ]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text
            style={[
              styles.heartGlyph,
              {
                color: worker.isSaved ? '#E11D48' : palette.ink,
              },
            ]}
          >
            {worker.isSaved ? '♥' : '♡'}
          </Text>
        </AnimatedPressable>
      </AnimatedPressable>
    </View>
  );

  return (
    <SafeAreaView
      style={styles.container}
      edges={safeAreaTop ? ['top', 'left', 'right'] : ['left', 'right']}
    >
      {/* Real Top Header Bar (mobile / standalone only) */}
      {!hideHeader && (
        <View style={styles.headerBar}>
          <View style={styles.navBar}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={onBack}
              style={({ pressed }) => [
                styles.backButton,
                pressed && styles.pressedState,
              ]}
            >
              <Text style={styles.backChevron}>‹</Text>
            </AnimatedPressable>
            <Text style={styles.headerTitle}>Saved Workers</Text>
          </View>
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktopWeb && styles.scrollContentDesktop,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.innerContainer,
            isDesktopWeb && styles.innerContainerDesktop,
          ]}
        >
          {isDesktopWeb && (
            <View style={styles.desktopHeaderCard}>
              <View style={styles.desktopHeaderText}>
                <Text accessibilityRole="header" style={styles.desktopTitle}>
                  Saved Workers
                </Text>
                <Text style={styles.desktopSubtitle}>
                  Your shortlisted tradespeople, ready to invite or message
                  anytime.
                </Text>
              </View>
              <View style={styles.headerActions}>
                {onExploreWorkers && (
                  <AnimatedPressable
                    onPress={onExploreWorkers}
                    accessibilityRole="button"
                    accessibilityLabel="Find more workers"
                    style={styles.exploreButton}
                  >
                    <Text style={styles.exploreButtonText}>
                      Explore Workers
                    </Text>
                  </AnimatedPressable>
                )}
                {onPostJob && (
                  <AnimatedPressable
                    onPress={onPostJob}
                    accessibilityRole="button"
                    accessibilityLabel="Post a job"
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Post a Job</Text>
                  </AnimatedPressable>
                )}
              </View>
            </View>
          )}

          {quickLinks.length > 0 && (
            <View style={styles.quickLinksRow}>
              {quickLinks.map((item) => (
                <AnimatedPressable
                  key={item.label}
                  accessibilityRole="link"
                  onPress={item.onPress}
                  style={styles.quickLinkChip}
                >
                  <Text style={styles.quickLinkText}>{item.label}</Text>
                </AnimatedPressable>
              ))}
            </View>
          )}

          {/* Toast feedback */}
          {!!toastMessage && (
            <View
              style={styles.toastContainer}
              accessibilityLiveRegion="polite"
            >
              <Text style={styles.toastCheck}>✓</Text>
              <Text style={styles.toastText}>{toastMessage}</Text>
            </View>
          )}

          {/* Content Area */}
          {loading ? (
            <View style={styles.stateCard}>
              <ActivityIndicator size="large" color={palette.ink} />
              <Text style={styles.loadingText}>Loading saved workers…</Text>
            </View>
          ) : error ? (
            <View style={styles.stateCard}>
              <Text style={styles.warningGlyph}>⚠</Text>
              <Text style={styles.errorTitle}>
                Could not load saved workers
              </Text>
              <Text style={styles.errorSubtitle}>{error}</Text>
              {onRefresh && (
                <AnimatedPressable
                  onPress={onRefresh}
                  accessibilityRole="button"
                  accessibilityLabel="Retry"
                  style={styles.retryButton}
                >
                  <Text style={styles.retryText}>Retry</Text>
                </AnimatedPressable>
              )}
            </View>
          ) : displayedWorkers.length === 0 ? (
            <View style={styles.stateCard}>
              <View style={styles.emptyIconCircle}>
                <Text style={styles.emptyHeartGlyph}>♡</Text>
              </View>
              <Text style={styles.emptyTitle}>No saved workers yet</Text>
              <Text style={styles.emptySubtitle}>
                When you find workers you like while exploring, tap the heart or
                save button to keep them handy here.
              </Text>
              <View style={styles.stateActions}>
                {onExploreWorkers && (
                  <AnimatedPressable
                    onPress={onExploreWorkers}
                    accessibilityRole="button"
                    accessibilityLabel="Explore workers"
                    style={styles.exploreButton}
                  >
                    <Text style={styles.exploreButtonText}>
                      Explore Workers
                    </Text>
                  </AnimatedPressable>
                )}
                {onPostJob && (
                  <AnimatedPressable
                    onPress={onPostJob}
                    accessibilityRole="button"
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Post a Job</Text>
                  </AnimatedPressable>
                )}
              </View>
            </View>
          ) : isTwoColumn ? (
            <View style={styles.cardsStack}>
              {workerRows.map((row, idx) => (
                <View key={idx} style={styles.cardsRow}>
                  {row.map((worker) => (
                    <View key={worker.id} style={styles.cardCell}>
                      {renderCard(worker)}
                    </View>
                  ))}
                  {row.length === 1 && <View style={styles.cardCell} />}
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.cardsStack}>
              {displayedWorkers.map((worker) => renderCard(worker))}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  headerBar: {
    backgroundColor: palette.white,
    borderBottomWidth: 1,
    borderBottomColor: palette.grey,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  backChevron: {
    fontSize: 28,
    lineHeight: 30,
    color: palette.ink,
    fontWeight: '300',
  },
  pressedState: {
    opacity: 0.6,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: palette.ink,
    letterSpacing: -0.3,
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  scrollContentDesktop: {
    paddingHorizontal: 28,
    paddingVertical: 24,
  },
  innerContainer: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    gap: 14,
  },
  innerContainerDesktop: {
    maxWidth: 1160,
    gap: 16,
  },
  desktopHeaderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  desktopHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  desktopTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: -0.5,
  },
  desktopSubtitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickLinkChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
    minHeight: 36,
    justifyContent: 'center',
  },
  quickLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: palette.ink,
  },
  toastContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  toastCheck: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink,
  },
  cardsStack: {
    gap: 12,
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'stretch',
  },
  cardCell: {
    flex: 1,
    minWidth: 0,
  },
  cardContainer: {
    backgroundColor: palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  cardPressable: {
    flexDirection: 'row',
    padding: 16,
    gap: 14,
    position: 'relative',
    alignItems: 'center',
  },
  avatarContainer: {
    width: 68,
    height: 68,
    borderRadius: 14,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarImage: {
    width: 68,
    height: 68,
  },
  hardHatBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hardHatGlyph: {
    fontSize: 10,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    paddingRight: 42,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  workerName: {
    fontSize: 16.5,
    fontWeight: '800',
    color: palette.ink,
    flex: 1,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  starGlyph: {
    fontSize: 12,
    color: '#D97706',
  },
  ratingText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400E',
  },
  tradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  tradeBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tradeBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: palette.ink,
  },
  experienceText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B7280',
  },
  dailyRate: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationPin: {
    fontSize: 12,
  },
  locationText: {
    fontSize: 12.5,
    color: '#4B5563',
    flex: 1,
  },
  heartButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartButtonSaved: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  heartButtonIdle: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E5E7EB',
  },
  heartGlyph: {
    fontSize: 20,
    lineHeight: 22,
  },
  stateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 24,
    paddingVertical: 42,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyHeartGlyph: {
    fontSize: 30,
    color: '#E11D48',
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: palette.ink,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
    textAlign: 'center',
    maxWidth: 440,
  },
  stateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 6,
  },
  exploreButton: {
    backgroundColor: palette.yellow,
    borderWidth: 1,
    borderColor: '#E5B400',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  exploreButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink,
  },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink,
  },
  warningGlyph: {
    fontSize: 36,
    color: '#B91C1C',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: palette.ink,
  },
  errorSubtitle: {
    fontSize: 13.5,
    color: '#6B7280',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 4,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.ink,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: palette.ink,
  },
});
