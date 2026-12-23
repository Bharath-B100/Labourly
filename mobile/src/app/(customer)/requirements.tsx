import {
  GlassBackdrop,
  PageHeading,
  GlassCard,
  palette,
} from '../../components/theme';
import { Action, AnimatedPressable } from '../../components/ui';
import { NotificationBell } from '../../components/NotificationBell';
import { ChatHeaderButton } from '../../components/ChatHeaderButton';
import { useWebShellActive } from '../../web/WebShellContext';
import { useState, useCallback } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMyRequirements, RequirementView } from '../../api/marketplace';
import { RequirementCard } from '../../components/RequirementCard';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatNetworkError } from '../../utils/networkError';

export default function RequirementsScreen() {
  const [requirements, setRequirements] = useState<RequirementView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();
  const webShellActive = useWebShellActive();
  const { width } = useWindowDimensions();
  const isDesktopWeb = webShellActive && width >= 980;
  const isTwoColumn = webShellActive && width >= 1120;
  const isCompact = width < 520;

  const fetchReqs = async () => {
    try {
      setLoading(true);
      setError('');
      const page = await getMyRequirements();
      setRequirements(page.items);
    } catch (e: unknown) {
      setError(formatNetworkError(e, 'Failed to load requirements'));
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void fetchReqs();
    }, []),
  );

  const reqRows: RequirementView[][] = [];
  if (isTwoColumn) {
    for (let i = 0; i < requirements.length; i += 2) {
      reqRows.push(requirements.slice(i, i + 2));
    }
  }

  const renderReqCard = (req: RequirementView) => {
    const canViewQuotes =
      req.status === 'OPEN' ||
      (req.status !== 'DRAFT' &&
        req.status !== 'CANCELLED' &&
        (req.quoteCount ?? 0) > 0);
    return (
      <GlassCard key={req.id} style={styles.reqCard}>
        <RequirementCard
          requirement={req}
          embedded
          onPress={() =>
            router.push({
              pathname: '/(customer)/requirement/[id]',
              params: { id: req.id },
            })
          }
        />
        {typeof req.quoteCount === 'number' && req.quoteCount > 0 && (
          <View style={styles.quotePill}>
            <Ionicons name="chatbubble-outline" size={14} color="#92400E" />
            <Text style={styles.quotePillText}>
              {req.quoteCount}{' '}
              {req.quoteCount === 1 ? 'quote received' : 'quotes received'}
            </Text>
          </View>
        )}
        <View style={styles.reqActionsRow}>
          {canViewQuotes && (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={
                (req.quoteCount ?? 0) > 0
                  ? `View Quotes (${req.quoteCount})`
                  : 'View Quotes'
              }
              onPress={() =>
                router.push({
                  pathname: '/(customer)/requirement/quotes',
                  params: { id: req.id },
                })
              }
              style={({ pressed }) => [
                styles.primaryBtn,
                styles.reqBtnFlex,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="pricetags-outline"
                size={16}
                color={palette.ink}
              />
              <Text style={styles.primaryBtnText}>
                {(req.quoteCount ?? 0) > 0
                  ? `View Quotes (${req.quoteCount})`
                  : 'View Quotes'}
              </Text>
            </AnimatedPressable>
          )}
          {req.status === 'DRAFT' && (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={`Edit draft ${req.title}`}
              onPress={() =>
                router.push({
                  pathname: '/(customer)/post',
                  params: { editId: req.id },
                })
              }
              style={({ pressed }) => [
                styles.primaryBtn,
                styles.reqBtnFlex,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="create-outline" size={16} color={palette.ink} />
              <Text style={styles.primaryBtnText}>Edit Draft</Text>
            </AnimatedPressable>
          )}
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`View details for ${req.title}`}
            onPress={() =>
              router.push({
                pathname: '/(customer)/requirement/[id]',
                params: { id: req.id },
              })
            }
            style={({ pressed }) => [
              styles.secondaryBtn,
              !canViewQuotes && req.status !== 'DRAFT' && styles.reqBtnFlex,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryBtnText}>Details</Text>
            <Ionicons name="chevron-forward" size={15} color={palette.ink} />
          </AnimatedPressable>
        </View>
      </GlassCard>
    );
  };

  return (
    <SafeAreaView
      className={webShellActive ? 'flex-1' : 'flex-1 bg-canvas'}
      style={[styles.safeArea, webShellActive && styles.safeAreaWeb]}
    >
      {!webShellActive && <GlassBackdrop />}
      {!webShellActive && (
        <PageHeading
          title="My jobs"
          subtitle="Your posted requirements, in one place."
          right={
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <NotificationBell />
              <ChatHeaderButton role="CUSTOMER" />
            </View>
          }
        />
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktopWeb && styles.scrollContentDesktop,
        ]}
      >
        <View
          style={[
            styles.innerContainer,
            isDesktopWeb && styles.innerContainerDesktop,
          ]}
        >
          {/* Header Action Toolbar */}
          <View
            style={[
              styles.headerCard,
              isDesktopWeb && styles.headerCardDesktop,
            ]}
          >
            {isDesktopWeb && (
              <View style={styles.headerTextCol}>
                <Text accessibilityRole="header" style={styles.desktopTitle}>
                  My jobs
                </Text>
                <Text style={styles.desktopSubtitle}>
                  Your posted requirements, quotes, and drafts in one place.
                </Text>
              </View>
            )}
            <View
              style={[
                styles.headerActions,
                isCompact && styles.headerActionsCompact,
              ]}
            >
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Post a requirement"
                onPress={() => router.push('/(customer)/post')}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  isCompact && styles.btnFull,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={18}
                  color={palette.ink}
                />
                <Text style={styles.primaryBtnText}>Post a requirement</Text>
              </AnimatedPressable>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="My bookings"
                onPress={() => router.push('/(customer)/bookings')}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  isCompact && styles.btnFull,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="calendar-outline"
                  size={17}
                  color={palette.ink}
                />
                <Text style={styles.secondaryBtnText}>My bookings</Text>
              </AnimatedPressable>
            </View>
          </View>

          {/* Quick Workspace Links */}
          <View style={styles.quickLinksRow}>
            {[
              {
                label: 'Find Workers',
                icon: 'search-outline' as const,
                route: '/(customer)/discover' as const,
              },
              {
                label: 'Saved Workers',
                icon: 'heart-outline' as const,
                route: '/(customer)/saved-workers' as const,
              },
              {
                label: 'Messages',
                icon: 'chatbubble-ellipses-outline' as const,
                route: '/(customer)/chat' as const,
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
                <Ionicons name="arrow-forward" size={13} color="#6B7280" />
              </AnimatedPressable>
            ))}
          </View>

          {!loading && !error && requirements.length > 0 && (
            <View style={styles.countRow}>
              <Text style={styles.countLabel}>
                {requirements.length} requirements
              </Text>
            </View>
          )}

          {error ? (
            <View style={styles.stateCard}>
              <View style={styles.iconCircle}>
                <Ionicons
                  name="alert-circle-outline"
                  size={28}
                  color="#B91C1C"
                />
              </View>
              <Text style={styles.stateTitle}>Unable to load jobs</Text>
              <Text style={styles.stateBody}>{error}</Text>
              <Action label="Retry" variant="secondary" onPress={fetchReqs} />
            </View>
          ) : loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={palette.ink} />
            </View>
          ) : requirements.length === 0 ? (
            <View style={styles.stateCard}>
              <View style={styles.iconCircle}>
                <Ionicons
                  name="briefcase-outline"
                  size={28}
                  color={palette.ink}
                />
              </View>
              <Text style={styles.stateTitle}>No requirements yet</Text>
              <Text style={styles.stateBody}>
                Post a requirement to start receiving quotes from skilled local
                workers for your job.
              </Text>
              <View
                style={[
                  styles.stateActions,
                  isCompact && styles.stateActionsCompact,
                ]}
              >
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => router.push('/(customer)/post')}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    isCompact && styles.btnFull,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={18}
                    color={palette.ink}
                  />
                  <Text style={styles.primaryBtnText}>Post your first job</Text>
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
                  <Text style={styles.secondaryBtnText}>Browse workers</Text>
                </AnimatedPressable>
              </View>
            </View>
          ) : isTwoColumn ? (
            <View style={styles.cardsStack}>
              {reqRows.map((row, idx) => (
                <View key={idx} style={styles.cardsRow}>
                  {row.map((req) => (
                    <View key={req.id} style={styles.cardCell}>
                      {renderReqCard(req)}
                    </View>
                  ))}
                  {row.length === 1 && <View style={styles.cardCell} />}
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.cardsStack}>
              {requirements.map((req) => renderReqCard(req))}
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
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 12,
  },
  headerCardDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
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
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  headerActionsCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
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
  btnFull: {
    width: '100%',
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
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
    minHeight: 38,
  },
  quickLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  reqCard: {
    padding: 18,
    borderRadius: 16,
    borderColor: '#E5E7EB',
    gap: 12,
  },
  quotePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  quotePillText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400E',
  },
  reqActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  reqBtnFlex: {
    flex: 1,
    minWidth: 150,
  },
  pressed: {
    opacity: 0.85,
  },
});
