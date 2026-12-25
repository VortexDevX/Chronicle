"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Edit2, FolderHeart, Layers3, Plus, Search, Trash2 } from "lucide-react";
import { MediaCard } from "@/components/MediaCard";
import { MediaViewMode, MediaViewToggle } from "@/components/MediaViewToggle";
import { PageLoader } from "@/components/PageLoader";
import type { MediaItem, Shelf } from "@/types/media";

const MEDIA_TYPES = ["All", "Anime", "Manhwa", "Manga", "Donghua", "Light Novel"] as const;

interface ShelfDetailViewProps {
  shelf: Shelf;
  shelfMedia: MediaItem[];
  shelfLoading: boolean;
  viewMode: MediaViewMode;
  isDeleting: boolean;
  onBack: () => void;
  onEditShelf: (e: React.MouseEvent, shelf: Shelf) => void;
  onDeleteShelf: (e: React.MouseEvent, id: string) => void;
  onUpdateViewMode: (mode: MediaViewMode) => void;
  onOpenAddTitles: () => void;
  onEditMedia: (media: MediaItem) => void;
  children?: React.ReactNode;
}

/** Active shelf banner, filter/view toolbar, and curated media list/grid. */
export function ShelfDetailView({
  shelf,
  shelfMedia,
  shelfLoading,
  viewMode,
  isDeleting,
  onBack,
  onEditShelf,
  onDeleteShelf,
  onUpdateViewMode,
  onOpenAddTitles,
  onEditMedia,
  children,
}: ShelfDetailViewProps) {
  const [shelfSearch, setShelfSearch] = useState("");
  const [shelfTypeFilter, setShelfTypeFilter] = useState("All");

  const visibleShelfMedia = useMemo(() => {
    return shelfMedia.filter((item) => {
      const matchesSearch =
        !shelfSearch.trim() || item.title.toLowerCase().includes(shelfSearch.toLowerCase());
      const matchesType = shelfTypeFilter === "All" || item.media_type === shelfTypeFilter;
      return matchesSearch && matchesType;
    });
  }, [shelfMedia, shelfSearch, shelfTypeFilter]);

  return (
    <div className="shelves-view">
      <div className="active-shelf-banner">
        <div className="active-shelf-topbar">
          <button className="shelf-back-btn" onClick={onBack}>
            <ArrowLeft size={16} />
            <span>All Shelves</span>
          </button>

          <div className="active-shelf-actions">
            <button
              className="btn-secondary"
              onClick={(e) => onEditShelf(e, shelf)}
              title="Edit shelf name and description"
            >
              <Edit2 size={15} />
              <span>Edit Details</span>
            </button>
            <button
              className="btn-danger"
              onClick={(e) => onDeleteShelf(e, shelf._id)}
              disabled={isDeleting}
              title="Delete this shelf"
            >
              {isDeleting ? <span className="spinner" /> : <Trash2 size={15} />}
              <span>Delete Shelf</span>
            </button>
          </div>
        </div>

        <div className="active-shelf-header-content">
          <div className="active-shelf-icon-badge">
            <Layers3 size={28} />
          </div>
          <div className="active-shelf-title-group">
            <div className="active-shelf-meta-row">
              <span className="active-shelf-pill">Curated Shelf</span>
              <span className="active-shelf-count-tag" aria-live="polite">
                {shelfLoading
                  ? "Loading count…"
                  : `${shelfMedia.length} ${shelfMedia.length === 1 ? "title" : "titles"}`}
              </span>
            </div>
            <h1 className="active-shelf-title">{shelf.name}</h1>
            {shelf.description && <p className="active-shelf-description">{shelf.description}</p>}
          </div>
        </div>
      </div>

      {/* Shelf Toolbar: Filter, Search, View Mode, Add Titles */}
      <div className="shelf-toolbar">
        <div className="shelf-toolbar-left">
          <div className="shelf-search-input-wrap">
            <Search size={15} className="shelf-search-icon" />
            <input
              type="text"
              placeholder="Filter titles in shelf…"
              aria-label="Filter titles in this shelf"
              value={shelfSearch}
              onChange={(e) => setShelfSearch(e.target.value)}
              className="shelf-search-input"
            />
          </div>

          <div className="shelf-type-tabs">
            {MEDIA_TYPES.map((type) => (
              <button
                key={type}
                className={`shelf-type-tab ${shelfTypeFilter === type ? "is-active" : ""}`}
                onClick={() => setShelfTypeFilter(type)}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="shelf-toolbar-right">
          <MediaViewToggle value={viewMode} onChange={onUpdateViewMode} label="Shelf media view" />
          <button
            className="shelf-add-titles-cta"
            onClick={onOpenAddTitles}
            title="Add or remove library titles in this shelf"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span>Manage Titles</span>
          </button>
        </div>
      </div>

      {/* Media Grid / List Content */}
      {shelfLoading ? (
        <PageLoader label="Loading shelf" detail="Fetching media items" compact />
      ) : visibleShelfMedia.length === 0 ? (
        <div className="shelves-empty-state">
          <FolderHeart size={54} strokeWidth={1.2} color="var(--accent)" />
          <h2>
            {shelfSearch || shelfTypeFilter !== "All"
              ? "No matching titles"
              : "This shelf is empty"}
          </h2>
          <p>
            {shelfSearch || shelfTypeFilter !== "All"
              ? "Try adjusting your search or type filter."
              : "Add titles from your library to organize and showcase them here."}
          </p>
          {!shelfSearch && shelfTypeFilter === "All" && (
            <button className="btn-primary" onClick={onOpenAddTitles} style={{ marginTop: 14 }}>
              <Plus size={16} /> Add Titles Now
            </button>
          )}
        </div>
      ) : (
        <div className={viewMode === "grid" ? "grid media-grid" : "library-media-list"}>
          {visibleShelfMedia.map((m, index) => (
            <MediaCard
              key={m._id}
              m={m}
              mode={viewMode}
              priority={index < 8}
              onEdit={onEditMedia}
            />
          ))}
        </div>
      )}

      {children}
    </div>
  );
}
