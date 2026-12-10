import { AnimatedPressable } from './ui';
import React, { useContext } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQuery, QueryClientContext } from '@tanstack/react-query';
import { getUnreadCount } from '../api/notifications';
import { useSession } from '../auth/session';
import { forNotificationAccount } from '../notifications/session';

function NotificationBellContent() {
  const router = useRouter();
  const session = useSession((state) => state.session);
  const { data: unreadCount = 0, isError } = useQuery({
    queryKey: ['notifications-unread-count', session?.userId],
    queryFn: () => forNotificationAccount(session!.userId, getUnreadCount),
    enabled: !!session,
    retry: false,
    refetchInterval: 15_000,
  });

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={
        isError
          ? 'Notifications, count unavailable'
          : `Notifications, ${unreadCount} unread`
      }
      onPress={() => router?.push?.('/notifications')}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
    >
      <Ionicons name="notifications-outline" size={22} color="#202124" />
      {!isError && unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

export function NotificationBell() {
  const session = useSession((state) => state.session);
  const isAuthenticated = !!session && session.onboardingState === 'COMPLETED';

  const client = useContext(QueryClientContext);

  if (!isAuthenticated || !client) return null;

  return <NotificationBellContent />;
}

const styles = StyleSheet.create({
  container: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderRadius: 14,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  pressed: {
    backgroundColor: '#EFEFEF',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: '#202124',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFC928',
    fontSize: 10,
    fontWeight: '800',
  },
});
