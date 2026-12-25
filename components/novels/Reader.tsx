"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Check, ChevronLeft, ChevronRight, ScanLine, Search, X } from "lucide-react";
import { ReaderBookmarkModal, ReaderDrawer, ReaderToolbar } from "@/components/novels/ReaderPanels";
import { PageLoader } from "@/components/PageLoader";
import { defaultSettings, type NovelView, type ReaderSettings } from "./types";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import { readerFonts } from "@/lib/novels/reader-settings";
import { useMediaStore } from "@/store/mediaStore";

type Chapter = { number: number; title: string; content: string };

export default function Reader({ slug, chapterNumber }: { slug: string; chapterNumber: number }) {
  const router = useRouter();
  const [chapter, setChapter] = useState<Chapter>();
  const [novel, setNovel] = useState<NovelView>();
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [settings, setSettings] = useState<ReaderSettings>(defaultSettings);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState("");
  const [panel, setPanel] = useState<"chapters" | "settings" | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const pointerStart = useRef({ x: 0, y: 0, scroll: 0 });
  const [bookmarkText, setBookmarkText] = useState("");
  const [bookmarkNote, setBookmarkNote] = useState("");
  const [bookmarkParagraph, setBookmarkParagraph] = useState(0);
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const refresh = useMediaStore((s) => s.refreshMedia);
  const contentRef = useRef<HTMLElement>(null);
  const loadedNovelSlugRef = useRef<string | null>(null);

  async function record() {
    setSaveError("");
    try {
      await apiRequest(`/api/novels/${slug}/chapter/${chapterNumber}`, {
        method: "POST",
      });
      refresh();
    } catch {
      setSaveError("Chapter opened, but your library could not be updated.");
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setChapter(undefined);
    setPage(0);
    if (loadedNovelSlugRef.current !== slug) {
      setNovel(undefined);
    }
    apiRequest<Chapter>(`/api/novels/${slug}/chapter/${chapterNumber}`, {
      signal: controller.signal,
    })
      .then((c) => {
        if (!controller.signal.aborted) {
          setChapter(c);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(getErrorMessage(e));
      });
    if (loadedNovelSlugRef.current !== slug || retry > 0) {
      apiRequest<NovelView>(`/api/novels/${slug}`, {
        signal: controller.signal,
      })
        .then((n) => {
          if (!controller.signal.aborted) {
            loadedNovelSlugRef.current = slug;
            setNovel(n);
          }
        })
        .catch(() => {
          // Allow chapter text to render even if chapter metadata fails to load.
        });
    }
    return () => controller.abort();
  }, [slug, chapterNumber, retry]);
  // One write per displayed chapter. No scroll listener, interval, percentage or timer.
  useEffect(() => {
    if (!chapter) return;
    let cancelled = false;
    apiRequest(`/api/novels/${slug}/chapter/${chapter.number}`, {
      method: "POST",
    })
      .then(() => {
        if (!cancelled) refresh();
      })
      .catch(() => {
        if (!cancelled) setSaveError("Chapter opened, but your library could not be updated.");
      });
    return () => {
      cancelled = true;
    };
  }, [chapter, slug, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Partial<ReaderSettings>>("/api/reader/preferences", {
      signal: controller.signal,
    })
      .then((s) => {
        if (!controller.signal.aborted) setSettings({ ...defaultSettings, ...s });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const paragraphs =
    chapter?.content
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .filter((p) => p.trim()) || [];
  const pageCount = Math.max(1, Math.ceil(paragraphs.length / 8));
  const words = paragraphs.join(" ").trim().split(/\s+/).filter(Boolean).length;
  useEffect(() => {
    setPage(0);
  }, [settings.mode]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select,button,a,[contenteditable=true]"))
      )
        return;
      if (event.key === "Escape") {
        setFocused(false);
        setPanel(null);
        setBookmarkOpen(false);
        return;
      }
      if (panel || bookmarkOpen || searchOpen) return;
      if (event.key.toLowerCase() === "m") setFocused((value) => !value);
      if (event.key.toLowerCase() === "s") {
        setFocused(false);
        setPanel("settings");
      }
      if (["ArrowRight", "ArrowLeft", "PageDown", "PageUp"].includes(event.key)) {
        event.preventDefault();
        const direction = ["ArrowRight", "PageDown"].includes(event.key) ? 1 : -1;
        if (settings.mode === "paged")
          setPage((value) => Math.max(0, Math.min(pageCount - 1, value + direction)));
        else {
          const viewport = document.querySelector(".reader-viewport");
          viewport?.scrollBy({
            top: direction * viewport.clientHeight * 0.85,
            behavior: "auto",
          });
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [panel, bookmarkOpen, searchOpen, settings.mode, pageCount]);
  useEffect(() => {
    if (!chapter) return;
    const match = window.location.hash.match(/^#p-(\d+)$/);
    if (match) {
      const target = Number(match[1]);
      setPage(Math.floor(target / 8));
      requestAnimationFrame(() => document.getElementById(`p-${target}`)?.scrollIntoView());
    }
  }, [chapter]);
  async function saveSettings() {
    try {
      await apiRequest("/api/reader/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      setSaved("Reading settings saved.");
      setPanel(null);
    } catch (e) {
      setSaved(getErrorMessage(e));
    }
  }
  async function bookmark() {
    try {
      await apiRequest("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          novel_slug: slug,
          chapter: chapterNumber,
          paragraph: bookmarkParagraph,
          selected_text: bookmarkText,
          note: bookmarkNote,
        }),
      });
      setBookmarkOpen(false);
      setSaved("Passage saved.");
    } catch (e) {
      setSaved(getErrorMessage(e));
    }
  }
  const chapters = novel?.chapters || [];
  const index = chapters.findIndex((c) => c.number === chapterNumber);
  const previous = index > 0 ? chapters[index - 1] : null;
  const next = index >= 0 && index < chapters.length - 1 ? chapters[index + 1] : null;
  function highlighted(value: string) {
    if (!query) return value;
    const lower = value.toLowerCase(),
      needle = query.toLowerCase(),
      chunks: React.ReactNode[] = [];
    let start = 0,
      at = lower.indexOf(needle);
    while (at !== -1) {
      chunks.push(
        value.slice(start, at),
        <mark key={at}>{value.slice(at, at + needle.length)}</mark>,
      );
      start = at + needle.length;
      at = lower.indexOf(needle, start);
    }
    chunks.push(value.slice(start));
    return chunks;
  }
  function openBookmark() {
    const selection = window.getSelection();
    setBookmarkText(selection?.toString().slice(0, 10000) || "");
    const node = selection?.anchorNode?.parentElement?.closest("[data-paragraph]");
    setBookmarkParagraph(
      node && contentRef.current?.contains(node) ? Number(node.getAttribute("data-paragraph")) : 0,
    );
    setBookmarkNote("");
    setBookmarkOpen(true);
  }
  function move(direction: -1 | 1) {
    if (settings.mode === "paged" && !query) {
      const target = page + direction;
      if (target >= 0 && target < pageCount) return setPage(target);
    }
    const target = direction < 0 ? previous : next;
    if (target) router.push(`/read/${slug}/${target.number}`);
  }

  return (
    <section
      className={`novel-reader reader-shell ${focused ? "is-focused" : ""}`}
      data-tint={settings.theme === "amoled" ? "default" : settings.tint}
      onPointerDown={(event) => {
        pointerStart.current = {
          x: event.clientX,
          y: event.clientY,
          scroll: document.querySelector(".reader-viewport")?.scrollTop || 0,
        };
      }}
      onClick={(event) => {
        if (
          !(event.target instanceof Element) ||
          !event.target.closest(".reader-viewport") ||
          event.target.closest("a,button,input,select,textarea") ||
          window.getSelection()?.toString().trim() ||
          event.detail > 1
        )
          return;
        const start = pointerStart.current;
        if (
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8 ||
          Math.abs((document.querySelector(".reader-viewport")?.scrollTop || 0) - start.scroll) > 8
        )
          return;
        setFocused((value) => !value);
      }}
      data-theme={settings.theme}
      style={
        {
          "--reader-size": `${settings.fontSize}px`,
          "--reader-line": settings.lineHeight,
          "--reader-font": readerFonts.find((font) => font.value === settings.fontFamily)?.family,
          "--reader-width": `${settings.contentWidth}px`,
          "--reader-paragraph-gap": `${settings.paragraphSpacing}em`,
          "--reader-align": settings.textAlign,
        } as React.CSSProperties
      }
    >
      <ReaderToolbar
        slug={slug}
        novelTitle={novel?.title}
        panel={panel}
        onToggleSearch={() => setSearchOpen((value) => !value)}
        onEnterFocus={() => setFocused(true)}
        onToggleChapters={() => setPanel(panel === "chapters" ? null : "chapters")}
        onOpenBookmark={openBookmark}
        onToggleSettings={() => setPanel(panel === "settings" ? null : "settings")}
      />
      {searchOpen && (
        <div className="chapter-search">
          <Search />
          <input
            autoFocus
            aria-label="Search chapter"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find words in this chapter"
          />
          <span>
            {query
              ? `${paragraphs.filter((p) => p.toLowerCase().includes(query.toLowerCase())).length} passages`
              : ""}
          </span>
          <button
            onClick={() => {
              setSearchOpen(false);
              setQuery("");
            }}
            aria-label="Close search"
          >
            <X />
          </button>
        </div>
      )}
      {error && (
        <div className="reader-notice" role="alert">
          {error}
          <button onClick={() => setRetry((value) => value + 1)}>Retry</button>
        </div>
      )}
      {saveError && (
        <div className="reader-notice" role="alert">
          {saveError}
          <button onClick={record}>Retry library update</button>
        </div>
      )}
      <p className="reader-status" role="status">
        {saved}
      </p>
      {!chapter && !error && (
        <PageLoader label="Opening chapter" detail="Preparing the reading page" compact />
      )}
      {focused && (
        <button
          className="reader-focus-exit"
          onClick={() => setFocused(false)}
          aria-label="Exit focus mode"
        >
          <ScanLine size={16} />
          <span>Exit focus</span>
        </button>
      )}
      {chapter && (
        <>
          <div className="reader-workspace">
            <aside className="reader-margin" aria-label="Book information">
              <Image src="/brand/chronicle-mark.png" alt="" width={36} height={36} />
              <span className="reader-imprint">Chronicle</span>
              <div className="reader-margin-rule" />
              <p className="reader-eyebrow">YOUR PLACE</p>
              <p className="reader-chapter-number">{String(chapter.number).padStart(2, "0")}</p>
              <p>
                {novel?.totalChapters
                  ? `of ${novel.totalChapters.toLocaleString()} chapters`
                  : "Loading chapter count…"}
              </p>
              <p className="reader-margin-author">{novel?.author}</p>
            </aside>
            <main className="reader-stage">
              <div className={`reader-viewport ${settings.mode === "paged" ? "reader-paged" : ""}`}>
                <article
                  className="reader-article reader-content"
                  style={{ filter: `brightness(${settings.brightness}%)` }}
                  ref={contentRef}
                >
                  <header className="reader-chapter-heading">
                    <span className="reader-eyebrow">
                      CHAPTER {String(chapter.number).padStart(2, "0")}
                    </span>
                    <h1>{chapter.title}</h1>
                    <div className="reader-chapter-meta">
                      <span>{Math.max(1, Math.ceil(words / 230))} min read</span>
                      <span>{words.toLocaleString()} words</span>
                    </div>
                    <div className="reader-heading-rule" />
                  </header>
                  {paragraphs.map(
                    (paragraph, i) =>
                      (settings.mode === "scroll" || query || Math.floor(i / 8) === page) && (
                        <p className="reader-paragraph" id={`p-${i}`} key={i} data-paragraph={i}>
                          {highlighted(paragraph)}
                        </p>
                      ),
                  )}
                  <div className="reader-chapter-end">
                    <BookOpen />
                    <span className="reader-eyebrow">CHAPTER COMPLETE</span>
                    <p>{next?.title || "You’ve reached the last available chapter."}</p>
                    {next ? (
                      <Link className="reader-action" href={`/read/${slug}/${next.number}`}>
                        Continue to chapter {next.number}
                        <ChevronRight />
                      </Link>
                    ) : (
                      <Link className="reader-action" href={`/novels/${slug}`}>
                        Back to novel
                        <Check />
                      </Link>
                    )}
                  </div>
                </article>
              </div>
            </main>
          </div>
          <footer className="reader-footer">
            <button
              className="reader-step"
              onClick={() => move(-1)}
              disabled={settings.mode === "paged" ? page === 0 && !previous : !previous}
              aria-label={settings.mode === "paged" ? "Previous page" : "Previous chapter"}
            >
              <ChevronLeft />
            </button>
            <span className="reader-location-label">
              <span>{chapter.title}</span>
              <small>
                {settings.mode === "paged"
                  ? `Page ${page + 1} of ${pageCount}`
                  : novel?.totalChapters
                    ? `Chapter ${chapter.number} of ${novel.totalChapters}`
                    : `Chapter ${chapter.number}`}
              </small>
            </span>
            <button
              className="reader-step"
              onClick={() => move(1)}
              disabled={settings.mode === "paged" ? page >= pageCount - 1 && !next : !next}
              aria-label={settings.mode === "paged" ? "Next page" : "Next chapter"}
            >
              <ChevronRight />
            </button>
          </footer>
        </>
      )}
      {panel && (
        <ReaderDrawer
          panel={panel}
          slug={slug}
          chapterNumber={chapterNumber}
          chapters={chapters}
          query={query}
          settings={settings}
          onQueryChange={setQuery}
          onSettingsChange={setSettings}
          onSaveSettings={saveSettings}
          onEnterFocus={() => {
            setPanel(null);
            setFocused(true);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {bookmarkOpen && (
        <ReaderBookmarkModal
          bookmarkText={bookmarkText}
          bookmarkNote={bookmarkNote}
          onTextChange={setBookmarkText}
          onNoteChange={setBookmarkNote}
          onSave={bookmark}
          onClose={() => setBookmarkOpen(false)}
        />
      )}
    </section>
  );
}
