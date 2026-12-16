import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildMediaListCacheKey,
  clearMediaListCache,
  getCachedMediaList,
  getMediaListCacheGeneration,
  MEDIA_LIST_CACHE_MAX_ENTRIES,
  MEDIA_LIST_CACHE_TTL_MS,
  setCachedMediaList,
} from "./mediaListCache";
import type { MediaItem } from "@/types/media";

function makeItem(id: string): MediaItem {
  return {
    _id: id,
    title: `Title ${id}`,
    media_type: "Manhwa",
    status: "Active",
    progress_current: 1,
    progress_total: 10,
    last_updated: "2026-12-16T00:00:00.000Z",
  };
}

describe("mediaListCache", () => {
  beforeEach(() => {
    clearMediaListCache();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("expires entries after 45s TTL", () => {
    const key = buildMediaListCacheKey("sort_by=last_updated", 1, 24);
    setCachedMediaList(key, { items: [makeItem("1")], total: 1, has_more: false });
    expect(getCachedMediaList(key)?.items).toHaveLength(1);

    vi.advanceTimersByTime(MEDIA_LIST_CACHE_TTL_MS + 1);
    expect(getCachedMediaList(key)).toBeNull();
  });

  it("caps cache at 30 entries and evicts oldest entry", () => {
    for (let i = 1; i <= MEDIA_LIST_CACHE_MAX_ENTRIES + 1; i += 1) {
      const key = buildMediaListCacheKey(`search=q${i}`, 1, 24);
      setCachedMediaList(key, {
        items: [makeItem(`id-${i}`)],
        total: 1,
        has_more: false,
      });
    }

    expect(getCachedMediaList(buildMediaListCacheKey("search=q1", 1, 24))).toBeNull();
    expect(
      getCachedMediaList(
        buildMediaListCacheKey(`search=q${MEDIA_LIST_CACHE_MAX_ENTRIES + 1}`, 1, 24),
      )?.items[0]._id,
    ).toBe(`id-${MEDIA_LIST_CACHE_MAX_ENTRIES + 1}`);
  });

  it("ignores stale writes from an invalidated generation", () => {
    const gen = getMediaListCacheGeneration();
    clearMediaListCache();
    const key = buildMediaListCacheKey("sort_by=title", 1, 24);
    setCachedMediaList(key, { items: [makeItem("stale")], total: 1, has_more: false }, gen);
    expect(getCachedMediaList(key)).toBeNull();
  });
});
