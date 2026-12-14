package in.nammacrew.auth;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Bounded in-memory sliding-window rate limiter protecting public auth endpoints against phone
 * enumeration and email credential stuffing.
 */
@Component
public class AuthRateLimiter {

  private static final int MAX_BUCKETS = 20_000;

  private static final String CAPACITY_MESSAGE =
      "Authentication is temporarily busy. Please try again shortly.";

  private static final class Bucket {
    private final long windowMillis;
    private final Deque<Long> attempts = new ArrayDeque<>();

    private Bucket(long windowSeconds) {
      this.windowMillis = Math.multiplyExact(windowSeconds, 1000L);
    }

    private void prune(long now) {
      long cutoff = now - windowMillis;
      while (!attempts.isEmpty() && attempts.peekFirst() < cutoff) {
        attempts.removeFirst();
      }
    }
  }

  // One bounded critical section keeps bucket creation, expiry removal and updates atomic. Auth
  // throttling is low volume; the hard cap also bounds the expiry scan's maximum work.
  private final Map<String, Bucket> buckets = new HashMap<>();

  /** Records one attempt immediately and throws HTTP 429 if the window limit is exceeded. */
  public synchronized void checkAndConsume(
      String bucketKey, int maxAttempts, long windowSeconds, String message) {
    requirePolicy(bucketKey, maxAttempts, windowSeconds);
    long now = Instant.now().toEpochMilli();
    Bucket bucket = getOrCreateBucket(bucketKey, windowSeconds, now);
    bucket.prune(now);
    if (bucket.attempts.size() >= maxAttempts) {
      throw new AuthFailure(429, message);
    }
    bucket.attempts.addLast(now);
  }

  /** Rejects immediately if failures already hit maxAttempts without consuming a slot yet. */
  public synchronized void ensureNotBlocked(
      String bucketKey, int maxFailures, long windowSeconds, String message) {
    requirePolicy(bucketKey, maxFailures, windowSeconds);
    Bucket bucket = buckets.get(bucketKey);
    if (bucket == null) {
      return;
    }
    requireMatchingWindow(bucket, windowSeconds);
    bucket.prune(Instant.now().toEpochMilli());
    if (bucket.attempts.size() >= maxFailures) {
      throw new AuthFailure(429, message);
    }
    if (bucket.attempts.isEmpty()) {
      buckets.remove(bucketKey);
    }
  }

  /** Records a failed authentication attempt (e.g., invalid password). */
  public synchronized void recordFailure(String bucketKey, long windowSeconds) {
    requirePolicy(bucketKey, 1, windowSeconds);
    long now = Instant.now().toEpochMilli();
    Bucket bucket = getOrCreateBucket(bucketKey, windowSeconds, now);
    bucket.prune(now);
    bucket.attempts.addLast(now);
  }

  public synchronized void clear(String bucketKey) {
    buckets.remove(bucketKey);
  }

  private Bucket getOrCreateBucket(String bucketKey, long windowSeconds, long now) {
    Bucket bucket = buckets.get(bucketKey);
    if (bucket != null) {
      requireMatchingWindow(bucket, windowSeconds);
      return bucket;
    }

    if (buckets.size() >= MAX_BUCKETS) {
      removeExpiredBuckets(now);
    }
    if (buckets.size() >= MAX_BUCKETS) {
      throw new AuthFailure(429, CAPACITY_MESSAGE);
    }

    bucket = new Bucket(windowSeconds);
    buckets.put(bucketKey, bucket);
    return bucket;
  }

  private void removeExpiredBuckets(long now) {
    Iterator<Map.Entry<String, Bucket>> iterator = buckets.entrySet().iterator();
    while (iterator.hasNext()) {
      Map.Entry<String, Bucket> entry = iterator.next();
      Bucket bucket = entry.getValue();
      bucket.prune(now);
      if (bucket.attempts.isEmpty()) {
        iterator.remove();
      }
    }
  }

  private static void requirePolicy(String bucketKey, int maxAttempts, long windowSeconds) {
    if (bucketKey == null || bucketKey.isBlank() || maxAttempts < 1 || windowSeconds < 1) {
      throw new IllegalArgumentException(
          "A valid rate-limit key and positive policy are required.");
    }
  }

  private static void requireMatchingWindow(Bucket bucket, long windowSeconds) {
    if (bucket.windowMillis != Math.multiplyExact(windowSeconds, 1000L)) {
      throw new IllegalStateException("Rate-limit key was reused with a different window.");
    }
  }
}
