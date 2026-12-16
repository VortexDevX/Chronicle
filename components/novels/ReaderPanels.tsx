"use client";

import Link from "next/link";
import { ArrowLeft, Bookmark, List, ScanLine, Search, Settings2, X } from "lucide-react";
import ReaderAppearance from "@/components/novels/ReaderAppearance";
import type { ReaderSettings } from "@/components/novels/types";

interface ReaderToolbarProps {
  slug: string;
  novelTitle?: string;
  panel: "chapters" | "settings" | null;
  onToggleSearch: () => void;
  onEnterFocus: () => void;
  onToggleChapters: () => void;
  onOpenBookmark: () => void;
  onToggleSettings: () => void;
}

/** Sticky reader top navigation bar with focus, chapter drawer, bookmark, and appearance controls. */
export function ReaderToolbar({
  slug,
  novelTitle,
  onToggleSearch,
  onEnterFocus,
  onToggleChapters,
  onOpenBookmark,
  onToggleSettings,
}: ReaderToolbarProps) {
  return (
    <header className="reader-toolbar">
      <div className="reader-toolbar-start">
        <Link className="reader-back" href={`/novels/${slug}`} aria-label="Back to novel">
          <ArrowLeft />
          <span>Back</span>
        </Link>
        <button className="reader-tool" onClick={onToggleSearch} aria-label="Search chapter text">
          <Search />
        </button>
      </div>
      <div className="reader-book-title">
        <Link href={`/novels/${slug}`}>{novelTitle || "Novel"}</Link>
      </div>
      <nav className="reader-tools" aria-label="Reader tools">
        <button className="reader-tool" onClick={onEnterFocus} aria-label="Enter focus mode">
          <ScanLine />
        </button>
        <button className="reader-tool" onClick={onToggleChapters} aria-label="Open chapters">
          <List />
        </button>
        <button
          className="reader-tool"
          onClick={onOpenBookmark}
          aria-label="Save selected passage / bookmark"
        >
          <Bookmark />
        </button>
        <button className="reader-tool" onClick={onToggleSettings} aria-label="Reading settings">
          <Settings2 />
        </button>
      </nav>
    </header>
  );
}

interface ReaderDrawerProps {
  panel: "chapters" | "settings";
  slug: string;
  chapterNumber: number;
  chapters: Array<{ number: number; title: string }>;
  query: string;
  settings: ReaderSettings;
  onQueryChange: (value: string) => void;
  onSettingsChange: (next: ReaderSettings) => void;
  onSaveSettings: () => void;
  onEnterFocus: () => void;
  onClose: () => void;
}

/** Slide-over side drawer for browsing chapters or adjusting typography/theme settings. */
export function ReaderDrawer({
  panel,
  slug,
  chapterNumber,
  chapters,
  query,
  settings,
  onQueryChange,
  onSettingsChange,
  onSaveSettings,
  onEnterFocus,
  onClose,
}: ReaderDrawerProps) {
  return (
    <>
      <button className="reader-drawer-scrim" onClick={onClose} aria-label="Dismiss panel" />
      <aside
        className="reader-drawer"
        aria-label={panel === "settings" ? "Reading settings" : "Chapter list"}
      >
        <header>
          <div>
            <span className="reader-eyebrow">READER</span>
            <h2>{panel === "settings" ? "Reading settings" : "Chapters"}</h2>
          </div>
          <button onClick={onClose} aria-label="Close panel">
            <X />
          </button>
        </header>
        {panel === "chapters" ? (
          <div className="reader-chapter-drawer">
            <label>
              <Search />
              <input
                type="search"
                placeholder="Find chapter"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
              />
            </label>
            {chapters
              .filter((c) => `${c.number} ${c.title}`.toLowerCase().includes(query.toLowerCase()))
              .map((c) => (
                <Link
                  className={c.number === chapterNumber ? "is-current" : ""}
                  key={c.number}
                  href={`/read/${slug}/${c.number}`}
                >
                  <span>{String(c.number).padStart(3, "0")}</span>
                  {c.title}
                </Link>
              ))}
          </div>
        ) : (
          <ReaderAppearance
            settings={settings}
            onChange={onSettingsChange}
            onSave={onSaveSettings}
            onFocus={onEnterFocus}
          />
        )}
      </aside>
    </>
  );
}

interface ReaderBookmarkModalProps {
  bookmarkText: string;
  bookmarkNote: string;
  onTextChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
}

/** Modal dialog for saving a highlighted passage and personal note. */
export function ReaderBookmarkModal({
  bookmarkText,
  bookmarkNote,
  onTextChange,
  onNoteChange,
  onSave,
  onClose,
}: ReaderBookmarkModalProps) {
  return (
    <div className="reader-modal" role="dialog" aria-modal="true" aria-label="Save bookmark">
      <div className="bookmark-editor">
        <header>
          <h2>Save passage</h2>
          <button onClick={onClose} aria-label="Close bookmark">
            <X />
          </button>
        </header>
        <label>
          Passage
          <textarea
            value={bookmarkText}
            maxLength={10000}
            onChange={(e) => onTextChange(e.target.value)}
          />
        </label>
        <label>
          Note
          <textarea
            value={bookmarkNote}
            maxLength={2000}
            onChange={(e) => onNoteChange(e.target.value)}
          />
        </label>
        <div>
          <button className="reader-action" onClick={onSave}>
            Save bookmark
          </button>
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
