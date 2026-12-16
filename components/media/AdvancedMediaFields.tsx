"use client";

import { useState } from "react";
import { BookOpen, ChevronDown, Sliders } from "lucide-react";
import { LinkedEntriesPicker } from "@/components/media/LinkedEntriesPicker";
import type { LinkedEntrySummary, MediaFormData } from "@/components/media/mediaFormUtils";

interface AdvancedMediaFieldsProps {
  formData: MediaFormData;
  isExisting: boolean;
  mediaId: string | undefined;
  linkedEntries: LinkedEntrySummary[];
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => void;
  onNormalizeMangaDex: () => void;
  onEntryLinked: (entry: LinkedEntrySummary) => void;
  onEntryUnlinked: (targetId: string) => void;
}

/** Collapsible advanced metadata drawer for aliases, MangaDex ID, cover override, notes, and linked entries. */
export function AdvancedMediaFields({
  formData,
  isExisting,
  mediaId,
  linkedEntries,
  onChange,
  onNormalizeMangaDex,
  onEntryLinked,
  onEntryUnlinked,
}: AdvancedMediaFieldsProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <>
      <button
        type="button"
        className="advanced-drawer-toggle"
        onClick={() => setShowAdvanced((prev) => !prev)}
        aria-expanded={showAdvanced}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Sliders size={15} />
          <span>Advanced Settings & Aliases</span>
        </div>
        <ChevronDown
          size={16}
          style={{
            transform: showAdvanced ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.2s ease",
          }}
        />
      </button>

      {showAdvanced && (
        <div className="advanced-drawer-content">
          {/* Title Aliases for Donghua & Multi-language */}
          <div className="modal-section-header">
            <BookOpen size={14} />
            <span>Alternate Title Aliases</span>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="alias-english">English Title</label>
              <input
                id="alias-english"
                className="form-input"
                name="english_alias"
                value={formData.english_alias || ""}
                onChange={onChange}
                placeholder="e.g. Battle Through the Heavens"
              />
            </div>
            <div className="form-group">
              <label htmlFor="alias-pinyin">Pinyin (Romanized)</label>
              <input
                id="alias-pinyin"
                className="form-input"
                name="pinyin_alias"
                value={formData.pinyin_alias || ""}
                onChange={onChange}
                placeholder="e.g. Doupo Cangqiong"
              />
            </div>
            <div className="form-group">
              <label htmlFor="alias-hanzi">Hanzi (Chinese)</label>
              <input
                id="alias-hanzi"
                className="form-input"
                name="hanzi_alias"
                value={formData.hanzi_alias || ""}
                onChange={onChange}
                placeholder="e.g. 斗破苍穹"
              />
            </div>
          </div>

          {/* MangaDex Integration (For Manhwa/Manga) */}
          {formData.media_type !== "Donghua" && (
            <div className="form-grid full">
              <div className="form-group">
                <label htmlFor="media-mangadex">MangaDex URL or Title ID</label>
                <input
                  id="media-mangadex"
                  className="form-input"
                  name="mangadex_id"
                  value={formData.mangadex_id || ""}
                  onChange={onChange}
                  onBlur={onNormalizeMangaDex}
                  placeholder="Paste MangaDex title URL or UUID"
                />
              </div>
            </div>
          )}

          {/* Cover Image & Personal Notes */}
          <div className="form-grid full">
            <div className="form-group">
              <label htmlFor="media-custom-cover">Custom Cover Image URL</label>
              <input
                id="media-custom-cover"
                className="form-input"
                name="custom_cover_url"
                value={formData.custom_cover_url || ""}
                onChange={onChange}
                placeholder="https://... cover image override"
              />
            </div>
            <div className="form-group">
              <label htmlFor="media-notes">Personal Notes</label>
              <textarea
                id="media-notes"
                className="form-input"
                name="notes"
                value={formData.notes || ""}
                onChange={onChange}
                rows={3}
                placeholder="Notes, thoughts, or custom remarks..."
              />
            </div>
          </div>

          {isExisting && (
            <LinkedEntriesPicker
              mediaId={mediaId}
              linkedEntries={linkedEntries}
              onEntryLinked={onEntryLinked}
              onEntryUnlinked={onEntryUnlinked}
            />
          )}
        </div>
      )}
    </>
  );
}
