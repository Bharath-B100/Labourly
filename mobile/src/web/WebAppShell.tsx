import { useContext, useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useSession } from '../auth/session';
import { ChatHeaderButton } from '../components/ChatHeaderButton';
import { NotificationBell } from '../components/NotificationBell';
import { LabourlyLogo, palette } from '../components/theme';
import { SUPPORTED_LANGUAGES, useAppLanguage } from '../hooks/useAppLanguage';
import { DraftNavigationGuard } from '../navigation/DraftNavigationGuard';
import { WebShellActiveContext } from './WebShellContext';

interface NavItem {
  key: string;
  label: string;
  href: Href;
  match: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
  cta?: boolean;
}

const CUSTOMER_NAV: readonly NavItem[] = [
  {
    key: 'home',
    label: 'Home',
    href: '/(customer)/home',
    match: '/home',
    icon: 'home-outline',
    activeIcon: 'home',
  },
  {
    key: 'discover',
    label: 'Find Workers',
    href: '/(customer)/discover',
    match: '/discover',
    icon: 'search-outline',
    activeIcon: 'search',
  },
  {
    key: 'requirements',
    label: 'My Jobs',
    href: '/(customer)/requirements',
    match: '/requirements',
    icon: 'briefcase-outline',
    activeIcon: 'briefcase',
  },
  {
    key: 'bookings',
    label: 'Bookings',
    href: '/(customer)/bookings',
    match: '/bookings',
    icon: 'calendar-outline',
    activeIcon: 'calendar',
  },
  {
    key: 'chat',
    label: 'Messages',
    href: '/(customer)/chat',
    match: '/chat',
    icon: 'chatbubble-ellipses-outline',
    activeIcon: 'chatbubble-ellipses',
  },
  {
    key: 'saved',
    label: 'Saved Workers',
    href: '/(customer)/saved-workers',
    match: '/saved-workers',
    icon: 'bookmark-outline',
    activeIcon: 'bookmark',
  },
  {
    key: 'wallet',
    label: 'Wallet',
    href: '/(customer)/wallet',
    match: '/wallet',
    icon: 'wallet-outline',
    activeIcon: 'wallet',
  },
];

const WORKER_NAV: readonly NavItem[] = [
  {
    key: 'opportunities',
    label: 'Find Jobs',
    href: '/(worker)/opportunities',
    match: '/opportunities',
    icon: 'search-outline',
    activeIcon: 'search',
  },
  {
    key: 'schedule',
    label: 'My Quotes',
    href: '/(worker)/schedule',
    match: '/schedule',
    icon: 'send-outline',
    activeIcon: 'send',
  },
  {
    key: 'bookings',
    label: 'Bookings',
    href: '/(worker)/bookings',
    match: '/bookings',
    icon: 'briefcase-outline',
    activeIcon: 'briefcase',
  },
  {
    key: 'chat',
    label: 'Messages',
    href: '/(worker)/chat',
    match: '/chat',
    icon: 'chatbubble-ellipses-outline',
    activeIcon: 'chatbubble-ellipses',
  },
  {
    key: 'crew',
    label: 'Crew Team',
    href: '/(worker)/crew-team',
    match: '/crew-team',
    icon: 'people-outline',
    activeIcon: 'people',
  },
  {
    key: 'passport',
    label: 'Work Passport',
    href: '/(worker)/passport',
    match: '/passport',
    icon: 'ribbon-outline',
    activeIcon: 'ribbon',
  },
];

const ACCOUNT_NAV = (role: 'CUSTOMER' | 'WORKER'): readonly NavItem[] => [
  {
    key: 'profile',
    label: 'Profile',
    href: role === 'CUSTOMER' ? '/(customer)/profile' : '/(worker)/profile',
    match: '/profile',
    icon: 'person-outline',
    activeIcon: 'person',
  },
  {
    key: 'support',
    label: 'Support & Help',
    href: '/support',
    match: '/support',
    icon: 'help-circle-outline',
    activeIcon: 'help-circle',
  },
];

function pageTitleForPath(
  pathname: string,
  role: 'CUSTOMER' | 'WORKER',
): string {
  if (pathname.includes('/home')) return 'Dashboard';
  if (pathname.includes('/discover')) return 'Find Workers';
  if (pathname.includes('/post')) return 'Post a Job Requirement';
  if (pathname.includes('/requirement/quotes')) return 'Quotes Received';
  if (pathname.includes('/requirements')) return 'My Jobs';
  if (pathname.includes('/requirement/')) return 'Requirement Details';
  if (pathname.includes('/opportunities') || pathname.includes('/opportunity/'))
    return 'Open Job Opportunities';
  if (pathname.includes('/schedule')) return 'My Quotes';
  if (pathname.includes('/bookings') || pathname.includes('/booking/'))
    return 'Bookings';
  if (pathname.includes('/chat')) return 'Messages';
  if (pathname.includes('/saved-workers')) return 'Saved Workers';
  if (pathname.includes('/wallet')) return 'Wallet & Payments';
  if (pathname.includes('/crew-team')) return 'Crew Team (Mestri)';
  if (pathname.includes('/passport')) return 'Work Passport';
  if (pathname.includes('/worker/')) return 'Worker Details';
  if (pathname.includes('/dispute/')) return 'Dispute & Rework';
  if (pathname.includes('/notifications')) return 'Notifications';
  if (pathname.includes('/support')) return 'Support & Help';
  if (pathname.includes('/profile')) return 'My Profile';
  return role === 'CUSTOMER' ? 'Customer Portal' : 'Worker Portal';
}

function backFallbackForPath(
  pathname: string,
  role: 'CUSTOMER' | 'WORKER',
): Href | null {
  if (pathname.includes('/requirement/')) return '/(customer)/requirements';
  if (pathname.includes('/post')) return '/(customer)/requirements';
  if (pathname.includes('/booking/')) {
    return role === 'CUSTOMER' ? '/(customer)/bookings' : '/(worker)/bookings';
  }
  if (pathname.includes('/worker/')) return '/(customer)/discover';
  if (pathname.includes('/dispute/')) return '/(customer)/bookings';
  if (pathname.includes('/opportunity/')) return '/(worker)/opportunities';
  if (pathname.includes('/crew-team') || pathname.includes('/passport')) {
    return '/(worker)/profile';
  }
  return null;
}

function userInitials(name?: string | null): string {
  if (!name) return 'L';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'L';
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[parts.length - 1]!.slice(0, 1)}`.toUpperCase();
}

export function WebAppShell({
  role,
  children,
}: {
  role: 'CUSTOMER' | 'WORKER';
  children: ReactNode;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname() || '';
  const guardRef = useContext(DraftNavigationGuard);
  const { width } = useWindowDimensions();
  const session = useSession((s) => s.session);
  const logout = useSession((s) => s.logout);
  const { language, setLanguage } = useAppLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isDesktop = width >= 980;
  const primaryNav = role === 'CUSTOMER' ? CUSTOMER_NAV : WORKER_NAV;
  const accountNav = ACCOUNT_NAV(role);
  const currentTitle = pageTitleForPath(pathname, role);
  const backFallback = backFallbackForPath(pathname, role);
  const isBrowseOnly =
    session?.onboardingState === 'IN_PROGRESS' &&
    session?.onboardingStep === 'BROWSE_READY';

  const navigate = (href: Href) => {
    setDrawerOpen(false);
    if (
      pathname.includes('/post') &&
      guardRef.current?.({
        type: 'NAVIGATE',
        payload: { name: String(href) },
      })
    ) {
      return;
    }
    router.push(href);
  };

  const handleSignOut = () => {
    setDrawerOpen(false);
    queryClient.clear();
    void logout()
      .catch(() => undefined)
      .finally(() => {
        queryClient.clear();
        if (!useSession.getState().session) {
          router.replace('/');
        }
      });
  };

  const handleBack = () => {
    if (!backFallback) return;
    if (
      pathname.includes('/post') &&
      guardRef.current?.({
        type: 'GO_BACK',
      })
    ) {
      return;
    }
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace(backFallback);
    }
  };

  const isActive = (match: string) =>
    pathname === match ||
    pathname.endsWith(match) ||
    pathname.includes(`${match}/`);

  const renderSidebarContent = () => (
    <View style={styles.sidebarInner}>
      <View style={styles.sidebarBrand}>
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            navigate(
              role === 'CUSTOMER'
                ? '/(customer)/home'
                : '/(worker)/opportunities',
            )
          }
        >
          <LabourlyLogo width={144} />
        </Pressable>
        <View style={styles.roleBadge}>
          <Text style={styles.roleBadgeText}>
            {role === 'CUSTOMER' ? 'CUSTOMER PORTAL' : 'WORKER PORTAL'}
          </Text>
        </View>
      </View>

      {role === 'CUSTOMER' && (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigate('/(customer)/post')}
          style={({ pressed }) => [
            styles.postCta,
            pressed && styles.pressedOpacity,
          ]}
        >
          <Ionicons name="add-circle" size={19} color={palette.ink} />
          <Text style={styles.postCtaText}>Post a Job</Text>
        </Pressable>
      )}

      <ScrollView
        style={styles.sidebarScroll}
        contentContainerStyle={styles.sidebarNavList}
      >
        <Text style={styles.navGroupLabel}>WORKSPACE</Text>
        {primaryNav.map((item) => {
          const active = isActive(item.match);
          return (
            <Pressable
              key={item.key}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              onPress={() => navigate(item.href)}
              style={({ pressed }) => [
                styles.navItem,
                active && styles.navItemActive,
                pressed && styles.pressedBg,
              ]}
            >
              <Ionicons
                name={active ? item.activeIcon : item.icon}
                size={19}
                color={active ? palette.ink : '#4B5563'}
              />
              <Text
                style={[styles.navItemText, active && styles.navItemTextActive]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}

        <View style={styles.navDivider} />
        <Text style={styles.navGroupLabel}>ACCOUNT</Text>
        {accountNav.map((item) => {
          const active = isActive(item.match);
          return (
            <Pressable
              key={item.key}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              onPress={() => navigate(item.href)}
              style={({ pressed }) => [
                styles.navItem,
                active && styles.navItemActive,
                pressed && styles.pressedBg,
              ]}
            >
              <Ionicons
                name={active ? item.activeIcon : item.icon}
                size={19}
                color={active ? palette.ink : '#4B5563'}
              />
              <Text
                style={[styles.navItemText, active && styles.navItemTextActive]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {isBrowseOnly && (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigate('/complete-profile')}
          style={({ pressed }) => [
            styles.setupBanner,
            pressed && styles.pressedOpacity,
          ]}
        >
          <View style={styles.setupTitleRow}>
            <Text style={styles.setupTitle}>Finish your profile</Text>
            <Ionicons name="arrow-forward" size={14} color={palette.ink} />
          </View>
          <Text style={styles.setupDesc}>
            Complete setup to post jobs, quote, or book directly.
          </Text>
        </Pressable>
      )}

      <View style={styles.sidebarFooter}>
        <Pressable
          accessibilityRole="button"
          onPress={handleSignOut}
          style={({ pressed }) => [
            styles.signOutBtn,
            pressed && styles.pressedBg,
          ]}
        >
          <Ionicons name="log-out-outline" size={18} color="#4B5563" />
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <WebShellActiveContext.Provider value={true}>
      <View style={styles.shell}>
        {/* Desktop Persistent Left Sidebar */}
        {isDesktop && (
          <View style={styles.sidebar}>{renderSidebarContent()}</View>
        )}

        {/* Main Column */}
        <View style={styles.mainCol}>
          {/* Top Utility Bar */}
          <View style={styles.topBar}>
            <View style={styles.topBarLeft}>
              {!isDesktop && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open navigation menu"
                  onPress={() => setDrawerOpen(true)}
                  style={styles.menuBtn}
                >
                  <Ionicons name="menu" size={22} color={palette.ink} />
                </Pressable>
              )}
              {!isDesktop && <LabourlyLogo width={118} />}
              {backFallback && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={handleBack}
                  style={styles.menuBtn}
                >
                  <Ionicons name="arrow-back" size={20} color={palette.ink} />
                </Pressable>
              )}
              {isDesktop && (
                <Text accessibilityRole="header" style={styles.pageTitle}>
                  {currentTitle}
                </Text>
              )}
            </View>

            <View style={styles.topBarRight}>
              {isDesktop && (
                <View style={styles.langRow}>
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = language === lang.code;
                    return (
                      <Pressable
                        key={lang.code}
                        accessibilityRole="button"
                        accessibilityLabel={`Switch language to ${lang.name}`}
                        onPress={() => setLanguage(lang.code)}
                        style={[
                          styles.langPill,
                          active && styles.langPillActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.langPillText,
                            active && styles.langPillTextActive,
                          ]}
                        >
                          {lang.code.toUpperCase()}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <NotificationBell />
              <ChatHeaderButton role={role} />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open profile"
                onPress={() =>
                  navigate(
                    role === 'CUSTOMER'
                      ? '/(customer)/profile'
                      : '/(worker)/profile',
                  )
                }
                style={styles.userChip}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {userInitials(session?.fullName)}
                  </Text>
                </View>
                {isDesktop && (
                  <Text numberOfLines={1} style={styles.userName}>
                    {session?.fullName || 'Account'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* Route Outlet */}
          <View style={styles.outlet}>{children}</View>
        </View>

        {/* Mobile/Narrow Browser Slide-Out Drawer */}
        {!isDesktop && (
          <Modal
            visible={drawerOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setDrawerOpen(false)}
          >
            <View style={styles.drawerBackdrop}>
              <View style={styles.drawerPanel}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close navigation menu"
                  onPress={() => setDrawerOpen(false)}
                  style={styles.drawerClose}
                >
                  <Ionicons name="close" size={22} color={palette.ink} />
                </Pressable>
                {renderSidebarContent()}
              </View>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => setDrawerOpen(false)}
              />
            </View>
          </Modal>
        )}
      </View>
    </WebShellActiveContext.Provider>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
  },
  sidebar: {
    width: 260,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#E5E7EB',
  },
  sidebarInner: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
  },
  sidebarBrand: {
    gap: 6,
    paddingHorizontal: 6,
  },
  roleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  roleBadgeText: {
    color: '#9A6700',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  postCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: palette.yellow,
    borderRadius: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E5B400',
  },
  postCtaText: {
    color: palette.ink,
    fontSize: 14.5,
    fontWeight: '800',
  },
  sidebarScroll: {
    flex: 1,
    minHeight: 0,
  },
  sidebarNavList: {
    gap: 2,
    paddingBottom: 6,
  },
  navGroupLabel: {
    color: '#9CA3AF',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 2,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 10,
  },
  navItemActive: {
    backgroundColor: '#FFF9DB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  navItemText: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '600',
  },
  navItemTextActive: {
    color: palette.ink,
    fontWeight: '800',
  },
  navDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 6,
  },
  setupBanner: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FFC928',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 3,
    flexShrink: 0,
  },
  setupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  setupTitle: {
    color: palette.ink,
    fontSize: 12.5,
    fontWeight: '800',
  },
  setupDesc: {
    color: '#4B5563',
    fontSize: 11.5,
    lineHeight: 15.5,
  },
  sidebarFooter: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 6,
    flexShrink: 0,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
  },
  signOutText: {
    color: '#4B5563',
    fontSize: 14,
    fontWeight: '600',
  },
  mainCol: {
    flex: 1,
    minWidth: 0,
  },
  topBar: {
    minHeight: 68,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  menuBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: {
    color: palette.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  langRow: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    padding: 3,
    gap: 2,
    marginRight: 4,
  },
  langPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  langPillActive: {
    backgroundColor: '#FFFFFF',
  },
  langPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6B7280',
  },
  langPillTextActive: {
    color: palette.ink,
  },
  userChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    maxWidth: 190,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: palette.yellow,
    fontSize: 13,
    fontWeight: '800',
  },
  userName: {
    color: palette.ink,
    fontSize: 13.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  outlet: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  drawerBackdrop: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(15,23,42,0.45)',
  },
  drawerPanel: {
    width: 280,
    maxWidth: '84%',
    backgroundColor: '#FFFFFF',
    height: '100%',
    position: 'relative',
  },
  drawerClose: {
    position: 'absolute',
    top: 14,
    right: 12,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  pressedOpacity: {
    opacity: 0.86,
  },
  pressedBg: {
    backgroundColor: '#F3F4F6',
  },
});
