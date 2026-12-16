import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAniListCache,
  fetchAniListMediaById,
  getDisplayTitle,
  searchAniListMedia,
} from "./anilist";

describe("anilist", () => {
  beforeEach(() => {
    clearAniListCache();
    vi.restoreAllMocks();
  });

  describe("getDisplayTitle", () => {
    it("prioritizes english then romaji then native", () => {
      expect(
        getDisplayTitle({ english: "Solo Leveling", romaji: "Ore dake", native: "나 혼자" }),
      ).toEqual({ main: "Solo Leveling", sub: "Ore dake" });

      expect(getDisplayTitle({ english: null, romaji: "Ore dake", native: "나 혼자" })).toEqual({
        main: "Ore dake",
        sub: "나 혼자",
      });

      expect(getDisplayTitle({ english: null, romaji: null, native: "나 혼자" })).toEqual({
        main: "나 혼자",
        sub: null,
      });
    });
  });

  describe("fetchAniListMediaById and caching", () => {
    it("fetches media by id and uses cache on subsequent calls", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "x-ratelimit-remaining": "20" }),
        json: async () => ({
          data: {
            Media: {
              id: 1001,
              title: { english: "Solo Leveling", romaji: null, native: null },
              countryOfOrigin: "KR",
              format: "TV",
              status: "RELEASING",
              episodes: 12,
              coverImage: { extraLarge: "https://example.com/sl.jpg", large: null, medium: null },
            },
          },
        }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const first = await fetchAniListMediaById(1001);
      expect(first).not.toBeNull();
      expect(first?.id).toBe(1001);
      expect(first?.title.english).toBe("Solo Leveling");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Second call should come from cache
      const second = await fetchAniListMediaById(1001);
      expect(second?.id).toBe(1001);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("returns null on invalid id", async () => {
      const res = await fetchAniListMediaById(-1);
      expect(res).toBeNull();
    });
  });

  describe("searchAniListMedia", () => {
    it("returns parsed search results with english titles and country filter", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "x-ratelimit-remaining": "25" }),
        json: async () => ({
          data: {
            Page: {
              media: [
                {
                  id: 999,
                  title: {
                    english: "Battle Through the Heavens",
                    romaji: "Doupo Cangqiong",
                    native: "斗破苍穹",
                  },
                  countryOfOrigin: "CN",
                  format: "ONA",
                  status: "RELEASING",
                  episodes: 104,
                  coverImage: {
                    extraLarge: "https://example.com/btth.jpg",
                    large: null,
                    medium: null,
                  },
                },
              ],
            },
          },
        }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const results = await searchAniListMedia("Battle Through", { countryOfOrigin: "CN" });
      expect(results).toHaveLength(1);
      expect(results[0].anilistId).toBe(999);
      expect(results[0].title).toBe("Battle Through the Heavens");
      expect(results[0].subtitle).toBe("Doupo Cangqiong");
      expect(results[0].countryOfOrigin).toBe("CN");
    });

    it("returns empty array for short query", async () => {
      const results = await searchAniListMedia("a");
      expect(results).toEqual([]);
    });
  });

  describe("serverless rate-limit fail-fast & bounded cache", () => {
    it("fails fast without sleeping when rateLimitResetEpochSeconds requires >1500ms wait", async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ "retry-after": "30" }),
        json: async () => ({}),
      });
      vi.stubGlobal("fetch", fetchMock);

      const started = Date.now();
      const first = await searchAniListMedia("Solo Leveling");
      const second = await searchAniListMedia("Tower of God");
      const elapsed = Date.now() - started;

      expect(first).toEqual([]);
      expect(second).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(elapsed).toBeLessThan(500);
    });

    it("fails fast when per-minute request window is saturated", async () => {
      const fetchMock = vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ "x-ratelimit-remaining": "25" }),
        json: async () => ({ data: { Page: { media: [] } } }),
      }));
      vi.stubGlobal("fetch", fetchMock);

      const started = Date.now();
      for (let i = 0; i < 30; i += 1) {
        await searchAniListMedia(`Query ${i}`);
      }
      const elapsed = Date.now() - started;

      expect(fetchMock).toHaveBeenCalledTimes(25);
      expect(elapsed).toBeLessThan(500);
    });

    it("caps mediaCache at 500 entries and evicts oldest entries", async () => {
      const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body || "{}"));
        const id = Number(body.variables?.id || 1);
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "x-ratelimit-remaining": "25" }),
          json: async () => ({
            data: {
              Media: {
                id,
                title: { english: `Anime ${id}`, romaji: null, native: null },
                countryOfOrigin: "JP",
                format: "TV",
                status: "FINISHED",
                episodes: 12,
                coverImage: null,
              },
            },
          }),
        };
      });
      vi.stubGlobal("fetch", fetchMock);

      // Clear per-minute window across batches via fake timers without tripping 24h cache TTL
      vi.useFakeTimers();
      try {
        for (let i = 1; i <= 501; i += 1) {
          if (i > 1 && (i - 1) % 25 === 0) {
            await vi.advanceTimersByTimeAsync(61_000);
          }
          await fetchAniListMediaById(i);
        }

        const callsAfter501 = fetchMock.mock.calls.length;
        expect(callsAfter501).toBe(501);

        // Entry 501 and entry 2 must still be cached
        await fetchAniListMediaById(501);
        await fetchAniListMediaById(2);
        expect(fetchMock).toHaveBeenCalledTimes(501);

        // Entry 1 was evicted as oldest when 501 was inserted
        await vi.advanceTimersByTimeAsync(61_000);
        await fetchAniListMediaById(1);
        expect(fetchMock).toHaveBeenCalledTimes(502);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
