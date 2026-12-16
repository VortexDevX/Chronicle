"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import type { UnifiedSearchResult } from "@/app/api/search/unified/route";

interface TitleSearchFieldProps {
  value: string;
  onTitleChange: (title: string) => void;
  onApplySuggestion: (suggestion: UnifiedSearchResult) => void;
}

/** Title input with unified AniList/MangaDex/novel autocomplete suggestions and keyboard navigation. */
export function TitleSearchField({
  value,
  onTitleChange,
  onApplySuggestion,
}: TitleSearchFieldProps) {
  const [titleSuggestions, setTitleSuggestions] = useState<UnifiedSearchResult[]>([]);
  const [isSearchingTitle, setIsSearchingTitle] = useState(false);
  const [showTitleDropdown, setShowTitleDropdown] = useState(false);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(-1);
  const titleSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (titleWrapperRef.current && !titleWrapperRef.current.contains(e.target as Node)) {
        setShowTitleDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      if (titleSearchTimer.current) clearTimeout(titleSearchTimer.current);
    };
  }, []);

  const selectSuggestion = (suggestion: UnifiedSearchResult) => {
    onApplySuggestion(suggestion);
    setShowTitleDropdown(false);
    setTitleSuggestions([]);
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onTitleChange(val);
    setSelectedSuggestionIndex(-1);

    if (val.trim().length >= 2) {
      if (titleSearchTimer.current) clearTimeout(titleSearchTimer.current);
      setIsSearchingTitle(true);
      titleSearchTimer.current = setTimeout(async () => {
        try {
          const res = await fetch(
            `/api/search/unified?q=${encodeURIComponent(val.trim())}&type=all`,
            { cache: "no-store" },
          );
          const json = await res.json();
          if (json.data?.items && Array.isArray(json.data.items)) {
            setTitleSuggestions(json.data.items);
            setShowTitleDropdown(json.data.items.length > 0);
          } else {
            setTitleSuggestions([]);
            setShowTitleDropdown(false);
          }
        } catch {
          setTitleSuggestions([]);
          setShowTitleDropdown(false);
        } finally {
          setIsSearchingTitle(false);
        }
      }, 220);
    } else {
      if (titleSearchTimer.current) clearTimeout(titleSearchTimer.current);
      setTitleSuggestions([]);
      setShowTitleDropdown(false);
      setIsSearchingTitle(false);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showTitleDropdown || titleSuggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedSuggestionIndex((prev) => (prev < titleSuggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedSuggestionIndex((prev) => (prev > 0 ? prev - 1 : titleSuggestions.length - 1));
    } else if (e.key === "Enter" && selectedSuggestionIndex >= 0) {
      e.preventDefault();
      const selected = titleSuggestions[selectedSuggestionIndex];
      if (selected) selectSuggestion(selected);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setShowTitleDropdown(false);
    }
  };

  return (
    <div className="form-grid full">
      <div className="form-group title-search-wrapper" ref={titleWrapperRef}>
        <label htmlFor="media-title">Title</label>
        <div style={{ position: "relative" }}>
          <input
            id="media-title"
            className="form-input"
            required
            name="title"
            value={value}
            onChange={handleTitleChange}
            onKeyDown={handleTitleKeyDown}
            onFocus={() => {
              if (titleSuggestions.length > 0) setShowTitleDropdown(true);
            }}
            placeholder="Search name for suggestions (e.g. Solo Leveling, Soul Land, Omniscient Reader)"
            autoComplete="off"
          />
          {isSearchingTitle && (
            <span
              className="spinner"
              style={{
                width: 14,
                height: 14,
                position: "absolute",
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
              }}
            />
          )}
        </div>

        {showTitleDropdown && titleSuggestions.length > 0 && (
          <div className="title-suggestions-dropdown" role="listbox">
            {titleSuggestions.map((s, idx) => {
              const typeClass = s.mediaType.toLowerCase();
              const isSelected = selectedSuggestionIndex === idx;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`title-suggestion-item ${isSelected ? "is-selected" : ""}`}
                  onClick={() => selectSuggestion(s)}
                  onMouseEnter={() => setSelectedSuggestionIndex(idx)}
                >
                  {s.posterUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={s.posterUrl}
                      alt=""
                      className="title-suggestion-poster"
                      loading="lazy"
                    />
                  ) : (
                    <div
                      className="title-suggestion-poster"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Sparkles size={13} />
                    </div>
                  )}
                  <div className="title-suggestion-info">
                    <span className="title-suggestion-main">{s.title}</span>
                    {s.subtitle && <span className="title-suggestion-sub">{s.subtitle}</span>}
                  </div>
                  <div className="title-suggestion-meta">
                    <span className={`title-suggestion-tag ${typeClass}`}>{s.mediaType}</span>
                    {s.totalEpisodes && (
                      <span className="title-suggestion-tag">
                        {s.totalEpisodes} {s.mediaType === "Manhwa" ? "chs" : "eps"}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
