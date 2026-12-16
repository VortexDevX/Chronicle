"use client";

import { Bookmark, Link as LinkIcon } from "lucide-react";
import { ShelfPickerSection } from "@/components/media/ShelfPickerSection";
import { numberInputValue, type MediaFormData } from "@/components/media/mediaFormUtils";
import type { Shelf } from "@/types/media";

interface MediaEssentialsFieldsProps {
  formData: MediaFormData;
  testingTracker: boolean;
  trackerResult: string;
  shelves: Shelf[];
  shelvesLoading: boolean;
  shelvesError: boolean;
  selectedShelfIds: Set<string>;
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => void;
  onTestTracker: () => void;
  onToggleShelf: (id: string) => void;
  onRetryShelves: () => void;
}

/** Primary entry fields: type, status, progress, rating, tracker/watch URL, shelf tags, and drop details. */
export function MediaEssentialsFields({
  formData,
  testingTracker,
  trackerResult,
  shelves,
  shelvesLoading,
  shelvesError,
  selectedShelfIds,
  onChange,
  onTestTracker,
  onToggleShelf,
  onRetryShelves,
}: MediaEssentialsFieldsProps) {
  return (
    <>
      <div className="form-grid">
        <div className="form-group">
          <label htmlFor="media-type">Type</label>
          <select
            id="media-type"
            className="form-input"
            name="media_type"
            value={formData.media_type || "Anime"}
            onChange={onChange}
          >
            <option value="Anime">Anime</option>
            <option value="Donghua">Donghua</option>
            <option value="Manhwa">Manhwa</option>
            <option value="Light Novel">Light Novel</option>
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="media-status">Status</label>
          <select
            id="media-status"
            className="form-input"
            name="status"
            value={formData.status || "Active"}
            onChange={onChange}
          >
            <option value="Active">Active</option>
            <option value="Planned">Planned</option>
            <option value="On Hold">On Hold</option>
            <option value="Completed">Completed</option>
            <option value="Dropped">Dropped</option>
          </select>
        </div>
      </div>

      <div className="form-grid">
        <div className="form-group">
          <label htmlFor="media-progress-current">Current Progress</label>
          <input
            id="media-progress-current"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="form-input"
            name="progress_current"
            value={numberInputValue(formData.progress_current)}
            onChange={onChange}
            placeholder="0"
          />
        </div>
        <div className="form-group">
          <label htmlFor="media-progress-total">Total (Optional)</label>
          <input
            id="media-progress-total"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="form-input"
            name="progress_total"
            value={numberInputValue(formData.progress_total)}
            onChange={onChange}
            placeholder="Leave at 0 if not known"
          />
        </div>
        <div className="form-group">
          <label htmlFor="media-rating">Rating (optional, 0–10)</label>
          <input
            id="media-rating"
            type="number"
            min="0"
            max="10"
            step="0.5"
            className="form-input"
            name="rating"
            value={numberInputValue(formData.rating)}
            onChange={onChange}
            placeholder="Unrated"
          />
        </div>
      </div>

      {/* Direct Watch / Reading Bookmark */}
      <div className="form-grid full">
        {formData.media_type === "Manhwa" || formData.media_type === "Donghua" ? (
          <div className="form-group">
            <label htmlFor="media-tracker-url">
              <LinkIcon size={13} style={{ display: "inline", marginRight: 4 }} />
              Release tracker URL
            </label>
            <input
              id="media-tracker-url"
              className="form-input"
              name="tracker_url"
              value={formData.tracker_url || ""}
              onChange={onChange}
              placeholder={
                formData.media_type === "Donghua"
                  ? "https://animexin.dev/... or donghua episode url"
                  : "https://asuracomic.net/... or flamecomics.xyz/..."
              }
            />
            <div className="tracker-test-row">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={onTestTracker}
                disabled={testingTracker || (!formData.tracker_url && !formData.watch_url)}
              >
                {testingTracker ? <span className="spinner" /> : <LinkIcon size={13} />}
                Test tracker
              </button>
              {trackerResult && <span className="tracker-test-output">{trackerResult}</span>}
            </div>
          </div>
        ) : (
          <div className="form-group">
            <label htmlFor="media-watch-url">
              <Bookmark size={13} style={{ display: "inline", marginRight: 4 }} />
              Watch / Read Link (Optional)
            </label>
            <input
              id="media-watch-url"
              className="form-input"
              name="watch_url"
              value={formData.watch_url || ""}
              onChange={onChange}
              placeholder="e.g. Crunchyroll or reader bookmark"
            />
          </div>
        )}
      </div>

      <ShelfPickerSection
        shelves={shelves}
        shelvesLoading={shelvesLoading}
        shelvesError={shelvesError}
        selectedShelfIds={selectedShelfIds}
        onToggleShelf={onToggleShelf}
        onRetryShelves={onRetryShelves}
      />

      {formData.status === "Dropped" && (
        <div className="dropped-fields-group">
          <div className="modal-section-header">
            <span>Dropped Details</span>
          </div>
          <div className="form-grid full">
            <div className="form-group">
              <label htmlFor="media-drop-reason">Drop Reason</label>
              <input
                id="media-drop-reason"
                className="form-input"
                name="drop_reason"
                value={formData.drop_reason || ""}
                onChange={onChange}
                placeholder="Why did you stop reading/watching?"
              />
            </div>
            <label className="inline-check">
              <input
                type="checkbox"
                name="retry_flag"
                checked={formData.retry_flag || false}
                onChange={onChange}
              />
              <span>Maybe revisit later?</span>
            </label>
          </div>
        </div>
      )}
    </>
  );
}
