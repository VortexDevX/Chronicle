import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  clearProfileAvatarCache,
  loadProfileAvatar,
  setCachedProfileAvatar,
} from "./profileAvatar";

beforeEach(() => clearProfileAvatarCache());
afterEach(() => vi.unstubAllGlobals());

it("deduplicates concurrent /api/profile avatar fetches across mounted instances", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: { avatar_url: "/api/profile/avatar?v=1" } })),
    );
  vi.stubGlobal("fetch", fetcher);

  const results = await Promise.all([
    loadProfileAvatar(),
    loadProfileAvatar(),
    loadProfileAvatar(),
  ]);
  expect(results).toEqual([
    "/api/profile/avatar?v=1",
    "/api/profile/avatar?v=1",
    "/api/profile/avatar?v=1",
  ]);
  expect(await loadProfileAvatar()).toBe("/api/profile/avatar?v=1");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("updates and clears cached avatar across session transitions", async () => {
  setCachedProfileAvatar("/api/profile/avatar?v=2");
  expect(await loadProfileAvatar()).toBe("/api/profile/avatar?v=2");

  clearProfileAvatarCache();
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { avatar_url: null } })));
  vi.stubGlobal("fetch", fetcher);
  expect(await loadProfileAvatar()).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
