"use client";

import { useState } from "react";
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Grid2X2,
  ImageOff,
  List,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";

export type MissingMangaDexEntry = { _id: string; title: string };

interface MissingMangaDexNoticeProps {
  missingMangaDex: { items: MissingMangaDexEntry[]; total: number };
  onSelectTitle: (title: string) => void;
}

/** Expandable banner listing Manhwa entries missing explicit MangaDex IDs. */
export function MissingMangaDexNotice({
  missingMangaDex,
  onSelectTitle,
}: MissingMangaDexNoticeProps) {
  const [showMissingMangaDex, setShowMissingMangaDex] = useState(false);

  if (missingMangaDex.total <= 0) return null;

  return (
    <aside className="cover-audit-notice" role="status">
      <div className="cover-audit-copy">
        <ImageOff size={18} aria-hidden="true" />
        <p>
          <strong>
            {missingMangaDex.total} Manhwa{" "}
            {missingMangaDex.total === 1 ? "entry is" : "entries are"} missing a MangaDex ID.
          </strong>
          <span>We’ll search MangaDex by title for covers; adding an ID makes matching exact.</span>
        </p>
      </div>
      <button
        className="cover-audit-toggle"
        onClick={() => setShowMissingMangaDex((shown) => !shown)}
        aria-expanded={showMissingMangaDex}
      >
        {showMissingMangaDex ? "Hide entries" : "View entries"}
        {showMissingMangaDex ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      {showMissingMangaDex && (
        <ul className="cover-audit-list">
          {missingMangaDex.items.map((item) => (
            <li key={item._id}>
              <button
                onClick={() => {
                  onSelectTitle(item.title);
                  setShowMissingMangaDex(false);
                }}
                title={`Find ${item.title} in your library`}
              >
                {item.title}
              </button>
            </li>
          ))}
          {missingMangaDex.total > missingMangaDex.items.length && (
            <li className="cover-audit-overflow">
              And {missingMangaDex.total - missingMangaDex.items.length} more entries
            </li>
          )}
        </ul>
      )}
    </aside>
  );
}

interface LibraryToolbarProps {
  search: string;
  searchPending: boolean;
  filterType: string;
  filterStatus: string;
  sortBy: string;
  loading: boolean;
  isRefining?: boolean;
  mediaCount: number;
  total: number;
  hasFilters: boolean;
  viewMode: "grid" | "list";
  isSelectMode: boolean;
  onSearchChange: (value: string) => void;
  onFilterTypeChange: (value: string) => void;
  onFilterStatusChange: (value: string) => void;
  onSortByChange: (value: string) => void;
  onViewModeChange: (mode: "grid" | "list") => void;
  onToggleSelectMode: () => void;
}

/** Library format chips, search box, filter disclosure, sort controls, and view/select actions. */
export function LibraryToolbar({
  search,
  searchPending,
  filterType,
  filterStatus,
  sortBy,
  loading,
  isRefining = false,
  mediaCount,
  total,
  hasFilters,
  viewMode,
  isSelectMode,
  onSearchChange,
  onFilterTypeChange,
  onFilterStatusChange,
  onSortByChange,
  onViewModeChange,
  onToggleSelectMode,
}: LibraryToolbarProps) {
  return (
    <div className="library-toolbar">
      <div className="catalogue-formats" role="group" aria-label="Browse by format">
        {["", "Anime", "Manhwa", "Donghua", "Light Novel"].map((format) => (
          <button
            key={format}
            aria-pressed={filterType === format}
            onClick={() => onFilterTypeChange(format)}
          >
            {format || "All formats"}
          </button>
        ))}
      </div>
      <div className="library-search-row">
        <div className="search-wrapper" data-loading={searchPending ? "true" : "false"}>
          <Search size={18} className="search-icon" />
          <input
            type="search"
            aria-label="Search your library"
            placeholder="Find your next chapter…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchPending && <span className="search-loading-dot" aria-hidden="true" />}
        </div>
        <details className="library-filter-disclosure">
          <summary>
            <SlidersHorizontal size={17} /> Filters
            {(filterType || filterStatus) && <span className="filter-active-dot" />}
          </summary>
          <div className="library-filter-panel">
            <label>
              Format
              <select
                aria-label="Format"
                value={filterType}
                onChange={(e) => onFilterTypeChange(e.target.value)}
              >
                <option value="">All formats</option>
                <option>Anime</option>
                <option>Manhwa</option>
                <option>Donghua</option>
                <option>Light Novel</option>
              </select>
            </label>
            <label>
              Status
              <select
                aria-label="Status"
                value={filterStatus}
                onChange={(e) => onFilterStatusChange(e.target.value)}
              >
                <option value="">All statuses</option>
                <option>Active</option>
                <option>Planned</option>
                <option>On Hold</option>
                <option>Completed</option>
                <option>Dropped</option>
              </select>
            </label>
            <label>
              Sort by
              <select
                aria-label="Sort by"
                value={sortBy}
                onChange={(e) => onSortByChange(e.target.value)}
              >
                <option value="last_updated">Recent activity</option>
                <option value="title">Alphabetical</option>
                <option value="rating">Top rated</option>
                <option value="progress">Highest progress</option>
              </select>
            </label>
          </div>
        </details>
      </div>
      {(filterType || filterStatus) && (
        <div className="active-filter-chips">
          {filterType && (
            <button onClick={() => onFilterTypeChange("")}>
              {filterType}
              <X size={13} />
              <span className="sr-only">Remove format filter</span>
            </button>
          )}
          {filterStatus && (
            <button onClick={() => onFilterStatusChange("")}>
              {filterStatus}
              <X size={13} />
              <span className="sr-only">Remove status filter</span>
            </button>
          )}
        </div>
      )}
      <div className="library-action-row">
        <span
          className="collection-count"
          role="status"
          data-updating={isRefining ? "true" : undefined}
        >
          {loading && !mediaCount
            ? "Opening your collection…"
            : isRefining
              ? "Updating count…"
              : `${total} ${total === 1 ? "story" : "stories"}${hasFilters ? " found" : " in your library"}`}
        </span>
        <div className="library-view-actions">
          <div className="view-toggle" role="group" aria-label="Library view">
            <button
              className={viewMode === "grid" ? "is-active" : ""}
              onClick={() => onViewModeChange("grid")}
              aria-label="Grid view"
              aria-pressed={viewMode === "grid"}
            >
              <Grid2X2 size={18} />
            </button>
            <button
              className={viewMode === "list" ? "is-active" : ""}
              onClick={() => onViewModeChange("list")}
              aria-label="List view"
              aria-pressed={viewMode === "list"}
            >
              <List size={18} />
            </button>
          </div>
          {mediaCount > 0 && (
            <button
              type="button"
              className={`library-select-toggle ${isSelectMode ? "is-active" : ""}`}
              onClick={onToggleSelectMode}
              aria-label={isSelectMode ? "Cancel selection" : "Select multiple entries"}
              aria-pressed={isSelectMode}
            >
              <CheckSquare size={16} />
              <span>{isSelectMode ? "Cancel" : "Select"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface LibraryBulkBarProps {
  selectedCount: number;
  shownCount: number;
  isDeletingBulk: boolean;
  onToggleSelectAll: () => void;
  onBulkDelete: () => void;
  onCancelSelect: () => void;
}

/** Bulk selection bar with Select/Deselect All and Delete Selected actions. */
export function LibraryBulkBar({
  selectedCount,
  shownCount,
  isDeletingBulk,
  onToggleSelectAll,
  onBulkDelete,
  onCancelSelect,
}: LibraryBulkBarProps) {
  return (
    <div className="library-bulk-bar" role="toolbar" aria-label="Bulk actions">
      <div className="library-bulk-info">
        <span className="library-bulk-count">
          <strong>{selectedCount}</strong> of {shownCount} shown selected
        </span>
        <button type="button" className="btn-ghost btn-sm" onClick={onToggleSelectAll}>
          {selectedCount === shownCount ? "Deselect shown" : "Select shown"}
        </button>
      </div>
      <div className="library-bulk-actions">
        <button
          type="button"
          className="btn-danger btn-sm"
          disabled={selectedCount === 0 || isDeletingBulk}
          onClick={onBulkDelete}
        >
          {isDeletingBulk ? (
            <>
              <span className="spinner" /> Deleting...
            </>
          ) : (
            <>
              <Trash2 size={15} /> Delete {selectedCount > 0 ? `(${selectedCount})` : ""}
            </>
          )}
        </button>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={onCancelSelect}
          disabled={isDeletingBulk}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
