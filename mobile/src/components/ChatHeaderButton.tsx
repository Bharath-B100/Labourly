import React, { useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Open chat"
      accessibilityHint={
        unreadCount > 0 ? `${unreadCount} unread messages` : undefined
      }
      onPress={handlePress}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
    >
      <Ionicons name="chatbubble-ellipses" size={22} color="#202326" />
      {unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </View>
      )}
    </Pressable>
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
    borderRadius: 20,
    backgroundColor: '#FFCC25',
    borderWidth: 1.5,
    borderColor: '#202326',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.95 }],
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: '#DC2626',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
});
