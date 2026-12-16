import { Platform } from 'react-native';
import { apiFetch } from './client';

export async function registerPushToken(token: string): Promise<void> {
  const platform =
    Platform.OS === 'ios' ? 'IOS' : Platform.OS === 'web' ? 'WEB' : 'ANDROID';
  await apiFetch('/api/v1/notifications/push-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, platform }),
  });
}

export async function unregisterPushToken(token: string): Promise<void> {
  await apiFetch('/api/v1/notifications/push-token', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
}
