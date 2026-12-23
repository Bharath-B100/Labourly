import {
  GlassBackdrop,
  PageHeading,
  GlassCard,
  palette,
} from '../../components/theme';
import { Action, AnimatedPressable } from '../../components/ui';
import { useState } from 'react';
import { useFocusedResource } from '../../hooks/useFocusedResource';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getMyBookings, BookingView } from '../../api/quotations';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import { useWebShellActive } from '../../web/WebShellContext';

const STATUS_STYLE: Record<string, { bg: string; border: string; fg: string }> =
  {
    PENDING: { bg: '#FFFBEB', border: '#FDE68A', fg: '#92400E' },
    CONFIRMED: { bg: '#ECFDF5', border: '#A7F3D0', fg: '#065F46' },
    IN_PROGRESS: { bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E40AF' },
    COMPLETED: { bg: '#F3F4F6', border: '#D1D5DB', fg: '#1F2937' },
    CANCELLED: { bg: '#FEF2F2', border: '#FECACA', fg: '#991B1B' },
  };

const PRICING_LABEL: Record<string, string> = {
  FIXED_TOTAL: 'Fixed total',
  PER_DAY: '/day',
  PER_WORKER_PER_DAY: '/worker/day',
};

function BookingCard({ booking }: { booking: BookingView }) {
  const router = useRouter();
  const date = (value: string) =>
    new Date(value).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
    });
  const pill = STATUS_STYLE[booking.status] ?? {
    bg: '#F3F4F6',
    border: '#D1D5DB',
    fg: palette.ink,
  };
  const canChat = booking.status !== 'CANCELLED';

  return (
    <GlassCard style={styles.bookingCard}>
      <View style={styles.bookingTopRow}>
        <View style={styles.bookingIconCircle}>
          <Ionicons name="briefcase-outline" size={24} color={palette.ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text style={styles.bookingTitle}>{booking.requirementTitle}</Text>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: pill.bg, borderColor: pill.border },
            ]}
          >
            <Text style={[styles.statusPillText, { color: pill.fg }]}>
              {booking.status.replace(/_/g, ' ')}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.metaBox}>
        <AnimatedPressable
          accessibilityRole={booking.workerId ? 'link' : 'text'}
          disabled={!booking.workerId}
          onPress={() => {
            if (booking.workerId) {
              router.push(`/(customer)/worker/${booking.workerId}`);
            }
          }}
          style={styles.workerRow}
        >
          <View style={styles.workerAvatar}>
            <Text style={styles.workerInitial}>
              {booking.workerName?.charAt(0)?.toUpperCase() || '?'}
            </Text>
          </View>
          <Text numberOfLines={1} style={styles.workerName}>
            {booking.workerName}
          </Text>
        </AnimatedPressable>

        <View style={styles.dateCol}>
          <Ionicons name="calendar-outline" size={16} color="#4B5563" />
          <Text style={styles.dateText}>
            {date(booking.startsAt)} – {date(booking.endsAt)}
          </Text>
        </View>
      </View>

      <View style={styles.priceBox}>
        <Text style={styles.priceLabel}>Quoted amount</Text>
        <View style={styles.priceRow}>
          <Text style={styles.priceValue}>
            ₹{Number(booking.amount).toLocaleString('en-IN')}
          </Text>
          <Text style={styles.priceBasis}>
            {PRICING_LABEL[booking.pricingBasis] ?? booking.pricingBasis}
          </Text>
        </View>
      </View>

      <View style={styles.bookingActions}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="View booking"
          onPress={() => router.push(`/(customer)/booking/${booking.id}`)}
          style={({ pressed }) => [
            styles.primaryBtn,
            styles.btnFlex,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.primaryBtnText}>View booking</Text>
          <Ionicons name="arrow-forward" size={15} color={palette.ink} />
        </AnimatedPressable>
        {canChat && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`Message ${booking.workerName}`}
            onPress={() =>
              router.push({
                pathname: '/(customer)/chat',
                params: { bookingId: booking.id },
              })
            }
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={16}
              color={palette.ink}
            />
            <Text style={styles.secondaryBtnText}>Chat</Text>
          </AnimatedPressable>
        )}
      </View>
    </GlassCard>
  );
}

export default function BookingsScreen() {
  const router = useRouter();
  const webShellActive = useWebShellActive();
  const { width } = useWindowDimensions();
  const isDesktopWeb = webShellActive && width >= 980;
  const isTwoColumn = webShellActive && width >= 1120;
  const isCompact = width < 520;

  const {
    data,
    loading,
    error,
    refresh: loadData,
  } = useFocusedResource(getMyBookings);
  const bookings = data || [];
  const [statusTab, setStatusTab] = useState('Active');

  const countForTab = (tab: string) =>
    bookings.filter((b) =>
      tab === 'Cancelled'
        ? b.status === 'CANCELLED'
        : tab === 'Completed'
          ? b.status === 'COMPLETED'
          : !['CANCELLED', 'COMPLETED'].includes(b.status),
    ).length;

  const visibleBookings = bookings.filter((booking) =>
    statusTab === 'Cancelled'
      ? booking.status === 'CANCELLED'
      : statusTab === 'Completed'
        ? booking.status === 'COMPLETED'
        : !['CANCELLED', 'COMPLETED'].includes(booking.status),
  );

  const bookingRows: BookingView[][] = [];
  if (isTwoColumn) {
    for (let i = 0; i < visibleBookings.length; i += 2) {
      bookingRows.push(visibleBookings.slice(i, i + 2));
    }
  }

  return (
    <SafeAreaView
      className={webShellActive ? 'flex-1' : 'flex-1 bg-canvas'}
      style={[styles.safeArea, webShellActive && styles.safeAreaWeb]}
    >
      {!webShellActive && <GlassBackdrop />}
      {!webShellActive && (
        <PageHeading
          title="My projects"
          subtitle="Bookings, schedules and your crew"
          right={<ChatHeaderButton role="CUSTOMER" />}
        />
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktopWeb && styles.scrollContentDesktop,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadData()}
            tintColor={palette.ink}
            colors={[palette.yellow]}
            progressBackgroundColor="#FFFFFF"
          />
        }
        testID="bookings-scroll"
      >
        <View
          style={[
            styles.innerContainer,
            isDesktopWeb && styles.innerContainerDesktop,
          ]}
        >
          {/* Structured Header + Status Tabs Card */}
          <View
            style={[
              styles.toolbarCard,
              isDesktopWeb && styles.toolbarCardDesktop,
            ]}
          >
            <View
              style={[
                styles.toolbarTop,
                isDesktopWeb && styles.toolbarTopDesktop,
              ]}
            >
              {isDesktopWeb && (
                <View style={styles.headerTextCol}>
                  <Text accessibilityRole="header" style={styles.desktopTitle}>
                    My projects
                  </Text>
                  <Text style={styles.desktopSubtitle}>
                    Track confirmed bookings, schedules, chat, and completion
                    status.
                  </Text>
                </View>
              )}
              <View style={styles.segmentTrack}>
                {['Active', 'Completed', 'Cancelled'].map((tab) => {
                  const selected = statusTab === tab;
                  const count = countForTab(tab);
                  return (
                    <AnimatedPressable
                      key={tab}
                      accessibilityRole="button"
                      accessibilityLabel={tab}
                      accessibilityState={{ selected }}
                      onPress={() => setStatusTab(tab)}
                      style={({ pressed }) => [
                        styles.segmentBtn,
                        selected && styles.segmentBtnActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          selected && styles.segmentTextActive,
                        ]}
                      >
                        {bookings.length > 0 ? `${tab} (${count})` : tab}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.quickLinksRow}>
              {[
                {
                  label: 'My Jobs & Quotes',
                  icon: 'briefcase-outline' as const,
                  route: '/(customer)/requirements' as const,
                },
                {
                  label: 'Post a Job',
                  icon: 'add-circle-outline' as const,
                  route: '/(customer)/post' as const,
                },
                {
                  label: 'Find Workers',
                  icon: 'search-outline' as const,
                  route: '/(customer)/discover' as const,
                },
                {
                  label: 'Messages',
                  icon: 'chatbubble-ellipses-outline' as const,
                  route: '/(customer)/chat' as const,
                },
                {
                  label: 'Saved Workers',
                  icon: 'heart-outline' as const,
                  route: '/(customer)/saved-workers' as const,
                },
              ].map((item) => (
                <AnimatedPressable
                  key={item.label}
                  accessibilityRole="link"
                  onPress={() => router.push(item.route)}
                  style={({ pressed }) => [
                    styles.quickLinkChip,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name={item.icon} size={15} color={palette.ink} />
                  <Text style={styles.quickLinkText}>{item.label}</Text>
                </AnimatedPressable>
              ))}
            </View>
          </View>

          {!loading && !error && bookings.length > 0 && (
            <Text style={styles.countLabel}>{bookings.length} bookings</Text>
          )}

          {error ? (
            <View style={styles.stateCard}>
              <Ionicons name="alert-circle-outline" size={34} color="#B91C1C" />
              <Text style={styles.stateTitle}>Unable to load bookings</Text>
              <Text style={styles.stateBody}>{error}</Text>
              <Action label="Retry" variant="secondary" onPress={loadData} />
            </View>
          ) : loading && !data ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={palette.ink} />
            </View>
          ) : bookings.length === 0 ? (
            <View style={styles.stateCard}>
              <View style={styles.iconCircle}>
                <Ionicons
                  name="calendar-outline"
                  size={28}
                  color={palette.ink}
                />
              </View>
              <Text style={styles.stateTitle}>No bookings yet</Text>
              <Text style={styles.stateBody}>
                Accepted quotations will appear here as confirmed bookings with
                direct chat, schedules, and tracking.
              </Text>
              <View
                style={[
                  styles.stateActions,
                  isCompact && styles.stateActionsCompact,
                ]}
              >
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => router.push('/(customer)/requirements')}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    isCompact && styles.btnFull,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="briefcase-outline"
                    size={17}
                    color={palette.ink}
                  />
                  <Text style={styles.primaryBtnText}>
                    View My Jobs & Quotes
                  </Text>
                </AnimatedPressable>
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => router.push('/(customer)/discover')}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    isCompact && styles.btnFull,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="search-outline"
                    size={17}
                    color={palette.ink}
                  />
                  <Text style={styles.secondaryBtnText}>Find Workers</Text>
                </AnimatedPressable>
              </View>
            </View>
          ) : visibleBookings.length === 0 ? (
            <View style={styles.stateCard}>
              <Text style={styles.stateTitle}>
                No {statusTab.toLowerCase()} projects.
              </Text>
              <Text style={styles.stateBody}>
                Check another status tab or browse your posted requirements for
                new quotes.
              </Text>
              <View style={styles.stateActions}>
                {statusTab !== 'Active' && (
                  <AnimatedPressable
                    accessibilityRole="button"
                    onPress={() => setStatusTab('Active')}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>View Active</Text>
                  </AnimatedPressable>
                )}
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => router.push('/(customer)/requirements')}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>Go to My Jobs</Text>
                </AnimatedPressable>
              </View>
            </View>
          ) : isTwoColumn ? (
            <View style={styles.cardsStack}>
              {bookingRows.map((row, idx) => (
                <View key={idx} style={styles.cardsRow}>
                  {row.map((b) => (
                    <View key={b.id} style={styles.cardCell}>
                      <BookingCard booking={b} />
                    </View>
                  ))}
                  {row.length === 1 && <View style={styles.cardCell} />}
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.cardsStack}>
              {visibleBookings.map((b) => (
                <BookingCard key={b.id} booking={b} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
  },
  safeAreaWeb: {
    backgroundColor: '#F8FAFC',
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  scrollContentDesktop: {
    paddingHorizontal: 28,
    paddingVertical: 24,
    paddingBottom: 40,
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
  toolbarCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 12,
  },
  toolbarCardDesktop: {
    padding: 18,
    gap: 14,
  },
  toolbarTop: {
    gap: 12,
  },
  toolbarTopDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  headerTextCol: {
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
  segmentTrack: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 4,
    gap: 4,
    alignSelf: 'flex-start',
  },
  segmentBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 40,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: palette.ink,
  },
  segmentText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  quickLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickLinkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 36,
  },
  quickLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: palette.ink,
  },
  countLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  stateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 24,
    paddingVertical: 38,
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: palette.ink,
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
    textAlign: 'center',
    maxWidth: 460,
  },
  stateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 6,
  },
  stateActionsCompact: {
    width: '100%',
    flexDirection: 'column',
  },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: palette.yellow,
    borderWidth: 1,
    borderColor: '#E5B400',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryBtnText: {
    color: palette.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryBtnText: {
    color: palette.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  btnFlex: {
    flex: 1,
  },
  btnFull: {
    width: '100%',
  },
  cardsStack: {
    gap: 14,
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
  bookingCard: {
    padding: 18,
    borderRadius: 16,
    borderColor: '#E5E7EB',
    gap: 12,
  },
  bookingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bookingIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: palette.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookingTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: palette.ink,
  },
  statusPill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  metaBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F8FAFC',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  workerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  workerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workerInitial: {
    color: palette.ink,
    fontWeight: '800',
    fontSize: 15,
  },
  workerName: {
    flex: 1,
    color: palette.ink,
    fontWeight: '700',
    fontSize: 14,
  },
  dateCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderLeftWidth: 1,
    borderColor: '#E5E7EB',
    paddingLeft: 10,
  },
  dateText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#374151',
  },
  priceBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    padding: 12,
    gap: 2,
  },
  priceLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#6B7280',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  priceValue: {
    fontSize: 22,
    fontWeight: '900',
    color: palette.ink,
  },
  priceBasis: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#4B5563',
  },
  bookingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pressed: {
    opacity: 0.85,
  },
});
