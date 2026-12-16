"use client";

import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { MediaArtwork } from "@/components/MediaArtwork";
import { PageLoader } from "@/components/PageLoader";
import type { MediaItem } from "@/types/media";

interface ShelfTitlesModalProps {
  shelfName: string;
  allLibraryMedia: MediaItem[];
  libraryLoading: boolean;
  selectedMediaIds: Set<string>;
  saving: boolean;
  onToggleSelection: (id: string) => void;
  onSave: () => void;
  onClose: () => void;
}

/** Modal dialog for selecting library titles to include in a curated shelf. */
export function ShelfTitlesModal({
  shelfName,
  allLibraryMedia,
  libraryLoading,
  selectedMediaIds,
  saving,
  onToggleSelection,
  onSave,
  onClose,
}: ShelfTitlesModalProps) {
  const [librarySearch, setLibrarySearch] = useState("");

  const filteredLibraryItems = useMemo(() => {
    if (!librarySearch.trim()) return allLibraryMedia;
    const q = librarySearch.toLowerCase();
    return allLibraryMedia.filter((item) => item.title.toLowerCase().includes(q));
  }, [allLibraryMedia, librarySearch]);

  return (
    <Dialog labelledBy="shelf-titles-title" onClose={onClose} busy={saving}>
      <div className="modal shelf-titles-modal" onClick={(e) => e.stopPropagation()}>
        <div className="shelf-modal-header">
          <div>
            <h3 className="shelf-modal-title" id="shelf-titles-title">
              Manage Titles in &ldquo;{shelfName}&rdquo;
            </h3>
            <p className="shelf-modal-subtitle">
              Select entries from your library to include in this shelf
            </p>
          </div>
          <button className="modal-close-btn" data-dialog-close>
            <X size={18} />
          </button>
        </div>

        <div className="shelf-modal-search-bar">
          <Search size={15} />
          <input
            type="text"
            placeholder="Search library titles…"
            aria-label="Search library titles"
            value={librarySearch}
            onChange={(e) => setLibrarySearch(e.target.value)}
            autoFocus
          />
        </div>

        <div className="shelf-titles-picker-list">
          {libraryLoading ? (
            <PageLoader label="Loading library" compact />
          ) : filteredLibraryItems.length === 0 ? (
            <p className="shelf-modal-empty">No titles found.</p>
          ) : (
            filteredLibraryItems.map((item) => {
              const isSelected = selectedMediaIds.has(item._id);
              return (
                <button
                  type="button"
                  key={item._id}
                  aria-pressed={isSelected}
                  className={`shelf-picker-item ${isSelected ? "is-selected" : ""}`}
                  onClick={() => onToggleSelection(item._id)}
                >
                  <div className="shelf-picker-cover">
                    <MediaArtwork media={item} />
                  </div>
                  <div className="shelf-picker-info">
                    <h4>{item.title}</h4>
                    <span>
                      {item.media_type} · {item.status}
                    </span>
                  </div>
                  <div className="shelf-picker-checkbox">
                    {isSelected ? <Check size={14} strokeWidth={3} /> : null}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="shelf-modal-footer">
          <span className="shelf-modal-selection-count">
            <strong>{selectedMediaIds.size}</strong> titles selected
          </span>
          <div className="shelf-modal-footer-actions">
            <button type="button" className="btn-ghost" data-dialog-close>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSave} disabled={saving}>
              {saving ? <span className="spinner" /> : "Save Changes"}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
