"use client";

import { useMemo, useState } from "react";
import { FolderHeart, FolderPlus, Plus, Search, Sparkles } from "lucide-react";
import { EditorialArt } from "@/components/illustrations/EditorialArt";
import { ShelfCard } from "@/components/shelves/ShelfCard";
import type { Shelf } from "@/types/media";

interface ShelvesOverviewProps {
  shelves: Shelf[];
  deleteLoadingId: string | null;
  onSelectShelf: (shelf: Shelf) => void;
  onOpenCreate: () => void;
  onOpenEdit: (e: React.MouseEvent, shelf: Shelf) => void;
  onDeleteShelf: (e: React.MouseEvent, id: string) => void;
}

/** Curated collections hero, overview search/sort toolbar, empty states, and shelf gallery grid. */
export function ShelvesOverview({
  shelves,
  deleteLoadingId,
  onSelectShelf,
  onOpenCreate,
  onOpenEdit,
  onDeleteShelf,
}: ShelvesOverviewProps) {
  const [overviewSearch, setOverviewSearch] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "count" | "alpha">("recent");

  const filteredShelves = useMemo(() => {
    let list = [...shelves];
    if (overviewSearch.trim()) {
      const q = overviewSearch.toLowerCase();
      list = list.filter(
        (s) => s.name.toLowerCase().includes(q) || s.description?.toLowerCase().includes(q),
      );
    }
    if (sortBy === "count") {
      list.sort((a, b) => (b.item_count || 0) - (a.item_count || 0));
    } else if (sortBy === "alpha") {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [shelves, overviewSearch, sortBy]);

  const totalCuratedCount = useMemo(() => {
    return shelves.reduce((acc, s) => acc + (s.item_count || 0), 0);
  }, [shelves]);

  return (
    <div className="shelves-view">
      {/* Shelves Dashboard Hero */}
      <section className="shelves-hero">
        <div className="shelves-hero-left">
          <div className="shelves-eyebrow">
            <Sparkles size={15} /> Curated Collections
          </div>
          <h1 className="shelves-hero-title">Stories, collected.</h1>
          <p className="shelves-hero-subtitle">
            Organize stories into custom collections, mood-based playlists, and thematic watchlists.
          </p>
          <div className="shelves-stats-row">
            <div className="shelves-stat-chip">
              <strong>{shelves.length}</strong>
              <span>{shelves.length === 1 ? "Shelf" : "Shelves"}</span>
            </div>
            <div className="shelves-stat-chip">
              <strong>{totalCuratedCount}</strong>
              <span>Curated Titles</span>
            </div>
          </div>
        </div>

        <div className="shelves-hero-right">
          <EditorialArt motif="bundle" variant="postcard" />
          <button
            className="shelves-create-cta"
            onClick={onOpenCreate}
            title="Create a new shelf collection"
          >
            <Plus size={18} strokeWidth={2.5} />
            <span>Create New Shelf</span>
          </button>
        </div>
      </section>

      {/* Overview Controls: Search & Sort */}
      <div className="shelves-overview-controls">
        <div className="shelves-search-wrap">
          <Search size={16} />
          <input
            type="text"
            placeholder="Search shelves…"
            aria-label="Search shelves"
            value={overviewSearch}
            onChange={(e) => setOverviewSearch(e.target.value)}
          />
        </div>

        <div className="shelves-sort-group">
          <span className="shelves-sort-label">Sort:</span>
          <button
            className={`shelves-sort-chip ${sortBy === "recent" ? "is-active" : ""}`}
            onClick={() => setSortBy("recent")}
          >
            Recently Added
          </button>
          <button
            className={`shelves-sort-chip ${sortBy === "count" ? "is-active" : ""}`}
            onClick={() => setSortBy("count")}
          >
            Most Titles
          </button>
          <button
            className={`shelves-sort-chip ${sortBy === "alpha" ? "is-active" : ""}`}
            onClick={() => setSortBy("alpha")}
          >
            A-Z
          </button>
        </div>
      </div>

      {/* Empty State */}
      {shelves.length === 0 ? (
        <div className="shelves-empty-state">
          <FolderPlus size={58} strokeWidth={1.2} color="var(--accent)" />
          <h2>No shelves created yet</h2>
          <p>Bring your anime, manhwa, donghua, and novels together in collections.</p>
          <button className="btn-primary" onClick={onOpenCreate} style={{ marginTop: 16 }}>
            <Plus size={16} /> Create Your First Shelf
          </button>
        </div>
      ) : filteredShelves.length === 0 ? (
        <div className="shelves-empty-state">
          <FolderHeart size={48} strokeWidth={1.2} color="var(--text-muted)" />
          <h2>No shelves match &ldquo;{overviewSearch}&rdquo;</h2>
          <p>Try searching with another name or clear your search query.</p>
        </div>
      ) : (
        <div className="shelves-gallery-grid">
          {filteredShelves.map((shelf) => (
            <ShelfCard
              key={shelf._id}
              shelf={shelf}
              isDeleting={deleteLoadingId === shelf._id}
              onSelect={onSelectShelf}
              onEdit={onOpenEdit}
              onDelete={onDeleteShelf}
            />
          ))}
        </div>
      )}
    </div>
  );
}
