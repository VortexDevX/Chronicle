"use client";

import { useEffect, useState } from "react";
import { Info, X } from "lucide-react";
import type { UnifiedSearchResult } from "@/app/api/search/unified/route";
import { Dialog } from "@/components/Dialog";
import { useFeedback } from "@/components/FeedbackProvider";
import { AdvancedMediaFields } from "@/components/media/AdvancedMediaFields";
import { MediaEssentialsFields } from "@/components/media/MediaEssentialsFields";
import { TitleSearchField } from "@/components/media/TitleSearchField";
import {
  buildInitialMediaFormData,
  buildMediaSubmitPayload,
  getShelfMediaIds,
  NUMBER_FIELDS,
  syncSavedMediaWithStore,
  type LinkedEntrySummary,
  type MediaFormData,
} from "@/components/media/mediaFormUtils";
import { apiRequest } from "@/lib/client/api";
import { clearMediaListCache } from "@/lib/client/mediaListCache";
import { loadShelfPicker } from "@/lib/client/shelfPicker";
import { normalizeMangaDexId } from "@/lib/mangadex";
import type { MediaItem, Shelf } from "@/types/media";

interface MediaModalProps {
  media: MediaItem | null;
  onClose: () => void;
  onSave: () => void;
}

export function MediaModal({ media, onClose, onSave }: MediaModalProps) {
  const { toast, confirm } = useFeedback();
  const [dirty, setDirty] = useState(false);
  const [formData, setFormData] = useState<MediaFormData>(() => buildInitialMediaFormData(null));

  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [shelvesLoading, setShelvesLoading] = useState(true);
  const [shelvesError, setShelvesError] = useState(false);
  const [shelvesRetry, setShelvesRetry] = useState(0);
  const [selectedShelfIds, setSelectedShelfIds] = useState<Set<string>>(new Set());
  const [originalShelfIds, setOriginalShelfIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [testingTracker, setTestingTracker] = useState(false);
  const [trackerResult, setTrackerResult] = useState("");
  const [error, setError] = useState("");
  const [linkedEntries, setLinkedEntries] = useState<LinkedEntrySummary[]>([]);

  useEffect(() => {
    setFormData(buildInitialMediaFormData(media));
    setTrackerResult("");
    setLinkedEntries(media?.linked_entries_data ? media.linked_entries_data : []);
    setSelectedShelfIds(new Set());
    setOriginalShelfIds(new Set());
  }, [media]);

  useEffect(() => {
    let active = true;
    setShelvesLoading(true);
    setShelvesError(false);
    loadShelfPicker()
      .then((items) => {
        if (!active) return;
        setShelves(items);
        if (items.length > 0 && media && media._id) {
          const activeIds = new Set<string>();
          items.forEach((s) => {
            if (getShelfMediaIds(s).includes(media._id)) activeIds.add(s._id);
          });
          setSelectedShelfIds(activeIds);
          setOriginalShelfIds(new Set(activeIds));
        }
      })
      .catch(() => {
        if (active) {
          setShelves([]);
          setShelvesError(true);
        }
      })
      .finally(() => {
        if (active) setShelvesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [media, shelvesRetry]);

  const toggleShelf = (id: string) => {
    setSelectedShelfIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApplySuggestion = (s: UnifiedSearchResult) => {
    setDirty(true);
    setFormData((prev) => ({
      ...prev,
      title: s.title,
      media_type: s.mediaType,
      custom_cover_url: s.posterUrl || prev.custom_cover_url,
      anilist_id: s.anilistId || prev.anilist_id,
      mangadex_id: s.mangadexId || prev.mangadex_id,
      progress_total: s.totalEpisodes ?? prev.progress_total,
      english_alias: s.title,
      pinyin_alias: s.mediaType === "Donghua" && s.subtitle ? s.subtitle : prev.pinyin_alias,
      notes: s.subtitle ? `Alternate: ${s.subtitle}` : prev.notes,
    }));
    toast(`Auto-filled details for "${s.title}"`, "success");
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value, type } = e.target;
    if (type === "checkbox") {
      setFormData((prev) => ({
        ...prev,
        [name]: (e.target as HTMLInputElement).checked,
      }));
    } else if (NUMBER_FIELDS.has(name)) {
      setFormData((prev) => ({
        ...prev,
        [name]: value === "" ? "" : Number(value),
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  const normalizeMangaDexField = () => {
    const current = String(formData.mangadex_id || "").trim();
    if (!current) return;
    const id = normalizeMangaDexId(current);
    if (id) setFormData((previous) => ({ ...previous, mangadex_id: id }));
  };

  const handleTestTracker = async () => {
    const targetUrl = (formData.tracker_url || formData.watch_url || "").trim();
    if (!targetUrl) return;
    setTestingTracker(true);
    setError("");
    setTrackerResult("");

    try {
      const res = await fetch("/api/media/test-tracker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: media?._id,
          tracker_url: targetUrl,
          media_type: formData.media_type,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Tracker test failed");
      }
      setTrackerResult(`Latest found: ${data.data?.latest ?? "none"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tracker test failed");
    } finally {
      setTestingTracker(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const isExisting = Boolean(media && media._id);
      const method = isExisting ? "PUT" : "POST";
      const url = isExisting ? `/api/media?id=${media!._id}` : "/api/media";
      const cleanData = buildMediaSubmitPayload(formData);

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanData),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to save");
      }

      clearMediaListCache();
      const savedItem = (data.data?.item || data.data) as MediaItem | undefined;
      const mediaId = isExisting ? media!._id : savedItem?._id;

      // Update shelves if changed
      if (mediaId) {
        for (const s of shelves) {
          const wasSelected = originalShelfIds.has(s._id);
          const isSelected = selectedShelfIds.has(s._id);
          if (wasSelected !== isSelected) {
            await apiRequest(`/api/shelves?id=${s._id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                [isSelected ? "add_media_id" : "remove_media_id"]: mediaId,
              }),
            });
          }
        }
      }

      syncSavedMediaWithStore({
        savedItem,
        originalMedia: media,
        isExisting,
        onSave,
      });
      toast(isExisting ? "Entry updated" : "Entry added", "success");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  const isExisting = Boolean(media && media._id);

  return (
    <Dialog
      labelledBy="entry-modal-title"
      onClose={onClose}
      busy={loading || testingTracker}
      beforeClose={() =>
        !dirty ||
        confirm({
          title: "Leave without saving?",
          message: "Your entry edits have not been saved.",
          confirmLabel: "Discard edits",
          danger: true,
        })
      }
    >
      <div className="modal entry-modal">
        <button
          className="modal-close"
          data-dialog-close
          aria-label="Close entry form"
          title="Close (esc)"
        >
          <X size={20} />
        </button>
        <div className="modal-header" id="entry-modal-title">
          {isExisting ? "Edit Entry" : "Add Entry"}
        </div>

        <form className="modal-form" onSubmit={handleSubmit} onChange={() => setDirty(true)}>
          <div className="modal-scroll">
            <div className="modal-section-header">
              <Info size={15} />
              <span>Essentials</span>
            </div>

            <TitleSearchField
              value={formData.title || ""}
              onTitleChange={(title) => setFormData((prev) => ({ ...prev, title }))}
              onApplySuggestion={handleApplySuggestion}
            />

            <MediaEssentialsFields
              formData={formData}
              testingTracker={testingTracker}
              trackerResult={trackerResult}
              shelves={shelves}
              shelvesLoading={shelvesLoading}
              shelvesError={shelvesError}
              selectedShelfIds={selectedShelfIds}
              onChange={handleChange}
              onTestTracker={handleTestTracker}
              onToggleShelf={toggleShelf}
              onRetryShelves={() => setShelvesRetry((value) => value + 1)}
            />

            <AdvancedMediaFields
              formData={formData}
              isExisting={isExisting}
              mediaId={media?._id}
              linkedEntries={linkedEntries}
              onChange={handleChange}
              onNormalizeMangaDex={normalizeMangaDexField}
              onEntryLinked={(entry) => setLinkedEntries((prev) => [...prev, entry])}
              onEntryUnlinked={(targetId) =>
                setLinkedEntries((prev) => prev.filter((l) => l._id !== targetId))
              }
            />

            {error && <div className="auth-error">{error}</div>}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-ghost" data-dialog-close disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <span className="spinner" /> : isExisting ? "Save changes" : "Add entry"}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
