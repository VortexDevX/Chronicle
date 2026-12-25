import { create } from "zustand";
import { MediaItem } from "@/types/media";
import { clearShelfPicker } from "@/lib/client/shelfPicker";
import { clearProfileAvatarCache } from "@/lib/client/profileAvatar";
import { clearMediaListCache } from "@/lib/client/mediaListCache";
import { clearRouteDataCache } from "@/lib/client/routeDataCache";

export interface GlobalStats {
  total: number;
  watching: number;
  completed: number;
  planned: number;
  onHold: number;
  dropped: number;
  avgRating: string | number;
  byType: Record<string, number>;
}

export interface AppState {
  username: string;
  avatarUrl: string | null | undefined;
  authStatus: "loading" | "authenticated" | "unauthenticated";
  media: MediaItem[];
  mediaRev: number;
  search: string;
  filterType: string;
  filterStatus: string;
  sortBy: string;
  loading: boolean;
  loadingMore: boolean;
  page: number;
  limit: number;
  hasMore: boolean;
  total: number;
  bulkMode: boolean;
  bulkAction: "" | "status" | "increment" | "delete";
  selectedIds: Set<string>;
  pendingActionIds: Set<string>;
  globalStats: GlobalStats | null;
  activeRoute: "home" | "library" | "updates" | "analytics" | "queue" | "droppedyard" | "shelves";
  modalOpen: boolean;
  modalMedia: MediaItem | null;
  settingsOpen: boolean;
  detailsMedia: MediaItem | null;

  // Actions
  setAuth: (status: "loading" | "authenticated" | "unauthenticated", username?: string) => void;
  setAvatarUrl: (avatarUrl: string | null | undefined) => void;
  setMedia: (media: MediaItem[], total: number, hasMore: boolean, replace?: boolean) => void;
  patchMediaItem: (id: string, patch: Partial<MediaItem>) => void;
  upsertMediaItem: (item: MediaItem, options?: { prependIfMissing?: boolean }) => void;
  removeMediaItems: (ids: string[]) => void;
  restoreMediaSnapshot: (snapshot: {
    media: MediaItem[];
    total: number;
    detailsMedia: MediaItem | null;
  }) => void;
  updateFilters: (updates: Partial<AppState>) => void;
  toggleBulkMode: (mode: boolean) => void;
  setBulkAction: (action: "" | "status" | "increment" | "delete") => void;
  toggleSelection: (id: string, select?: boolean) => void;
  clearSelection: () => void;
  setLoading: (loading: boolean, loadingMore?: boolean) => void;
  setPendingAction: (id: string, isPending: boolean) => void;
  setGlobalStats: (stats: GlobalStats | null) => void;
  setActiveRoute: (
    route: "home" | "library" | "updates" | "analytics" | "queue" | "droppedyard" | "shelves",
  ) => void;
  openModal: (media?: MediaItem | null) => void;
  closeModal: () => void;
  refreshMedia: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  openDetails: (media: MediaItem) => void;
  closeDetails: () => void;
}

export const useMediaStore = create<AppState>((set, get) => ({
  username: "",
  avatarUrl: undefined,
  authStatus: "loading",
  media: [],
  mediaRev: 0,
  search: "",
  filterType: "",
  filterStatus: "",
  sortBy: "last_updated",
  loading: false,
  loadingMore: false,
  page: 1,
  limit: 24,
  hasMore: false,
  total: 0,
  bulkMode: false,
  bulkAction: "",
  selectedIds: new Set<string>(),
  pendingActionIds: new Set<string>(),
  globalStats: null,
  activeRoute: "library",
  modalOpen: false,
  modalMedia: null,
  settingsOpen: false,
  detailsMedia: null,

  setAuth: (status, username) => {
    const resetSession =
      status !== "authenticated" || Boolean(username && username !== get().username);
    if (resetSession) {
      clearShelfPicker();
      clearProfileAvatarCache();
      clearMediaListCache();
      clearRouteDataCache();
    }
    set({
      authStatus: status,
      username: username || "",
      ...(resetSession ? { avatarUrl: undefined } : {}),
      ...(status === "unauthenticated"
        ? {
            media: [],
            total: 0,
            hasMore: false,
            detailsMedia: null,
            modalOpen: false,
            modalMedia: null,
            settingsOpen: false,
            selectedIds: new Set<string>(),
          }
        : {}),
    });
  },

  setAvatarUrl: (avatarUrl) => set({ avatarUrl }),

  setMedia: (media, total, hasMore, replace = false) =>
    set((state) => {
      if (replace) {
        const seen = new Set<string>();
        const deduped: MediaItem[] = [];
        for (const item of media) {
          if (item && item._id && !seen.has(item._id)) {
            seen.add(item._id);
            deduped.push(item);
          }
        }
        return { media: deduped, total, hasMore };
      }

      const seen = new Set<string>(state.media.map((m) => m._id));
      const dedupedNew: MediaItem[] = [];
      for (const item of media) {
        if (item && item._id && !seen.has(item._id)) {
          seen.add(item._id);
          dedupedNew.push(item);
        }
      }
      return {
        media: [...state.media, ...dedupedNew],
        total,
        hasMore,
      };
    }),

  patchMediaItem: (id, patch) =>
    set((state) => {
      let changed = false;
      const nextMedia = state.media.map((item) => {
        if (item._id !== id) return item;
        changed = true;
        return { ...item, ...patch };
      });
      const nextDetails =
        state.detailsMedia && state.detailsMedia._id === id
          ? { ...state.detailsMedia, ...patch }
          : state.detailsMedia;
      if (!changed && nextDetails === state.detailsMedia) return state;
      return {
        ...(changed ? { media: nextMedia } : {}),
        ...(nextDetails !== state.detailsMedia ? { detailsMedia: nextDetails } : {}),
      };
    }),

  upsertMediaItem: (item, options) =>
    set((state) => {
      if (!item?._id) return state;
      const exists = state.media.some((candidate) => candidate._id === item._id);
      const nextDetails =
        state.detailsMedia && state.detailsMedia._id === item._id ? item : state.detailsMedia;

      if (exists) {
        return {
          media: state.media.map((candidate) => (candidate._id === item._id ? item : candidate)),
          ...(nextDetails !== state.detailsMedia ? { detailsMedia: nextDetails } : {}),
        };
      }

      if (!options?.prependIfMissing) {
        return nextDetails !== state.detailsMedia ? { detailsMedia: nextDetails } : state;
      }

      return {
        media: [item, ...state.media],
        total: state.total + 1,
        ...(nextDetails !== state.detailsMedia ? { detailsMedia: nextDetails } : {}),
      };
    }),

  removeMediaItems: (ids) =>
    set((state) => {
      if (ids.length === 0) return state;
      const idSet = new Set(ids);
      const nextMedia = state.media.filter((item) => !idSet.has(item._id));
      const removedCount = state.media.length - nextMedia.length;
      const nextDetails =
        state.detailsMedia && idSet.has(state.detailsMedia._id) ? null : state.detailsMedia;
      const nextSelected = new Set<string>();
      let selectionChanged = false;
      for (const selectedId of state.selectedIds) {
        if (idSet.has(selectedId)) {
          selectionChanged = true;
        } else {
          nextSelected.add(selectedId);
        }
      }
      if (removedCount === 0 && nextDetails === state.detailsMedia && !selectionChanged) {
        return state;
      }
      return {
        media: nextMedia,
        total: Math.max(0, state.total - removedCount),
        detailsMedia: nextDetails,
        ...(selectionChanged ? { selectedIds: nextSelected } : {}),
      };
    }),

  restoreMediaSnapshot: (snapshot) =>
    set({
      media: snapshot.media,
      total: snapshot.total,
      detailsMedia: snapshot.detailsMedia,
    }),

  updateFilters: (updates) =>
    set((state) => {
      const changed = Object.entries(updates).some(
        ([key, value]) => state[key as keyof AppState] !== value,
      );
      return changed ? { ...state, ...updates } : state;
    }),

  toggleBulkMode: (bulkMode) => set({ bulkMode, selectedIds: new Set(), bulkAction: "" }),

  setBulkAction: (bulkAction) => set({ bulkAction }),

  toggleSelection: (id: string, forceSelect?: boolean) =>
    set((state) => {
      const newSet = new Set(state.selectedIds);
      if (forceSelect !== undefined) {
        if (forceSelect) newSet.add(id);
        else newSet.delete(id);
      } else {
        if (newSet.has(id)) newSet.delete(id);
        else newSet.add(id);
      }
      return { selectedIds: newSet };
    }),

  clearSelection: () => set({ selectedIds: new Set() }),

  setLoading: (loading, loadingMore = false) =>
    set((state) =>
      state.loading === loading && state.loadingMore === loadingMore
        ? state
        : { loading, loadingMore },
    ),

  setPendingAction: (id, isPending) =>
    set((state) => {
      const newSet = new Set(state.pendingActionIds);
      if (isPending) newSet.add(id);
      else newSet.delete(id);
      return { pendingActionIds: newSet };
    }),

  setGlobalStats: (globalStats) =>
    set((state) => (state.globalStats === globalStats ? state : { globalStats })),

  setActiveRoute: (activeRoute) =>
    set((state) => (state.activeRoute === activeRoute ? state : { activeRoute })),

  openModal: (media = null) => set({ modalOpen: true, modalMedia: media }),

  closeModal: () => set({ modalOpen: false, modalMedia: null }),

  refreshMedia: () => {
    clearMediaListCache();
    clearRouteDataCache();
    set((state) => ({ mediaRev: state.mediaRev + 1 }));
  },

  openSettings: () => set({ settingsOpen: true }),

  closeSettings: () => set({ settingsOpen: false }),
  openDetails: (detailsMedia) => set({ detailsMedia }),
  closeDetails: () => set({ detailsMedia: null }),
}));
