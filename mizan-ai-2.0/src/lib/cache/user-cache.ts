interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_ENTRIES = 2000;
const readCache = new Map<string, CacheEntry<unknown>>();
const inflightReads = new Map<string, Promise<unknown>>();
const userVersions = new Map<string, number>();

function isTestEnv(): boolean {
  return Boolean(process.env.VITEST || process.env.NODE_ENV === "test");
}

/**
 * Per-user bounded short-TTL read cache with single-flight deduplication and
 * generation-based invalidation (prevents stale in-flight reads from repopulating
 * the cache after a concurrent write invalidates the user's cache).
 */
export async function getOrLoadUserCache<T>(
  userId: string,
  subKey: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  if (isTestEnv()) {
    return loader();
  }

  const key = `${userId}:${subKey}`;
  const now = Date.now();
  const existing = readCache.get(key) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return existing.value;
  }
  if (existing) {
    readCache.delete(key);
  }

  const inflight = inflightReads.get(key) as Promise<T> | undefined;
  if (inflight) {
    return inflight;
  }

  const startVersion = userVersions.get(userId) ?? 0;

  const promise = (async () => {
    const val = await loader();
    // Only cache if no write invalidated this user while the read was in flight
    if ((userVersions.get(userId) ?? 0) === startVersion) {
      if (readCache.size >= MAX_ENTRIES) {
        const oldestKey = readCache.keys().next().value;
        if (oldestKey) readCache.delete(oldestKey);
      }
      readCache.set(key, { value: val, expiresAt: Date.now() + ttlMs });
    }
    return val;
  })();

  inflightReads.set(key, promise);
  try {
    return await promise;
  } finally {
    if (inflightReads.get(key) === promise) {
      inflightReads.delete(key);
    }
  }
}

export function invalidateUserReadCaches(userId: string): void {
  userVersions.set(userId, (userVersions.get(userId) ?? 0) + 1);
  const prefix = `${userId}:`;
  for (const key of readCache.keys()) {
    if (key.startsWith(prefix)) {
      readCache.delete(key);
    }
  }
  for (const key of inflightReads.keys()) {
    if (key.startsWith(prefix)) {
      inflightReads.delete(key);
    }
  }
}
