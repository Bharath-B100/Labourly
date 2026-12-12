package in.nammacrew.auth;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Bounded in-memory sliding-window rate limiter protecting public auth endpoints against phone
 * enumeration and email credential stuffing.
 */
@Component
public class AuthRateLimiter {

  private static final int MAX_BUCKETS = 20_000;

  private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();

  /** Records one attempt immediately and throws HTTP 429 if the window limit is exceeded. */
  public void checkAndConsume(
      String bucketKey, int maxAttempts, long windowSeconds, String message) {
    long now = Instant.now().toEpochMilli();
    long cutoff = now - windowSeconds * 1000L;
    evictIfNeeded(cutoff);
    Deque<Long> deque = buckets.computeIfAbsent(bucketKey, k -> new ArrayDeque<>());
    synchronized (deque) {
      pruneExpired(deque, cutoff);
      if (deque.size() >= maxAttempts) {
        throw new AuthFailure(429, message);
      }
      deque.addLast(now);
    }
  }

  /** Rejects immediately if failures already hit maxAttempts without consuming a slot yet. */
  public void ensureNotBlocked(
      String bucketKey, int maxFailures, long windowSeconds, String message) {
    Deque<Long> deque = buckets.get(bucketKey);
    if (deque == null) {
      return;
    }
    long cutoff = Instant.now().toEpochMilli() - windowSeconds * 1000L;
    synchronized (deque) {
      pruneExpired(deque, cutoff);
      if (deque.size() >= maxFailures) {
        throw new AuthFailure(429, message);
      }
      if (deque.isEmpty()) {
        buckets.remove(bucketKey, deque);
      }
    }
  }

  /** Records a failed authentication attempt (e.g., invalid password). */
  public void recordFailure(String bucketKey, long windowSeconds) {
    long now = Instant.now().toEpochMilli();
    long cutoff = now - windowSeconds * 1000L;
    evictIfNeeded(cutoff);
    Deque<Long> deque = buckets.computeIfAbsent(bucketKey, k -> new ArrayDeque<>());
    synchronized (deque) {
      pruneExpired(deque, cutoff);
      deque.addLast(now);
    }
  }

  public void clear(String bucketKey) {
    buckets.remove(bucketKey);
  }

  private void evictIfNeeded(long cutoff) {
    if (buckets.size() < MAX_BUCKETS) {
      return;
    }
    buckets
        .entrySet()
        .removeIf(
            entry -> {
              Deque<Long> deque = entry.getValue();
              synchronized (deque) {
                pruneExpired(deque, cutoff);
                return deque.isEmpty();
              }
            });
    if (buckets.size() >= MAX_BUCKETS) {
      buckets.clear();
    }
  }

  private static void pruneExpired(Deque<Long> deque, long cutoff) {
    while (!deque.isEmpty() && deque.peekFirst() < cutoff) {
      deque.removeFirst();
    }
  }
}
