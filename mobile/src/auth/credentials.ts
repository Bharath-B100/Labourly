import { z } from 'zod';
import {
  deleteStorageItem,
  getStorageItem,
  setStorageItem,
} from '../utils/platformStorage';

export const credentialsSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
});
export type Credentials = z.infer<typeof credentialsSchema>;
const KEY = 'nammacrew.credentials';
const listeners = new Set<() => void>();
let writes: Promise<unknown> = Promise.resolve();
let epoch = 0;
export function credentialEpoch() {
  return epoch;
}
async function readStored(): Promise<Credentials | null> {
  const value = await getStorageItem(KEY);
  if (!value) return null;
  return credentialsSchema.parse(JSON.parse(value));
}
export async function readCredentials() {
  await writes;
  return readStored();
}
export function onCredentialsCleared(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
// One encrypted record avoids storing an access token from one rotation with another refresh token.
export function storeCredentials(
  value: Credentials | null,
  expectedRefresh?: string,
): Promise<boolean> {
  if (!expectedRefresh) epoch++;
  const operation = writes.then(async () => {
    if (
      expectedRefresh &&
      (await readStored())?.refreshToken !== expectedRefresh
    )
      return false;
    if (value)
      await setStorageItem(
        KEY,
        JSON.stringify(credentialsSchema.parse(value)),
        {
          sensitive: true,
        },
      );
    else {
      if (expectedRefresh) epoch++;
      await deleteStorageItem(KEY);
      // Retire the old implementation's separate storage keys as well.
      await deleteStorageItem('accessToken');
      await deleteStorageItem('refreshToken');
      listeners.forEach((listener) => listener());
    }
    return true;
  });
  writes = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}
