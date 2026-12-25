export const ROUTE_DATA_CACHE_TTL_MS = 45_000;
const ROUTE_DATA_CACHE_MAX_ENTRIES = 40;

type CacheEntry = {
  data: unknown;
  expiresAt: number;
};

const cache = new Map<string, CacheEntry>();
let generation = 0;

export function getRouteDataCacheGeneration(): number {
  return generation;
}

export function clearRouteDataCache(): void {
  cache.clear();
  generation += 1;
}

export function invalidateRouteDataPrefix(prefix: string): void {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
  generation += 1;
}

export function getCachedRouteData<T>(key: string, now = Date.now()): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data as T;
}

export function setCachedRouteData<T>(
  key: string,
  data: T,
  expectedGeneration?: number,
  now = Date.now(),
): void {
  if (expectedGeneration !== undefined && expectedGeneration !== generation) {
    return;
  }
  for (const [k, entry] of cache) {
    if (entry.expiresAt <= now) {
      cache.delete(k);
    }
  }
  if (cache.has(key)) {
    cache.delete(key);
  }
  while (cache.size >= ROUTE_DATA_CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  cache.set(key, {
    data,
    expiresAt: now + ROUTE_DATA_CACHE_TTL_MS,
  });
}
