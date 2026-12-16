"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import type { Shelf } from "@/types/media";

interface ShelfFormModalProps {
  editingShelf: Shelf | null;
  submitting: boolean;
  onSubmit: (name: string, description: string) => void;
  onClose: () => void;
}

/** Create or edit dialog for a curated shelf collection. */
export function ShelfFormModal({
  editingShelf,
  submitting,
  onSubmit,
  onClose,
}: ShelfFormModalProps) {
  const [nameInput, setNameInput] = useState(editingShelf?.name || "");
  const [descInput, setDescInput] = useState(editingShelf?.description || "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) return;
    onSubmit(trimmedName, descInput.trim());
  };

  return (
    <Dialog labelledBy="shelf-create-title" onClose={onClose} busy={submitting}>
      <div className="modal shelf-create-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="shelf-modal-header">
          <div>
            <h3 className="shelf-modal-title" id="shelf-create-title">
              {editingShelf ? "Edit Shelf" : "Create New Shelf"}
            </h3>
            <p className="shelf-modal-subtitle">
              {editingShelf
                ? "Update the collection name and description"
                : "Create a bespoke collection to organize your library"}
            </p>
          </div>
          <button className="modal-close-btn" data-dialog-close>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="shelf-form-body">
          <div className="shelf-form-group">
            <label htmlFor="shelf-name-input">Shelf Name</label>
            <input
              id="shelf-name-input"
              type="text"
              placeholder="e.g. Masterpieces, Cozy Comforts, Peak Shonen"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={80}
              required
              autoFocus
            />
          </div>

          <div className="shelf-form-group">
            <label htmlFor="shelf-desc-input">Description (Optional)</label>
            <textarea
              id="shelf-desc-input"
              placeholder="What belongs in this collection? (e.g. Best animated fight scenes and story arcs)"
              value={descInput}
              onChange={(e) => setDescInput(e.target.value)}
              maxLength={300}
              rows={3}
            />
          </div>

          <div className="shelf-modal-footer-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn-ghost" data-dialog-close>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={!nameInput.trim() || submitting}
            >
              {submitting ? (
                <span className="spinner" />
              ) : editingShelf ? (
                "Save Changes"
              ) : (
                "Create Shelf"
              )}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
