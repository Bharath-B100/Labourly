const CONNECTIVITY_PATTERNS = [
  'unknownhostexception',
  'unable to resolve host',
  'no address associated with hostname',
  'network request failed',
  'failed to fetch',
  'fetch failed',
  'network error',
  'offline',
  'no internet connection',
  'server unreachable',
  'waking up',
  'econnrefused',
  'econnreset',
  'enotfound',
  'err_network',
  'socketexception',
  'connectexception',
  'cannot connect',
  'unable to connect',
  'connection failed',
  'connection refused',
  'connection timed out',
];

const TIMEOUT_PATTERNS = [
  'timed out',
  'timeout',
  'aborted',
  'aborterror',
  'etimedout',
  'sockettimeoutexception',
  'took too long to respond',
];

const COLD_START_STATUS_RE =
  /\b(502|503|504)\b|bad gateway|service unavailable|gateway timeout/i;

export function extractErrorMessage(
  error: unknown,
  fallback = 'Please try again.',
): string {
  if (error instanceof Error) {
    return error.message.trim() || fallback;
  }
  if (typeof error === 'string') {
    return error.trim() || fallback;
  }
  return fallback;
}

export function isConnectivityFailure(error: unknown): boolean {
  const raw = extractErrorMessage(error, '');
  if (!raw) return false;
  const lower = raw.toLowerCase();
  return (
    CONNECTIVITY_PATTERNS.some((pattern) => lower.includes(pattern)) ||
    TIMEOUT_PATTERNS.some((pattern) => lower.includes(pattern)) ||
    COLD_START_STATUS_RE.test(raw)
  );
}

export function formatNetworkError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  const raw = extractErrorMessage(error, fallback);
  const lower = raw.toLowerCase();

  if (lower === 'offline') {
    return raw;
  }
  if (TIMEOUT_PATTERNS.some((pattern) => lower.includes(pattern))) {
    return 'The Labourly server took too long to respond. First startup can take up to 45 seconds — please tap Try again.';
  }
  if (COLD_START_STATUS_RE.test(raw)) {
    return 'The Labourly server is waking up. Wait a few seconds and tap Try again.';
  }
  if (CONNECTIVITY_PATTERNS.some((pattern) => lower.includes(pattern))) {
    return 'No internet connection or server unreachable. Check Wi-Fi or mobile data and tap Try again.';
  }
  if (/\bjava\.[a-z0-9_.]+\b/i.test(raw)) {
    return fallback;
  }
  return raw;
}
