import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform, useWindowDimensions } from 'react-native';
import { AnimatedPressable } from '../../components/ui';
import { GlassTabBackground } from '../../components/theme';
import { Slot, Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useContext } from 'react';
import {
  GlassTabButton,
  TabIcon,
  CustomerTabLabel,
} from '../../components/GlassTabButton';
import {
  DraftNavigationGuard,
  type DraftExitGuard,
} from '../../navigation/DraftNavigationGuard';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import { WebAppShell } from '../../web/WebAppShell';

export default function CustomerLayout() {
  const guard: DraftExitGuard = useContext(DraftNavigationGuard);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { t } = useAppLanguage();
  if (Platform.OS === 'web') {
    return (
      <DraftNavigationGuard.Provider value={guard}>
        <WebAppShell role="CUSTOMER">
          <Slot />
        </WebAppShell>
      </DraftNavigationGuard.Provider>
    );
  }
  return (
    <DraftNavigationGuard.Provider value={guard}>
      <Tabs
        backBehavior="history"
        UNSTABLE_router={(original) => ({
          getStateForAction(state, action, options) {
            const next = original.getStateForAction(state, action, options);
            const current = state.routes[state.index ?? 0];
            const destination = next?.routes[next.index ?? 0];
            if (
              current?.name === 'post' &&
              next &&
              (destination?.key !== current.key ||
                JSON.stringify(destination?.params) !==
                  JSON.stringify(current.params)) &&
              guard.current?.(action)
            )
              return state;
            return next;
          },
        })}
        screenOptions={{
          headerShown: false,
          headerStyle: { backgroundColor: '#FFFFFF' },
          headerTintColor: '#202326',
          headerShadowVisible: false,
          tabBarActiveTintColor: '#202124',
          tabBarInactiveTintColor: '#737373',
          tabBarHideOnKeyboard: true,
          tabBarButton: (props) => <GlassTabButton {...props} />,
          tabBarActiveBackgroundColor: 'transparent',
          tabBarInactiveBackgroundColor: 'transparent',
          tabBarBackground: () => <GlassTabBackground count={4} />,
          tabBarItemStyle: {
            borderRadius: 0,
            marginHorizontal: 0,
            paddingVertical: 6,
            borderWidth: 0,
          },
          tabBarStyle: {
            backgroundColor: '#FFFFFF',
            borderTopWidth: 0,
            height: 64 + insets.bottom + Math.max(0, fontScale - 1) * 24,
            paddingTop: 0,
            paddingBottom: insets.bottom,
            marginHorizontal: 0,
            marginBottom: 0,
            borderRadius: 0,
            elevation: 0,
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            tabBarAccessibilityLabel: 'Home',
            tabBarLabel: ({ focused }) => (
              <CustomerTabLabel
                label={t('tabHome', 'Home')}
                focused={focused}
              />
            ),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon
                name={focused ? 'home' : 'home-outline'}
                color={color}
                focused={focused}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="discover"
          options={{
            title: 'Workers',
            tabBarAccessibilityLabel: 'Workers',
            tabBarLabel: ({ focused }) => (
              <CustomerTabLabel
                label={t('tabWorkers', 'Workers')}
                focused={focused}
              />
            ),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon
                name={focused ? 'search' : 'search-outline'}
                color={color}
                focused={focused}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="requirements"
          options={{
            title: 'My Requirements',
            tabBarAccessibilityLabel: 'My Requirements',
            tabBarLabel: ({ focused }) => (
              <CustomerTabLabel
                label={t('tabJobs', 'Jobs')}
                focused={focused}
              />
            ),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon
                name={focused ? 'briefcase' : 'briefcase-outline'}
                color={color}
                focused={focused}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="chat"
          options={{
            href: null,
            title: 'Chat',
          }}
        />
        <Tabs.Screen
          name="post"
          options={{ href: null, title: 'Post requirement' }}
        />
        <Tabs.Screen
          name="bookings"
          options={{ href: null, title: 'Bookings' }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarAccessibilityLabel: 'Profile',
            tabBarLabel: ({ focused }) => (
              <CustomerTabLabel
                label={t('tabProfile', 'Profile')}
                focused={focused}
              />
            ),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon
                name={focused ? 'person' : 'person-outline'}
                color={color}
                focused={focused}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="worker/[id]"
          options={{
            href: null,
            headerShown: true,
            title: 'Worker Details',
            headerLeft: () => (
              <AnimatedPressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  marginLeft: 8,
                  padding: 12,
                  minWidth: 48,
                  minHeight: 48,
                }}
              >
                <Ionicons name="arrow-back" size={24} color="#202326" />
              </AnimatedPressable>
            ),
          }}
        />
        <Tabs.Screen
          name="requirement/[id]"
          options={{
            href: null,
            headerShown: true,
            title: 'Requirement Details',
            headerLeft: () => (
              <AnimatedPressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  marginLeft: 8,
                  padding: 12,
                  minWidth: 48,
                  minHeight: 48,
                }}
              >
                <Ionicons name="arrow-back" size={24} color="#202326" />
              </AnimatedPressable>
            ),
          }}
        />
        <Tabs.Screen
          name="booking/[id]"
          options={{
            href: null,
            headerShown: true,
            title: 'Booking Details',
            headerLeft: () => (
              <AnimatedPressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  marginLeft: 8,
                  padding: 12,
                  minWidth: 48,
                  minHeight: 48,
                }}
              >
                <Ionicons name="arrow-back" size={24} color="#202326" />
              </AnimatedPressable>
            ),
          }}
        />
        <Tabs.Screen
          name="requirement/quotes"
          options={{
            href: null,
            headerShown: true,
            title: 'Quotes Received',
            headerLeft: () => (
              <AnimatedPressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  marginLeft: 8,
                  padding: 12,
                  minWidth: 48,
                  minHeight: 48,
                }}
              >
                <Ionicons name="arrow-back" size={24} color="#202326" />
              </AnimatedPressable>
            ),
          }}
        />
        <Tabs.Screen name="wallet" options={{ href: null }} />
        <Tabs.Screen name="saved-workers" options={{ href: null }} />
        <Tabs.Screen
          name="dispute/[bookingId]"
          options={{
            href: null,
            headerShown: true,
            title: 'Dispute & Rework',
            headerLeft: () => (
              <AnimatedPressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  marginLeft: 8,
                  padding: 12,
                  minWidth: 48,
                  minHeight: 48,
                }}
              >
                <Ionicons name="arrow-back" size={24} color="#202326" />
              </AnimatedPressable>
            ),
          }}
        />
      </Tabs>
    </DraftNavigationGuard.Provider>
  );
}
