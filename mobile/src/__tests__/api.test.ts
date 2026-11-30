import { getHealth, publicJson } from '../api/client';
import { getAppConfig } from '../api/appConfig';

const originalFetch = global.fetch;

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = jest.fn((_url, options) => {
    const signal = options?.signal;
    return new Promise((_resolve, reject) => {
      const abort = () => reject(new Error('aborted'));
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    });
  });
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

test('ends a stalled health request after ten seconds', async () => {
  const request = expect(getHealth()).rejects.toThrow('aborted');
  await jest.advanceTimersByTimeAsync(10_000);
  await request;
  expect(jest.getTimerCount()).toBe(0);
});

test('preserves caller cancellation before the timeout', async () => {
  const controller = new AbortController();
  const request = expect(getHealth(controller.signal)).rejects.toThrow(
    'aborted',
  );
  controller.abort();
  await request;
  expect(jest.getTimerCount()).toBe(0);
});

test('cleans up the timeout after a successful response', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ status: 'UP' }),
  });
  await expect(getHealth()).resolves.toEqual({ status: 'UP' });
  expect(jest.getTimerCount()).toBe(0);
});

test('publicJson waits through Render cold-start up to 60 seconds and app config cleans up timers', async () => {
  const stalled = expect(
    publicJson('/api/v1/auth/otp/request', { phone: '+919000000001' }),
  ).rejects.toThrow('aborted');
  await jest.advanceTimersByTimeAsync(15_000);
  expect(jest.getTimerCount()).toBe(1);
  await jest.advanceTimersByTimeAsync(45_000);
  await stalled;
  expect(jest.getTimerCount()).toBe(0);

  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      minVersion: '1.0.0',
      latestVersion: '1.0.1',
      maintenanceMode: false,
      supportEmail: 'labourly.work@gmail.com',
      legal: {
        privacyUrl: '/legal/privacy.html',
        termsUrl: '/legal/terms.html',
        deleteAccountUrl: '/legal/delete-account.html',
      },
    }),
  });
  const cfg = await getAppConfig();
  expect(cfg.legal.deleteAccountUrl).toBe('/legal/delete-account.html');
  expect(jest.getTimerCount()).toBe(0);
});
