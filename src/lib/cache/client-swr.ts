/**
 * Lightweight module-level stale-while-revalidate (SWR) cache for client workspaces.
 * Survives Next.js route switches so revisited tabs render on frame 1 while revalidating silently.
 */

type CacheEntry<T> = {
  data: T;
  fetchedAt: number;
};

const store = new Map<string, CacheEntry<unknown>>();
const DEFAULT_TTL_MS = 60_000;

export function readClientCache<T>(key: string, ttlMs = DEFAULT_TTL_MS): { data: T; fresh: boolean } | null {
  const entry = store.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  return {
    data: entry.data,
    fresh: Date.now() - entry.fetchedAt < ttlMs,
  };
}

export function writeClientCache<T>(key: string, data: T): void {
  store.set(key, { data, fetchedAt: Date.now() });
}

export function invalidateClientCache(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
