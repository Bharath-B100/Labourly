import {
  formatNetworkError,
  isConnectivityFailure,
} from '../utils/networkError';

describe('networkError formatting', () => {
  test('maps raw Android UnknownHostException to calm offline copy', () => {
    const raw =
      'fetch failed: java.net.UnknownHostException: Unable to resolve host "labourly-api.onrender.com": No address associated with hostname';
    expect(isConnectivityFailure(new Error(raw))).toBe(true);
    const formatted = formatNetworkError(new Error(raw));
    expect(formatted).toContain('No internet connection');
    expect(formatted).not.toContain('UnknownHostException');
    expect(formatted).not.toContain('java.net');
  });

  test('maps aborted/timed-out requests to Render cold-start retry guidance', () => {
    expect(isConnectivityFailure(new Error('Request aborted'))).toBe(true);
    expect(formatNetworkError('Request timed out after 45000ms')).toContain(
      '45 seconds',
    );
  });

  test('maps 502/503 gateway errors to server waking-up message', () => {
    expect(isConnectivityFailure('HTTP 503 Service Unavailable')).toBe(true);
    expect(formatNetworkError('HTTP 503 Service Unavailable')).toContain(
      'waking up',
    );
  });

  test('preserves idempotency when formatted connectivity messages are re-checked', () => {
    const samples = [
      'fetch failed: java.net.UnknownHostException: Unable to resolve host "labourly-api.onrender.com"',
      'Request aborted',
      'HTTP 503 Service Unavailable',
    ];
    for (const sample of samples) {
      const formatted = formatNetworkError(sample);
      expect(isConnectivityFailure(formatted)).toBe(true);
    }
  });

  test('preserves validation and domain errors untouched', () => {
    const validation =
      'Enter a valid phone number, including the country code.';
    const otpMsg = 'Code is invalid, expired or already used.';
    expect(isConnectivityFailure(validation)).toBe(false);
    expect(isConnectivityFailure(otpMsg)).toBe(false);
    expect(isConnectivityFailure('Offline')).toBe(true);
    expect(formatNetworkError('Offline')).toBe('Offline');
    expect(formatNetworkError(validation)).toBe(validation);
    expect(formatNetworkError(otpMsg)).toBe(otpMsg);
  });
});
