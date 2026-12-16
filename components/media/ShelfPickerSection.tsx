"use client";

import { Layers } from "lucide-react";
import type { Shelf } from "@/types/media";

interface ShelfPickerSectionProps {
  shelves: Shelf[];
  shelvesLoading: boolean;
  shelvesError: boolean;
  selectedShelfIds: Set<string>;
  onToggleShelf: (id: string) => void;
  onRetryShelves: () => void;
}

/** Multi-select shelf chip picker inside the entry form. */
export function ShelfPickerSection({
  shelves,
  shelvesLoading,
  shelvesError,
  selectedShelfIds,
  onToggleShelf,
  onRetryShelves,
}: ShelfPickerSectionProps) {
  if (!shelvesLoading && !shelvesError && shelves.length === 0) {
    return null;
  }

  return (
    <div className="form-group" style={{ marginTop: 4 }}>
      <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Layers size={13} />
        <span>Shelves</span>
      </label>
      <div className="shelf-picker">
        {shelvesLoading && (
          <span className="shelf-picker-loading" role="status">
            <i className="spinner" />
            Loading shelves…
          </span>
        )}
        {shelvesError && (
          <button type="button" className="btn-ghost" onClick={onRetryShelves}>
            Retry loading shelves
          </button>
        )}
        {shelves.map((s) => (
          <label
            key={s._id}
            className="shelf-chip"
            data-selected={selectedShelfIds.has(s._id) ? "true" : "false"}
          >
            <input
              type="checkbox"
              checked={selectedShelfIds.has(s._id)}
              onChange={() => onToggleShelf(s._id)}
            />
            <span>{s.name}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
