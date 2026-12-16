import { expect, it } from "vitest";
import { useMediaStore } from "./mediaStore";
import type { MediaItem } from "@/types/media";
import {
  buildMediaListCacheKey,
  getCachedMediaList,
  setCachedMediaList,
} from "@/lib/client/mediaListCache";

it("clears private collection, caches, and open panels when a session ends or user switches", () => {
  const item: MediaItem = {
    _id: "private",
    title: "Private story",
    media_type: "Anime",
    status: "Active",
    progress_current: 1,
    progress_total: 12,
    last_updated: "2026-10-31",
  };
  const key = buildMediaListCacheKey("sort_by=last_updated", 1, 24);
  setCachedMediaList(key, { items: [item], total: 1, has_more: false });

  useMediaStore.setState({
    username: "alice",
    avatarUrl: "/api/profile/avatar?v=1",
    media: [item],
    total: 1,
    detailsMedia: item,
    modalOpen: true,
    modalMedia: item,
    settingsOpen: true,
    selectedIds: new Set([item._id]),
  });

  useMediaStore.getState().setAuth("unauthenticated");
  expect(useMediaStore.getState()).toMatchObject({
    media: [],
    total: 0,
    avatarUrl: undefined,
    detailsMedia: null,
    modalOpen: false,
    modalMedia: null,
    settingsOpen: false,
  });
  expect(useMediaStore.getState().selectedIds.size).toBe(0);
  expect(getCachedMediaList(key)).toBeNull();

  // Invalidates query cache on refreshMedia() and resets avatarUrl on user switch
  setCachedMediaList(key, { items: [item], total: 1, has_more: false });
  useMediaStore.getState().refreshMedia();
  expect(getCachedMediaList(key)).toBeNull();

  useMediaStore.setState({ username: "alice", avatarUrl: "/api/profile/avatar?v=2" });
  useMediaStore.getState().setAuth("authenticated", "bob");
  expect(useMediaStore.getState().avatarUrl).toBeUndefined();
});

it("supports patchMediaItem, upsertMediaItem, removeMediaItems, and restoreMediaSnapshot", () => {
  const itemA: MediaItem = {
    _id: "a",
    title: "Story A",
    media_type: "Manhwa",
    status: "Active",
    progress_current: 4.5,
    progress_total: 20,
    last_updated: "2026-12-16T00:00:00.000Z",
  };
  const itemB: MediaItem = {
    _id: "b",
    title: "Story B",
    media_type: "Anime",
    status: "Planned",
    progress_current: 0,
    progress_total: 12,
    last_updated: "2026-12-16T00:00:00.000Z",
  };

  useMediaStore.setState({
    media: [itemA],
    total: 1,
    detailsMedia: itemA,
    selectedIds: new Set(["a"]),
  });

  useMediaStore.getState().patchMediaItem("a", { progress_current: 5.5 });
  expect(useMediaStore.getState().media[0].progress_current).toBe(5.5);
  expect(useMediaStore.getState().detailsMedia?.progress_current).toBe(5.5);

  useMediaStore.getState().upsertMediaItem(itemB, { prependIfMissing: true });
  expect(useMediaStore.getState().media.map((m) => m._id)).toEqual(["b", "a"]);
  expect(useMediaStore.getState().total).toBe(2);

  useMediaStore.getState().upsertMediaItem({ ...itemB, status: "Active" });
  expect(useMediaStore.getState().media[0].status).toBe("Active");
  expect(useMediaStore.getState().total).toBe(2);

  const snapshot = {
    media: useMediaStore.getState().media,
    total: useMediaStore.getState().total,
    detailsMedia: useMediaStore.getState().detailsMedia,
  };

  useMediaStore.getState().removeMediaItems(["a"]);
  expect(useMediaStore.getState().media.map((m) => m._id)).toEqual(["b"]);
  expect(useMediaStore.getState().total).toBe(1);
  expect(useMediaStore.getState().detailsMedia).toBeNull();
  expect(useMediaStore.getState().selectedIds.size).toBe(0);

  useMediaStore.getState().restoreMediaSnapshot(snapshot);
  expect(useMediaStore.getState().media.map((m) => m._id)).toEqual(["b", "a"]);
  expect(useMediaStore.getState().total).toBe(2);
  expect(useMediaStore.getState().detailsMedia?._id).toBe("a");
});
