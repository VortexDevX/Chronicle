import type { MediaItem } from "@/types/media";

export type MediaListPage = {
  items: MediaItem[];
  total: number;
  has_more: boolean;
};

export const MEDIA_LIST_CACHE_TTL_MS = 45_000;
export const MEDIA_LIST_CACHE_MAX_ENTRIES = 30;

type CacheEntry = {
  data: MediaListPage;
  expiresAt: number;
};

const cache = new Map<string, CacheEntry>();
let generation = 0;

export function buildMediaListCacheKey(query: string, page: number, limit = 24): string {
  const separator = query ? "&" : "";
  return `page=${page}&limit=${limit}${separator}${query}`;
}

export function getMediaListCacheGeneration(): number {
  return generation;
}

export function clearMediaListCache(): void {
  cache.clear();
  generation += 1;
}

export function getCachedMediaList(key: string, now = Date.now()): MediaListPage | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data;
}

export function setCachedMediaList(
  key: string,
  data: MediaListPage,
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
  while (cache.size >= MEDIA_LIST_CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  cache.set(key, {
    data,
    expiresAt: now + MEDIA_LIST_CACHE_TTL_MS,
  });
}
