import { beforeEach, describe, expect, it } from "vitest";
import {
  clearRouteDataCache,
  getCachedRouteData,
  getRouteDataCacheGeneration,
  invalidateRouteDataPrefix,
  setCachedRouteData,
} from "./routeDataCache";

describe("routeDataCache", () => {
  beforeEach(() => {
    clearRouteDataCache();
  });

  it("stores and expires cached entries by TTL", () => {
    setCachedRouteData("home", { featured: "a" }, undefined, 1000);
    expect(getCachedRouteData("home", 1000)).toEqual({ featured: "a" });
    expect(getCachedRouteData("home", 46_001)).toBeNull();
  });

  it("rejects stale writes started before cache invalidation", () => {
    const startGen = getRouteDataCacheGeneration();
    clearRouteDataCache();
    setCachedRouteData("home", { stale: true }, startGen);
    expect(getCachedRouteData("home")).toBeNull();
  });

  it("invalidates keys by prefix without dropping unrelated entries", () => {
    setCachedRouteData("shelves:list", [1]);
    setCachedRouteData("shelves:detail:abc", [2]);
    setCachedRouteData("home", { ok: true });
    invalidateRouteDataPrefix("shelves:");
    expect(getCachedRouteData("shelves:list")).toBeNull();
    expect(getCachedRouteData("shelves:detail:abc")).toBeNull();
    expect(getCachedRouteData("home")).toEqual({ ok: true });
  });
});
