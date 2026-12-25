"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useFeedback } from "@/components/FeedbackProvider";
import { MediaCard } from "@/components/MediaCard";
import { EditorialArt } from "@/components/illustrations/EditorialArt";
import {
  LibraryBulkBar,
  LibraryToolbar,
  MissingMangaDexNotice,
  type MissingMangaDexEntry,
} from "@/components/library/LibraryControls";
import { useMediaList } from "@/hooks/useMediaList";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import { buildMediaListCacheKey, getCachedMediaList } from "@/lib/client/mediaListCache";
import { withMinimumFeedbackDelay } from "@/lib/client/progressDelay";
import { loadCoverCache } from "@/store/coverCache";
import { useMediaStore } from "@/store/mediaStore";
import type { MediaItem } from "@/types/media";

const LIBRARY_VIEW_KEY = "chronicle:library-view:v1";

function shortUnit(mediaType: string) {
  return mediaType === "Anime" || mediaType === "Donghua" ? "Ep" : "Ch";
}

export default function LibraryPage() {
  const media = useMediaStore((state) => state.media);
  const total = useMediaStore((state) => state.total);
  const loading = useMediaStore((state) => state.loading);
  const loadingMore = useMediaStore((state) => state.loadingMore);
  const hasMore = useMediaStore((state) => state.hasMore);
  const page = useMediaStore((state) => state.page);
  const mediaRev = useMediaStore((state) => state.mediaRev);
  const setMedia = useMediaStore((state) => state.setMedia);
  const setActiveRoute = useMediaStore((state) => state.setActiveRoute);
  const openModal = useMediaStore((state) => state.openModal);
  const updateFilters = useMediaStore((state) => state.updateFilters);
  const patchMediaItem = useMediaStore((state) => state.patchMediaItem);
  const removeMediaItems = useMediaStore((state) => state.removeMediaItems);
  const restoreMediaSnapshot = useMediaStore((state) => state.restoreMediaSnapshot);
  const { toast, confirm } = useFeedback();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [sortBy, setSortBy] = useState("last_updated");
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [missingMangaDex, setMissingMangaDex] = useState<{
    items: MissingMangaDexEntry[];
    total: number;
  }>({ items: [], total: 0 });
  const query = useMemo(() => {
    const params = new URLSearchParams({ sort_by: sortBy });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (filterType) params.set("media_type", filterType);
    if (filterStatus) params.set("status", filterStatus);
    return params.toString();
  }, [debouncedSearch, filterStatus, filterType, sortBy]);
  const { fetchMedia, loadError } = useMediaList(query, "Library could not load");

  const uniqueMedia = useMemo(() => {
    const seen = new Set<string>();
    return media.filter((m) => {
      if (!m || !m._id || seen.has(m._id)) return false;
      seen.add(m._id);
      return true;
    });
  }, [media]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    updateFilters({ search: debouncedSearch, filterType, filterStatus, sortBy });
  }, [debouncedSearch, filterStatus, filterType, sortBy, updateFilters]);

  useEffect(() => {
    const saved = window.localStorage.getItem(LIBRARY_VIEW_KEY);
    if (saved === "grid" || saved === "list") setViewMode(saved);
  }, []);

  const updateViewMode = (mode: "grid" | "list") => {
    setViewMode(mode);
    window.localStorage.setItem(LIBRARY_VIEW_KEY, mode);
  };

  useEffect(() => {
    const initialKey = buildMediaListCacheKey("sort_by=last_updated", 1, 24);
    setActiveRoute("library");
    if (!getCachedMediaList(initialKey)) {
      setMedia([], 0, false, true);
    }
    loadCoverCache();
  }, [setActiveRoute, setMedia]);

  useEffect(() => {
    fetchMedia(1, true);
  }, [fetchMedia, mediaRev]);

  useEffect(() => {
    let active = true;
    apiRequest<{ items: MissingMangaDexEntry[]; total: number }>("/api/media/missing-mangadex", {
      cache: "no-store",
    })
      .then((result) => {
        if (active) setMissingMangaDex(result);
      })
      .catch(() => {
        if (active) setMissingMangaDex({ items: [], total: 0 });
      });
    return () => {
      active = false;
    };
  }, [mediaRev]);

  const handleIncrement = async (id: string) => {
    const item = media.find((m) => m._id === id);
    if (!item || pendingIds.has(id))
      throw new Error("This entry cannot be updated yet. Try again.");
    const nextProgress =
      item.progress_total > 0
        ? Math.min(item.progress_total, Math.round((item.progress_current + 1) * 1000) / 1000)
        : Math.round((item.progress_current + 1) * 1000) / 1000;
    if (nextProgress === item.progress_current) {
      toast(`${item.title} is already complete`, "info");
      return;
    }

    setPendingIds((prev) => new Set(prev).add(id));
    try {
      const updated = await withMinimumFeedbackDelay(() =>
        apiRequest<MediaItem>(`/api/media?id=${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progress_current: nextProgress }),
        }),
      );
      patchMediaItem(id, updated);
      toast(`${item.title} +1 ${shortUnit(item.media_type)}`, "success");
    } catch (err) {
      toast(getErrorMessage(err, "Progress update failed"), "error");
      throw err;
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleDelete = async (id: string) => {
    const item = media.find((candidate) => candidate._id === id);
    const approved = await confirm({
      title: "Delete entry?",
      message: item
        ? `${item.title} and its seven-day activity will be removed.`
        : "This entry and its seven-day activity will be removed.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!approved) return;

    const storeState = useMediaStore.getState();
    const snapshot = {
      media: storeState.media,
      total: storeState.total,
      detailsMedia: storeState.detailsMedia,
    };
    const prevSelectedIds = new Set(selectedIds);

    setPendingIds((prev) => new Set(prev).add(id));
    removeMediaItems([id]);
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    try {
      await apiRequest(`/api/media?id=${id}`, { method: "DELETE" });
      toast("Entry deleted", "success");
    } catch (err) {
      restoreMediaSnapshot(snapshot);
      setSelectedIds(prevSelectedIds);
      toast(getErrorMessage(err, "Delete failed"), "error");
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  useEffect(() => {
    setSelectedIds(new Set());
  }, [query]);

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllToggle = () => {
    if (selectedIds.size === uniqueMedia.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(uniqueMedia.map((m) => m._id)));
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    const count = ids.length;
    if (count === 0 || isDeletingBulk) return;

    const approved = await confirm({
      title: `Delete ${count} ${count === 1 ? "entry" : "entries"}?`,
      message: `${count} ${count === 1 ? "entry" : "entries"} and their seven-day activity will be permanently removed.`,
      confirmLabel: `Delete ${count}`,
      danger: true,
    });
    if (!approved) return;

    const storeState = useMediaStore.getState();
    const snapshot = {
      media: storeState.media,
      total: storeState.total,
      detailsMedia: storeState.detailsMedia,
    };
    const prevSelectedIds = new Set(selectedIds);

    setIsDeletingBulk(true);
    removeMediaItems(ids);
    setIsSelectMode(false);
    setSelectedIds(new Set());
    try {
      const res = await apiRequest<{ deleted: number }>("/api/media?bulk_delete=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      toast(
        `Deleted ${res.deleted ?? count} ${res.deleted === 1 ? "entry" : "entries"}`,
        "success",
      );
    } catch (err) {
      restoreMediaSnapshot(snapshot);
      setSelectedIds(prevSelectedIds);
      setIsSelectMode(true);
      toast(getErrorMessage(err, "Bulk delete failed"), "error");
    } finally {
      setIsDeletingBulk(false);
    }
  };

  const handleLoadMore = () => {
    if (hasMore && !loading && !isRefining) fetchMedia(page + 1, false);
  };

  const searchPending = search !== debouncedSearch;
  const isRefining = (loading && media.length > 0 && !loadingMore) || searchPending;
  const hasFilters = Boolean(search || filterType || filterStatus);
  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setFilterType("");
    setFilterStatus("");
  };

  return (
    <>
      <div className="page-intro library-intro">
        <div>
          <span className="section-eyebrow">Your personal collection</span>
          <h2>
            Library<span className="title-stop">.</span>
          </h2>
        </div>
        <p>Watch. Read. Keep your place.</p>
      </div>
      <MissingMangaDexNotice
        missingMangaDex={missingMangaDex}
        onSelectTitle={(title) => {
          setFilterType("Manhwa");
          setFilterStatus("");
          setSearch(title);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
      <LibraryToolbar
        search={search}
        searchPending={searchPending}
        filterType={filterType}
        filterStatus={filterStatus}
        sortBy={sortBy}
        loading={loading}
        isRefining={isRefining}
        mediaCount={media.length}
        total={total}
        hasFilters={hasFilters}
        viewMode={viewMode}
        isSelectMode={isSelectMode}
        onSearchChange={setSearch}
        onFilterTypeChange={setFilterType}
        onFilterStatusChange={setFilterStatus}
        onSortByChange={setSortBy}
        onViewModeChange={updateViewMode}
        onToggleSelectMode={() => {
          setIsSelectMode((prev) => !prev);
          setSelectedIds(new Set());
        }}
      />

      {isSelectMode && uniqueMedia.length > 0 && (
        <LibraryBulkBar
          selectedCount={selectedIds.size}
          shownCount={uniqueMedia.length}
          isDeletingBulk={isDeletingBulk}
          onToggleSelectAll={handleSelectAllToggle}
          onBulkDelete={handleBulkDelete}
          onCancelSelect={() => {
            setIsSelectMode(false);
            setSelectedIds(new Set());
          }}
        />
      )}

      {isRefining && (
        <div className="results-loading-strip" role="status">
          <span className="spinner" /> Updating results — showing previous entries until ready.
        </div>
      )}
      {loadError && media.length > 0 && (
        <div className="partial-notice" role="alert">
          <span>{loadError}. Showing previous results.</span>
          <button onClick={() => fetchMedia(1, true)}>Retry</button>
        </div>
      )}

      {loadError && media.length === 0 ? (
        <div className="state-panel state-error">
          <RefreshCw size={22} />
          <h2>Library unavailable.</h2>
          <p>{loadError}</p>
          <button className="btn-primary" onClick={() => fetchMedia(1, true)}>
            Try again
          </button>
        </div>
      ) : loading && media.length === 0 ? (
        <div className="grid media-grid">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skel-poster skeleton" />
              <div className="skel-body">
                <div className="skel-title-row">
                  <div className="skel-line skel-title skeleton" />
                  <div className="skel-rating skeleton" />
                </div>
                <div className="skel-line skel-meta skeleton" />
                <div className="skel-progress-row">
                  <div className="skel-line skel-progress-num skeleton" />
                  <div className="skel-line skel-progress-unit skeleton" />
                </div>
                <div className="skel-line skel-progress-bar skeleton" />
              </div>
            </div>
          ))}
        </div>
      ) : media.length === 0 ? (
        <div className="empty-state">
          <EditorialArt motif="shelf" />
          <h3>{hasFilters ? "No matching stories" : "Your first chapter starts here."}</h3>
          <p>
            {hasFilters
              ? "Try another title or clear your filters."
              : "Add an anime, manhwa, donghua, or novel to start your collection."}
          </p>
          <button
            className="btn-primary"
            onClick={hasFilters ? resetFilters : () => openModal(null)}
          >
            {hasFilters ? "Clear search & filters" : "Add your first story"}
          </button>
        </div>
      ) : (
        <div
          className={viewMode === "grid" ? "grid media-grid" : "library-media-list"}
          data-refining={isRefining ? "true" : undefined}
          aria-busy={isRefining || undefined}
        >
          {uniqueMedia.map((m, index) => (
            <MediaCard
              key={m._id}
              m={m}
              mode={viewMode}
              priority={index < 8}
              position={index + 1}
              onEdit={openModal}
              onIncrement={handleIncrement}
              onDelete={handleDelete}
              selectable={isSelectMode}
              selected={selectedIds.has(m._id)}
              onToggleSelect={handleToggleSelect}
            />
          ))}
        </div>
      )}
      {hasMore && (
        <div className="load-more-wrap">
          <button className="btn-ghost" onClick={handleLoadMore} disabled={loading || isRefining}>
            {loading ? (
              <>
                <span className="spinner" /> Loading...
              </>
            ) : (
              "Load more"
            )}
          </button>
        </div>
      )}
    </>
  );
}
