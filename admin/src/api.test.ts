import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  requestGoogleChallenge,
  setToken,
  verifyAdminSession,
  verifyGoogleLogin,
} from './api';

beforeEach(() => setToken(null));
afterEach(() => vi.unstubAllGlobals());

test('Google challenge returns challenge and nonce pair', async () => {
  const payload = { challenge: 'signed-challenge', nonce: 'nonce-123' };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => payload }),
  );
  await expect(requestGoogleChallenge()).resolves.toEqual(payload);
});

test('Google sign-in reads the returned tokens and rejects invalid responses', async () => {
  const tokens = {
    accessToken: 'fictional-access',
    refreshToken: 'fictional-refresh',
  };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => tokens }),
  );
  await expect(verifyGoogleLogin('id-tok', 'chal')).resolves.toEqual(tokens);

  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
    }),
  );
  await expect(verifyGoogleLogin('id-tok', 'chal')).rejects.toThrow('429');
});

test('verifyAdminSession enforces ADMIN role authorization before login', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
    }),
  );
  await expect(verifyAdminSession('non-admin-token')).rejects.toThrow('403');

  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ totalUsers: 1 }),
    }),
  );
  await expect(verifyAdminSession('admin-token')).resolves.toBeUndefined();
});
