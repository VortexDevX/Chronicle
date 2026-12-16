"use client";

import { useEffect, useState } from "react";
import { Book, BookOpen, Link as LinkIcon, Tv, Video, X } from "lucide-react";
import { useFeedback } from "@/components/FeedbackProvider";
import type { LinkedEntrySummary, LinkSearchResult } from "@/components/media/mediaFormUtils";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import type { MediaItem } from "@/types/media";

interface LinkedEntriesPickerProps {
  mediaId: string | undefined;
  linkedEntries: LinkedEntrySummary[];
  onEntryLinked: (entry: LinkedEntrySummary) => void;
  onEntryUnlinked: (targetId: string) => void;
}

/** Linked entries chip list and search picker for connecting related adaptations. */
export function LinkedEntriesPicker({
  mediaId,
  linkedEntries,
  onEntryLinked,
  onEntryUnlinked,
}: LinkedEntriesPickerProps) {
  const { toast } = useFeedback();
  const [linkSearch, setLinkSearch] = useState("");
  const [searchResults, setSearchResults] = useState<LinkSearchResult[]>([]);

  useEffect(() => {
    if (linkSearch.length <= 2) {
      setSearchResults([]);
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      fetch(`/api/media?search=${encodeURIComponent(linkSearch)}&limit=10`, {
        cache: "no-store",
      })
        .then((res) => res.json())
        .then((json) => {
          if (active && json.data?.items) {
            setSearchResults(
              (json.data.items as MediaItem[]).map((item) => ({
                _id: item._id,
                title: item.title,
                media_type: item.media_type,
              })),
            );
          }
        })
        .catch(() => {
          if (active) setSearchResults([]);
        });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [linkSearch]);

  const handleLink = async (targetId: string, title: string) => {
    if (!mediaId) {
      toast("Save this entry before linking another title.", "info");
      return;
    }
    if (linkedEntries.find((l) => l._id === targetId)) return;
    if (targetId === mediaId) return;

    try {
      await apiRequest("/api/media/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId: mediaId, targetId, action: "link" }),
      });
      onEntryLinked({ _id: targetId, title });
      setLinkSearch("");
    } catch (err) {
      toast(getErrorMessage(err, "Could not link entry"), "error");
    }
  };

  const handleUnlink = async (targetId: string) => {
    if (!mediaId) return;
    try {
      await apiRequest("/api/media/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: mediaId,
          targetId,
          action: "unlink",
        }),
      });
      onEntryUnlinked(targetId);
    } catch (err) {
      toast(getErrorMessage(err, "Could not unlink entry"), "error");
    }
  };

  return (
    <div className="linked-entries-section">
      <div className="modal-section-header">
        <LinkIcon size={14} />
        <span>Linked Entries</span>
      </div>
      <div className="linked-entry-panel">
        <div className="linked-entry-list">
          {linkedEntries.map((l) => (
            <div key={l._id} className="linked-entry-chip">
              <LinkIcon size={12} />
              <span>{l.title}</span>
              <button
                type="button"
                onClick={() => handleUnlink(l._id)}
                aria-label={`Unlink ${l.title}`}
                title="Unlink entry"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
        <div className="linked-entry-search">
          <input
            className="form-input"
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
            placeholder="Search other library titles to link..."
          />
          {searchResults.length > 0 && (
            <div className="linked-entry-results">
              {searchResults.map((s) => {
                let Icon = Book;
                if (s.media_type === "Anime") Icon = Tv;
                else if (s.media_type === "Donghua") Icon = Video;
                else if (s.media_type === "Light Novel") Icon = BookOpen;

                return (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => handleLink(s._id, s.title)}
                    className="linked-entry-result"
                  >
                    <Icon size={14} />
                    <span>{s.title}</span>
                    <small>{s.media_type}</small>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
