import { Ionicons } from '@expo/vector-icons';
import { palette } from './theme';
import { useRef } from 'react';
import { credentialEpoch } from '../auth/credentials';
import { Text, View, ActivityIndicator } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../api/client';
import { useSession } from '../auth/session';
import { Action, AnimatedPressable } from './ui';

export function SaveWorkerButton({
  workerId,
  compact = false,
}: {
  workerId: string;
  compact?: boolean;
}) {
  const session = useSession((state) => state.session);
  const cache = useQueryClient();
  const pending = useRef(false);
  const key = ['saved-worker', session?.userId, workerId];
  const allowed = session?.roles.includes('CUSTOMER');
  const query = useQuery({
    queryKey: key,
    queryFn: () =>
      apiJson<{ saved: boolean }>(`/api/v1/saved-workers/${workerId}`),
    enabled: !!allowed,
  });
  const mutation = useMutation({
    scope: { id: `saved-worker:${session?.userId}:${workerId}` },
    mutationFn: async ({
      saved,
      epoch,
      userId,
      targetId,
    }: {
      saved: boolean;
      epoch: number;
      userId: string;
      targetId: string;
    }) => {
      if (
        credentialEpoch() !== epoch ||
        useSession.getState().session?.userId !== userId
      )
        throw new Error('Account changed');
      await cache.cancelQueries({
        queryKey: ['saved-worker', userId, targetId],
      });
      if (
        credentialEpoch() !== epoch ||
        useSession.getState().session?.userId !== userId
      )
        throw new Error('Account changed');
      return apiJson<{ saved: boolean }>(`/api/v1/saved-workers/${targetId}`, {
        method: saved ? 'DELETE' : 'PUT',
      });
    },
    onSuccess: (result, { epoch, userId, targetId }) => {
      if (
        credentialEpoch() !== epoch ||
        useSession.getState().session?.userId !== userId
      )
        return;
      cache.setQueryData(['saved-worker', userId, targetId], result);
      void cache.invalidateQueries({
        queryKey: ['saved-workers', userId],
      });
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  if (!allowed) return null;
  const label = query.isError
    ? 'Retry saved status'
    : query.data?.saved
      ? 'Remove from saved workers'
      : 'Save worker';
  const loading = query.isPending || mutation.isPending;
  const onPress = () => {
    if (query.isError) {
      void query.refetch();
      return;
    }
    if (pending.current || loading) return;
    pending.current = true;
    mutation.mutate({
      saved: query.data?.saved ?? false,
      epoch: credentialEpoch(),
      userId: session!.userId,
      targetId: workerId,
    });
  };
  return (
    <View style={{ gap: 8, flexShrink: 1 }}>
      {compact ? (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: loading, busy: loading }}
          disabled={loading}
          onPress={onPress}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: query.data?.saved ? '#FECDD3' : '#E5E7EB',
            backgroundColor: query.data?.saved ? '#FFF1F2' : '#F8FAFC',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.78 : 1,
          })}
        >
          {loading ? (
            <ActivityIndicator size="small" color={palette.ink} />
          ) : (
            <Ionicons
              name={
                query.isError
                  ? 'refresh'
                  : query.data?.saved
                    ? 'heart'
                    : 'heart-outline'
              }
              size={22}
              color={query.data?.saved ? '#E11D48' : palette.ink}
            />
          )}
        </AnimatedPressable>
      ) : (
        <Action
          label={label}
          variant="secondary"
          loading={loading}
          onPress={onPress}
        />
      )}
      {mutation.isError && (
        <Text accessibilityRole="alert">
          Could not update saved workers. Please try again.
        </Text>
      )}
    </View>
  );
}
