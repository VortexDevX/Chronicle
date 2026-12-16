"use client";

import { Edit2, FolderHeart, Layers3, Trash2 } from "lucide-react";
import { MediaArtwork } from "@/components/MediaArtwork";
import type { MediaItem, Shelf, ShelfPreviewItem } from "@/types/media";

interface ShelfCardProps {
  shelf: Shelf;
  isDeleting: boolean;
  onSelect: (shelf: Shelf) => void;
  onEdit: (e: React.MouseEvent, shelf: Shelf) => void;
  onDelete: (e: React.MouseEvent, id: string) => void;
}

/** Collection overview card displaying stacked preview covers and quick edit/delete actions. */
export function ShelfCard({ shelf, isDeleting, onSelect, onEdit, onDelete }: ShelfCardProps) {
  const previews: ShelfPreviewItem[] = shelf.previews || [];
  const count = shelf.item_count ?? shelf.media_ids?.length ?? 0;

  return (
    <div className="shelf-gallery-card" onClick={() => onSelect(shelf)}>
      {/* Actual titles from this collection. */}
      <div className="shelf-artwork-stage">
        {previews.length > 0 ? (
          <div className="shelf-cover-stack">
            {previews.slice(0, 3).map((item, idx) => (
              <div key={item._id} className={`shelf-cover-layer shelf-cover-layer-${idx + 1}`}>
                <MediaArtwork media={item as MediaItem} />
              </div>
            ))}
          </div>
        ) : (
          <div className="shelf-cover-empty">
            <FolderHeart size={32} strokeWidth={1.5} />
            <span>Empty Shelf</span>
          </div>
        )}

        <div className="shelf-stage-badge">
          <Layers3 size={13} />
          <span>
            {count} {count === 1 ? "title" : "titles"}
          </span>
        </div>
      </div>

      {/* Card Information */}
      <div className="shelf-gallery-info">
        <div className="shelf-gallery-header">
          <h3 className="shelf-gallery-title">{shelf.name}</h3>
          <div className="shelf-card-quick-actions">
            <button
              type="button"
              className="shelf-card-action-btn"
              onClick={(e) => onEdit(e, shelf)}
              title="Edit Shelf"
              aria-label="Edit Shelf"
            >
              <Edit2 size={14} />
            </button>
            <button
              type="button"
              className="shelf-card-action-btn is-danger"
              onClick={(e) => onDelete(e, shelf._id)}
              disabled={isDeleting}
              title="Delete Shelf"
              aria-label="Delete Shelf"
            >
              {isDeleting ? <span className="spinner" /> : <Trash2 size={14} />}
            </button>
          </div>
        </div>

        <p className="shelf-gallery-desc">
          {shelf.description || <span className="is-placeholder">No description provided.</span>}
        </p>

        <div className="shelf-gallery-footer">
          <button
            className="shelf-explore-link"
            onClick={() => onSelect(shelf)}
            aria-label={`Open collection ${shelf.name}`}
          >
            Open collection &rarr;
          </button>
        </div>
      </div>
    </div>
  );
}
