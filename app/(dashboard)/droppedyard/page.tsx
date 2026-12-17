"use client";

import { useMediaStore } from "@/store/mediaStore";
import { MediaCard } from "@/components/MediaCard";
import { ArchiveX } from "lucide-react";
import { useEffect, useCallback, useState } from "react";
import { loadCoverCache } from "@/store/coverCache";
import { MediaItem } from "@/types/media";
import { useFeedback } from "@/components/FeedbackProvider";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import { MediaViewMode, MediaViewToggle } from "@/components/MediaViewToggle";
import { PageLoader } from "@/components/PageLoader";

const DROPPEDYARD_VIEW_KEY = "chronicle:droppedyard-view:v1";

export default function DroppedyardPage() {
  const media = useMediaStore((state) => state.media);
  const mediaRev = useMediaStore((state) => state.mediaRev);
  const setMedia = useMediaStore((state) => state.setMedia);
  const setLoading = useMediaStore((state) => state.setLoading);
  const setActiveRoute = useMediaStore((state) => state.setActiveRoute);
  const openModal = useMediaStore((state) => state.openModal);
  const patchMediaItem = useMediaStore((state) => state.patchMediaItem);
  const removeMediaItems = useMediaStore((state) => state.removeMediaItems);
  const restoreMediaSnapshot = useMediaStore((state) => state.restoreMediaSnapshot);
  const [activeTab, setActiveTab] = useState<"graveyard" | "revisit">("graveyard");
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [loadingData, setLoadingData] = useState(true);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [viewMode, setViewMode] = useState<MediaViewMode>("grid");
  const { toast, confirm } = useFeedback();

  const fetchMedia = useCallback(async () => {
    setLoading(true, false);
    setLoadingData(true);
    setLoadError("");
    try {
      const data = await apiRequest<{ items: MediaItem[]; total: number }>(
        "/api/media?limit=1000&status=Dropped",
        { cache: "no-store" },
      );
      setMedia(data.items, data.total, false, true);
    } catch (err) {
      setLoadError(getErrorMessage(err, "Droppedyard could not load"));
    } finally {
      setLoading(false);
      setLoadingData(false);
      setReady(true);
    }
  }, [setMedia, setLoading]);

  useEffect(() => {
    setActiveRoute("droppedyard");
    setMedia([], 0, false, true);
    loadCoverCache();
    fetchMedia();
    return () => {
      setMedia([], 0, false, true);
    };
  }, [fetchMedia, setActiveRoute, setMedia, mediaRev]);

  useEffect(() => {
    const saved = window.localStorage.getItem(DROPPEDYARD_VIEW_KEY);
    if (saved === "grid" || saved === "list") setViewMode(saved);
  }, []);

  const updateViewMode = (mode: MediaViewMode) => {
    setViewMode(mode);
    window.localStorage.setItem(DROPPEDYARD_VIEW_KEY, mode);
  };

  const handleDelete = async (id: string) => {
    const approved = await confirm({
      title: "Delete dropped entry?",
      message: "This permanently removes the entry and its recent activity.",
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
    setPendingIds((prev) => new Set(prev).add(id));
    removeMediaItems([id]);
    try {
      await apiRequest(`/api/media?id=${id}`, { method: "DELETE" });
      toast("Entry deleted", "success");
    } catch (err) {
      restoreMediaSnapshot(snapshot);
      toast(getErrorMessage(err, "Delete failed"), "error");
    } finally {
      setPendingIds((prev) => {
        const n = new Set(prev);
        n.delete(id);
        return n;
      });
    }
  };

  const handleToggleRetry = async (m: MediaItem) => {
    if (pendingIds.has(m._id)) return;
    const storeState = useMediaStore.getState();
    const snapshot = {
      media: storeState.media,
      total: storeState.total,
      detailsMedia: storeState.detailsMedia,
    };
    const nextRetry = !m.retry_flag;
    setPendingIds((prev) => new Set(prev).add(m._id));
    patchMediaItem(m._id, { retry_flag: nextRetry });
    try {
      const updated = await apiRequest<MediaItem>(`/api/media?id=${m._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retry_flag: nextRetry }),
      });
      patchMediaItem(m._id, updated);
      toast(m.retry_flag ? "Moved to graveyard" : "Marked to revisit", "success");
    } catch (err) {
      restoreMediaSnapshot(snapshot);
      toast(getErrorMessage(err, "Could not update revisit status"), "error");
    } finally {
      setPendingIds((prev) => {
        const n = new Set(prev);
        n.delete(m._id);
        return n;
      });
    }
  };

  const revisitItems = media.filter((m) => m.retry_flag);
  const graveyardItems = media.filter((m) => !m.retry_flag);

  const displayItems = activeTab === "revisit" ? revisitItems : graveyardItems;

  if ((!ready || loadingData) && media.length === 0 && !loadError) {
    return (
      <PageLoader label="Opening Droppedyard" detail="Loading paused and dropped stories" compact />
    );
  }

  return (
    <>
      <div className="page-intro">
        <div>
          <span className="section-eyebrow">The droppedyard</span>
          <h2>Some stories can wait.</h2>
        </div>
        <p>
          Put it down. Keep your place.
          <br />
          Come back when you’re ready.
        </p>
      </div>
      <div className="controls" style={{ marginBottom: "24px" }}>
        <div className="droppedyard-toolbar">
          <div style={{ display: "flex", gap: "12px" }}>
            <button
              className={`filter-pill ${activeTab === "graveyard" ? "active" : ""}`}
              onClick={() => setActiveTab("graveyard")}
            >
              Graveyard ({graveyardItems.length})
            </button>
            <button
              className={`filter-pill ${activeTab === "revisit" ? "active" : ""}`}
              onClick={() => setActiveTab("revisit")}
            >
              Maybe Revisit ({revisitItems.length})
            </button>
          </div>
          <MediaViewToggle value={viewMode} onChange={updateViewMode} label="Droppedyard view" />
        </div>
      </div>

      {loadError && media.length === 0 ? (
        <div className="state-panel state-error">
          <h2>Droppedyard unavailable.</h2>
          <p>{loadError}</p>
          <button className="btn-primary" onClick={fetchMedia}>
            Try again
          </button>
        </div>
      ) : loadingData && media.length === 0 ? (
        <PageLoader
          label="Opening Droppedyard"
          detail="Loading paused and dropped stories"
          compact
        />
      ) : (
        <div
          className={
            viewMode === "grid" ? "grid media-grid" : "library-media-list droppedyard-media-list"
          }
        >
          {displayItems.length === 0 ? (
            <div className="empty-state" style={{ gridColumn: "1 / -1" }}>
              <div className="empty-state-icon">
                <ArchiveX size={42} />
              </div>
              <h3>Nothing here yet</h3>
              <p>
                {activeTab === "revisit"
                  ? "You haven't marked any dropped entries for a second chance."
                  : "No permanently dropped entries."}
              </p>
            </div>
          ) : (
            displayItems.map((m, index) => (
              <div key={m._id} className="droppedyard-media-item">
                <MediaCard
                  m={m}
                  mode={viewMode}
                  priority={index < 8}
                  onEdit={openModal}
                  onDelete={handleDelete}
                />
                <button
                  onClick={() => handleToggleRetry(m)}
                  className="btn-ghost"
                  style={{ width: "100%", fontSize: "0.8rem", padding: "6px" }}
                  disabled={pendingIds.has(m._id)}
                >
                  {pendingIds.has(m._id) ? (
                    <span className="spinner" />
                  ) : m.retry_flag ? (
                    "Move to Graveyard"
                  ) : (
                    "Mark as Maybe Revisit"
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
}
