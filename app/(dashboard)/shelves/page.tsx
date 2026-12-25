"use client";

import { useCallback, useEffect, useState } from "react";
import { MediaViewMode } from "@/components/MediaViewToggle";
import { PageLoader } from "@/components/PageLoader";
import { useFeedback } from "@/components/FeedbackProvider";
import { ShelfDetailView } from "@/components/shelves/ShelfDetailView";
import { ShelfFormModal } from "@/components/shelves/ShelfFormModal";
import { ShelfTitlesModal } from "@/components/shelves/ShelfTitlesModal";
import { ShelvesOverview } from "@/components/shelves/ShelvesOverview";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import {
  getCachedRouteData,
  getRouteDataCacheGeneration,
  setCachedRouteData,
} from "@/lib/client/routeDataCache";
import { loadCoverCache } from "@/store/coverCache";
import { useMediaStore } from "@/store/mediaStore";
import type { MediaItem, Shelf } from "@/types/media";

const SHELF_VIEW_KEY = "chronicle:shelf-view:v1";

export default function ShelvesPage() {
  const mediaRev = useMediaStore((state) => state.mediaRev);
  const setActiveRoute = useMediaStore((state) => state.setActiveRoute);
  const openModal = useMediaStore((state) => state.openModal);

  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeShelf, setActiveShelf] = useState<Shelf | null>(null);
  const [shelfMedia, setShelfMedia] = useState<MediaItem[]>([]);
  const [shelfLoading, setShelfLoading] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingShelf, setEditingShelf] = useState<Shelf | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);

  const [showAddTitlesModal, setShowAddTitlesModal] = useState(false);
  const [allLibraryMedia, setAllLibraryMedia] = useState<MediaItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [selectedShelfMediaIds, setSelectedShelfMediaIds] = useState<Set<string>>(new Set());
  const [savingTitles, setSavingTitles] = useState(false);

  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [viewMode, setViewMode] = useState<MediaViewMode>("grid");
  const { toast, confirm } = useFeedback();

  const fetchShelves = useCallback(async () => {
    const cached = getCachedRouteData<Shelf[]>("shelves:list");
    const generation = getRouteDataCacheGeneration();
    if (cached) {
      setShelves(cached);
      setLoading(false);
    }
    setLoadError("");
    try {
      const data = await apiRequest<{ items?: Shelf[] }>("/api/shelves", {
        cache: "no-store",
      });
      const items = data.items || [];
      setCachedRouteData("shelves:list", items, generation);
      setShelves(items);
    } catch (err) {
      setLoadError(getErrorMessage(err, "Shelves could not load"));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchShelfMedia = useCallback(
    async (shelfId: string) => {
      const cacheKey = `shelves:detail:${shelfId}`;
      const cached = getCachedRouteData<MediaItem[]>(cacheKey);
      const generation = getRouteDataCacheGeneration();
      if (cached) {
        setShelfMedia(cached);
        setSelectedShelfMediaIds(new Set(cached.map((m) => m._id)));
        setShelfLoading(false);
      } else {
        setShelfLoading(true);
      }
      try {
        const data = await apiRequest<{ items?: MediaItem[] }>(`/api/shelves?id=${shelfId}`, {
          cache: "no-store",
        });
        const items = Array.isArray(data.items) ? data.items : [];
        setCachedRouteData(cacheKey, items, generation);
        setShelfMedia(items);
        setSelectedShelfMediaIds(new Set(items.map((m) => m._id)));
      } catch (err) {
        if (!cached) setShelfMedia([]);
        toast(getErrorMessage(err, "Shelf could not load"), "error");
      } finally {
        setShelfLoading(false);
      }
    },
    [toast],
  );

  const fetchLibraryForShelf = useCallback(async () => {
    setLibraryLoading(true);
    try {
      const data = await apiRequest<{ items?: MediaItem[] }>("/api/media?limit=300", {
        cache: "no-store",
      });
      setAllLibraryMedia(Array.isArray(data.items) ? data.items : []);
    } catch {
      toast("Could not load library entries", "error");
    } finally {
      setLibraryLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    setActiveRoute("shelves");
    loadCoverCache();
    fetchShelves();
  }, [fetchShelves, setActiveRoute, mediaRev]);

  useEffect(() => {
    if (activeShelf) {
      fetchShelfMedia(activeShelf._id);
    }
  }, [activeShelf, fetchShelfMedia]);

  useEffect(() => {
    const saved = window.localStorage.getItem(SHELF_VIEW_KEY);
    if (saved === "grid" || saved === "list") setViewMode(saved);
  }, []);

  const updateViewMode = (mode: MediaViewMode) => {
    setViewMode(mode);
    window.localStorage.setItem(SHELF_VIEW_KEY, mode);
  };

  const handleSelectShelf = (shelf: Shelf) => {
    const cached = getCachedRouteData<MediaItem[]>(`shelves:detail:${shelf._id}`);
    if (cached) {
      setShelfMedia(cached);
      setSelectedShelfMediaIds(new Set(cached.map((m) => m._id)));
      setShelfLoading(false);
    } else {
      setShelfMedia([]);
      setSelectedShelfMediaIds(new Set());
      setShelfLoading(true);
    }
    setActiveShelf(shelf);
  };

  const handleBackToOverview = () => {
    setActiveShelf(null);
    setShelfMedia([]);
    setSelectedShelfMediaIds(new Set());
    setShelfLoading(false);
  };

  const handleOpenCreate = () => {
    setEditingShelf(null);
    setShowCreateModal(true);
  };

  const handleOpenEdit = (e: React.MouseEvent, shelf: Shelf) => {
    e.stopPropagation();
    setEditingShelf(shelf);
    setShowCreateModal(true);
  };

  const handleSaveShelf = async (name: string, description: string) => {
    setFormSubmitting(true);
    try {
      if (editingShelf) {
        await apiRequest(`/api/shelves?id=${editingShelf._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, description }),
        });
        toast("Shelf updated", "success");
        if (activeShelf?._id === editingShelf._id) {
          setActiveShelf((prev) => (prev ? { ...prev, name, description } : null));
        }
      } else {
        await apiRequest("/api/shelves", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, description }),
        });
        toast("Shelf created", "success");
      }
      setShowCreateModal(false);
      fetchShelves();
    } catch (err) {
      toast(getErrorMessage(err, "Could not save shelf"), "error");
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteShelf = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const approved = await confirm({
      title: "Delete this shelf?",
      message: "Media entries will stay intact in your Library.",
      confirmLabel: "Delete Shelf",
      danger: true,
    });
    if (!approved) return;

    setDeleteLoading(id);
    try {
      await apiRequest(`/api/shelves?id=${id}`, { method: "DELETE" });
      if (activeShelf?._id === id) {
        setActiveShelf(null);
        setShelfMedia([]);
      }
      toast("Shelf deleted", "success");
      fetchShelves();
    } catch (err) {
      toast(getErrorMessage(err, "Could not delete shelf"), "error");
    } finally {
      setDeleteLoading(null);
    }
  };

  const handleOpenAddTitles = () => {
    fetchLibraryForShelf();
    setShowAddTitlesModal(true);
  };

  const toggleTitleSelection = (id: string) => {
    setSelectedShelfMediaIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveTitlesToShelf = async () => {
    if (!activeShelf) return;
    setSavingTitles(true);
    const media_ids = Array.from(selectedShelfMediaIds);
    try {
      await apiRequest(`/api/shelves?id=${activeShelf._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ media_ids }),
      });
      toast("Shelf items updated", "success");
      setShowAddTitlesModal(false);
      fetchShelfMedia(activeShelf._id);
      fetchShelves();
    } catch (err) {
      toast(getErrorMessage(err, "Could not update shelf items"), "error");
    } finally {
      setSavingTitles(false);
    }
  };

  if (loading) {
    return <PageLoader label="Opening collections" detail="Loading curated shelves" compact />;
  }

  if (loadError && shelves.length === 0) {
    return (
      <div className="state-panel state-error">
        <h2>Shelves unavailable.</h2>
        <p>{loadError}</p>
        <button className="btn-primary" onClick={fetchShelves}>
          Try again
        </button>
      </div>
    );
  }

  if (activeShelf) {
    return (
      <ShelfDetailView
        shelf={activeShelf}
        shelfMedia={shelfMedia}
        shelfLoading={shelfLoading}
        viewMode={viewMode}
        isDeleting={deleteLoading === activeShelf._id}
        onBack={handleBackToOverview}
        onEditShelf={handleOpenEdit}
        onDeleteShelf={handleDeleteShelf}
        onUpdateViewMode={updateViewMode}
        onOpenAddTitles={handleOpenAddTitles}
        onEditMedia={openModal}
      >
        {showAddTitlesModal && (
          <ShelfTitlesModal
            shelfName={activeShelf.name}
            allLibraryMedia={allLibraryMedia}
            libraryLoading={libraryLoading}
            selectedMediaIds={selectedShelfMediaIds}
            saving={savingTitles}
            onToggleSelection={toggleTitleSelection}
            onSave={handleSaveTitlesToShelf}
            onClose={() => setShowAddTitlesModal(false)}
          />
        )}
      </ShelfDetailView>
    );
  }

  return (
    <>
      <ShelvesOverview
        shelves={shelves}
        deleteLoadingId={deleteLoading}
        onSelectShelf={handleSelectShelf}
        onOpenCreate={handleOpenCreate}
        onOpenEdit={handleOpenEdit}
        onDeleteShelf={handleDeleteShelf}
      />
      {showCreateModal && (
        <ShelfFormModal
          editingShelf={editingShelf}
          submitting={formSubmitting}
          onSubmit={handleSaveShelf}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </>
  );
}
