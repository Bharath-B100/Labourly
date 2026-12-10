import { AnimatedPressable } from './ui';
import React, { useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQuery, QueryClientContext } from '@tanstack/react-query';
import { getChatThreads } from '../api/chat';
import { useSession } from '../auth/session';

function ChatHeaderButtonView({
  role,
  onPress,
  unreadCount = 0,
}: {
  role: 'CUSTOMER' | 'WORKER';
  onPress?: () => void;
  unreadCount?: number;
}) {
  const router = useRouter();

  const handlePress = () => {
    if (onPress) {
      onPress();
      return;
    }
    router?.push?.(role === 'WORKER' ? '/(worker)/chat' : '/(customer)/chat');
  };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel="Open chat"
      accessibilityHint={
        unreadCount > 0 ? `${unreadCount} unread messages` : undefined
      }
      onPress={handlePress}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
    >
      <Ionicons name="chatbubble-ellipses-outline" size={22} color="#202124" />
      {unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

function ChatHeaderButtonWithBadge({
  role,
  onPress,
  userId,
}: {
  role: 'CUSTOMER' | 'WORKER';
  onPress?: () => void;
  userId: string;
}) {
  const { data: threads, isError } = useQuery({
    queryKey: ['chat-threads', userId],
    queryFn: async () => (await getChatThreads()) ?? [],
    enabled: !!userId,
    retry: false,
    staleTime: 15_000,
    refetchInterval: 15_000,
  });

  const unreadCount =
    !isError && Array.isArray(threads)
      ? threads.reduce((sum, item) => sum + (Number(item?.unreadCount) || 0), 0)
      : 0;

  return (
    <ChatHeaderButtonView
      role={role}
      onPress={onPress}
      unreadCount={unreadCount}
    />
  );
}

export function ChatHeaderButton({
  role,
  onPress,
}: {
  role: 'CUSTOMER' | 'WORKER';
  onPress?: () => void;
}) {
  const session = useSession((state) => state.session);
  const client = useContext(QueryClientContext);
  const isAuthenticated = !!session && session.onboardingState === 'COMPLETED';

  if (isAuthenticated && client && session?.userId) {
    return (
      <ChatHeaderButtonWithBadge
        role={role}
        onPress={onPress}
        userId={session.userId}
      />
    );
  }

  return <ChatHeaderButtonView role={role} onPress={onPress} />;
}

const styles = StyleSheet.create({
  container: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#E8E8E8',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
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
