"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  Clock3,
  ExternalLink,
  FastForward,
  Plus,
  RefreshCw,
} from "lucide-react";
import type { MediaItem, UpdateFeedItem, UpdatesPayload } from "@/types/media";
import { useMediaStore } from "@/store/mediaStore";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import { withMinimumFeedbackDelay } from "@/lib/client/progressDelay";
import {
  getCachedRouteData,
  getRouteDataCacheGeneration,
  setCachedRouteData,
} from "@/lib/client/routeDataCache";
import { useFeedback } from "@/components/FeedbackProvider";
import { MediaArtwork } from "@/components/MediaArtwork";
import { relativeTime } from "@/utils/format";
import { normalizePublicHttpUrl } from "@/lib/publicUrl";
import { PageLoader } from "@/components/PageLoader";
import { formatProgress, progressSummary } from "@/utils/progress";

function progressUnit(mediaType: string) {
  return mediaType === "Anime" || mediaType === "Donghua" ? "episodes" : "chapters";
}

function shortUnit(mediaType: string) {
  return mediaType === "Anime" || mediaType === "Donghua" ? "Ep" : "Ch";
}

const TELEGRAM_COPY = {
  fully_notified: { label: "Telegram notified", icon: Check },
  previously_notified: { label: "Newer release pending", icon: BellRing },
  not_notified: { label: "Unnotified", icon: BellOff },
} as const;

export default function UpdatesPage() {
  const setActiveRoute = useMediaStore((state) => state.setActiveRoute);
  const openModal = useMediaStore((state) => state.openModal);
  const patchMediaItem = useMediaStore((state) => state.patchMediaItem);
  const { toast, confirm } = useFeedback();
  const [payload, setPayload] = useState<UpdatesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState<{
    id: string;
    mode: "next" | "catchup";
  } | null>(null);
  const [catchingUpAll, setCatchingUpAll] = useState(false);
  const pendingId = pendingAction?.id ?? null;

  const loadUpdates = useCallback(async () => {
    const cached = getCachedRouteData<UpdatesPayload>("updates");
    const generation = getRouteDataCacheGeneration();
    if (cached) {
      setPayload(cached);
      setLoading(false);
    }
    setError("");
    try {
      const data = await apiRequest<UpdatesPayload>("/api/updates", { cache: "no-store" });
      setCachedRouteData("updates", data, generation);
      setPayload(data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load updates"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setActiveRoute("updates");
    loadUpdates();
  }, [loadUpdates, setActiveRoute]);

  const patchUpdatesPayload = useCallback(
    (id: string, patch: Partial<MediaItem>, options?: { removeWhenCaughtUp?: boolean }) => {
      setPayload((curr) => {
        if (!curr) return curr;
        const mapped = curr.items.map((entry) => {
          if (entry._id !== id) return entry;
          const merged = { ...entry, ...patch };
          const remote = merged.latest_remote_progress ?? 0;
          const unreadDelta = Math.max(
            0,
            Math.round((remote - merged.progress_current) * 1000) / 1000,
          );
          return { ...merged, unread_delta: unreadDelta };
        });
        return {
          ...curr,
          items: options?.removeWhenCaughtUp
            ? mapped.filter((entry) => entry.unread_delta > 0)
            : mapped,
          tracker_errors: curr.tracker_errors.map((entry) =>
            entry._id === id ? { ...entry, ...patch } : entry,
          ),
        };
      });
    },
    [],
  );

  const logNext = async (item: MediaItem) => {
    if (pendingAction) return;
    const incremented = Math.round((item.progress_current + 1) * 1000) / 1000;
    const next = item.progress_total > 0 ? Math.min(item.progress_total, incremented) : incremented;
    if (next === item.progress_current) return;

    setPendingAction({ id: item._id, mode: "next" });
    try {
      const updated = await withMinimumFeedbackDelay(() =>
        apiRequest<MediaItem>(`/api/media?id=${item._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progress_current: next }),
        }),
      );
      patchUpdatesPayload(item._id, updated);
      patchMediaItem(item._id, updated);
      toast(`${item.title} +1 ${shortUnit(item.media_type)}`, "success");
    } catch (err) {
      toast(getErrorMessage(err, "Progress update failed"), "error");
    } finally {
      setPendingAction(null);
    }
  };

  const catchUp = async (item: MediaItem, targetProgress: number) => {
    if (pendingAction) return;
    const approved = await confirm({
      title: `Catch up ${item.title}?`,
      message: `Advance progress from ${item.progress_current} to ${targetProgress} ${progressUnit(item.media_type)}?`,
      confirmLabel: `Catch up to ${targetProgress}`,
    });
    if (!approved) return;

    setPendingAction({ id: item._id, mode: "catchup" });
    try {
      const updated = await withMinimumFeedbackDelay(() =>
        apiRequest<MediaItem>(`/api/media?id=${item._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progress_current: targetProgress }),
        }),
      );
      patchUpdatesPayload(item._id, updated);
      patchMediaItem(item._id, updated);
      toast(`Caught up ${item.title} to ${targetProgress}`, "success");
    } catch (err) {
      toast(getErrorMessage(err, "Catch up failed"), "error");
    } finally {
      setPendingAction(null);
    }
  };

  const catchUpAll = async () => {
    const items = (payload?.items || []).filter((entry) => progressSummary(entry).unread > 0);
    if (!items.length || catchingUpAll) return;

    const approved = await confirm({
      title: "Mark all caught up?",
      message: `Advance ${items.length} title${items.length === 1 ? "" : "s"} to their latest known release?`,
      confirmLabel: "Mark all caught up",
    });
    if (!approved) return;

    setCatchingUpAll(true);
    let successCount = 0;
    try {
      for (const item of items) {
        const target = item.latest_remote_progress ?? item.progress_current;
        if (target > item.progress_current) {
          try {
            const updated = await apiRequest<MediaItem>(`/api/media?id=${item._id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ progress_current: target }),
            });
            patchUpdatesPayload(item._id, updated, { removeWhenCaughtUp: true });
            patchMediaItem(item._id, updated);
            successCount++;
          } catch {
            // continue with others
          }
        }
      }
      const failedCount = items.length - successCount;
      toast(
        failedCount
          ? `Saved ${successCount} titles. ${failedCount} could not be saved; refresh and retry.`
          : `Caught up ${successCount} titles`,
        failedCount ? "error" : "success",
      );
    } finally {
      setCatchingUpAll(false);
    }
  };

  const unreadItems = useMemo(
    () => (payload?.items || []).filter((item) => progressSummary(item).unread > 0),
    [payload?.items],
  );

  const breakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of unreadItems) {
      counts[item.media_type] = (counts[item.media_type] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([type, count]) => `${count} ${type.toLowerCase()}`)
      .join(" · ");
  }, [unreadItems]);

  if (loading && !payload) {
    return (
      <PageLoader label="Checking your updates" detail="Reading stored tracker results" compact />
    );
  }

  if (error && !payload) {
    return (
      <section className="state-panel state-error">
        <RefreshCw size={24} />
        <h2>Updates unavailable.</h2>
        <p>{error}</p>
        <button
          className="btn-primary"
          onClick={() => {
            setLoading(true);
            loadUpdates();
          }}
        >
          Try again
        </button>
      </section>
    );
  }

  const items = payload?.items || [];
  const errors = payload?.tracker_errors || [];
  const hasEmptyLibrary = payload?.has_library_items === false;
  const hasNoTrackedTitles = payload?.tracked_count === 0;

  return (
    <div className="updates-page">
      {payload?.partial_failures?.length ? (
        <div className="partial-notice">
          <AlertTriangle size={15} />
          Partial tracker data: {payload.partial_failures.join(", ")}.
          <button onClick={loadUpdates}>Retry</button>
        </div>
      ) : null}

      {/* Updates Header Inbox Summary */}
      <section className="updates-summary">
        <div className="updates-summary-main">
          <div className="updates-orbit">
            <BellRing size={22} />
            <i />
          </div>
          <div className="updates-summary-text">
            <span>Updates Inbox</span>
            <h2>
              {unreadItems.length
                ? `${unreadItems.length} ${unreadItems.length === 1 ? "title has" : "titles have"} new releases`
                : hasEmptyLibrary
                  ? "No titles in your library yet"
                  : hasNoTrackedTitles
                    ? "No tracked titles yet"
                    : "You are fully caught up"}
            </h2>
            <p>
              {breakdown ? `${breakdown} · ` : ""}
              {hasEmptyLibrary
                ? "Add a Manhwa or Donghua with a tracker URL to monitor new releases."
                : hasNoTrackedTitles
                  ? "Add a tracker URL to an active Manhwa or Donghua entry to check for releases."
                  : "You choose when to update your progress."}
            </p>
          </div>
        </div>
        <div className="updates-summary-actions">
          {unreadItems.length > 0 && (
            <button
              className="btn-ghost updates-catchup-all"
              onClick={catchUpAll}
              disabled={catchingUpAll}
              title="Mark all updates caught up"
            >
              {catchingUpAll ? <span className="spinner" /> : <CheckCheck size={16} />}
              <span>Mark all caught up</span>
            </button>
          )}
          <button
            className="btn-secondary"
            onClick={() => {
              setLoading(true);
              loadUpdates();
            }}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      <div className="updates-layout">
        <section className="updates-feed">
          <div className="section-heading">
            <div>
              <span>Unread releases</span>
              <h2>Ready when you are</h2>
            </div>
            <strong>{unreadItems.length}</strong>
          </div>
          {items.length ? (
            items.map((item: UpdateFeedItem) => {
              const telegram = TELEGRAM_COPY[item.telegram_state];
              const TelegramIcon = telegram.icon;
              const isScreenMedia = item.media_type === "Anime" || item.media_type === "Donghua";
              const trackerUrl = item.tracker_url ? normalizePublicHttpUrl(item.tracker_url) : null;
              const latestRemote = item.latest_remote_progress ?? item.progress_current;
              const unread = progressSummary(item).unread;
              const isCaughtUp = unread <= 0;
              const hasMultiple = unread > 1;
              const isPendingCatchUp =
                pendingAction?.id === item._id && pendingAction.mode === "catchup";
              const isPendingNext = pendingAction?.id === item._id && pendingAction.mode === "next";

              return (
                <article className="update-row" key={item._id}>
                  <MediaArtwork media={item} className="update-row-art" />
                  <div className="update-row-main">
                    <div className="update-row-meta">
                      <span className="meta-tag">{item.media_type}</span>
                      <span>
                        <Clock3 size={11} />{" "}
                        {item.last_checked_at ? relativeTime(item.last_checked_at) : "Recently"}
                      </span>
                      <span data-telegram={item.telegram_state} title={telegram.label}>
                        <TelegramIcon size={11} /> {telegram.label}
                      </span>
                    </div>

                    <h3>{item.title}</h3>

                    <p className="update-row-progress-info">
                      You: <strong>{formatProgress(item.progress_current)}</strong> · Latest:{" "}
                      <strong>{formatProgress(latestRemote)}</strong>
                    </p>

                    <div className="update-row-actions">
                      {isCaughtUp ? (
                        <button className="btn-secondary" disabled>
                          <Check size={15} />
                          Caught up
                        </button>
                      ) : hasMultiple ? (
                        <>
                          <button
                            className="btn-primary"
                            onClick={() => catchUp(item, latestRemote)}
                            disabled={pendingId === item._id}
                          >
                            {isPendingCatchUp ? (
                              <span className="spinner" />
                            ) : (
                              <FastForward size={15} />
                            )}
                            Catch up to {formatProgress(latestRemote)}
                          </button>
                          <button
                            className="btn-secondary"
                            onClick={() => logNext(item)}
                            disabled={pendingId === item._id}
                          >
                            {isPendingNext ? <span className="spinner" /> : "+1"}
                          </button>
                        </>
                      ) : (
                        <button
                          className="btn-primary"
                          onClick={() => logNext(item)}
                          disabled={pendingId === item._id}
                        >
                          {isPendingNext ? <span className="spinner" /> : <Plus size={15} />}
                          Log {shortUnit(item.media_type)} {formatProgress(latestRemote)}
                        </button>
                      )}

                      <button className="btn-ghost" onClick={() => openModal(item)}>
                        Edit
                      </button>

                      {trackerUrl && (
                        <a
                          className="btn-ghost"
                          href={trackerUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={isScreenMedia ? "Open watch link" : "Open tracker"}
                        >
                          <ExternalLink size={14} /> Open source
                        </a>
                      )}
                    </div>
                    <details className="update-delivery-info">
                      <summary>Delivery details</summary>
                      <p>
                        {telegram.label}. Last tracker check:{" "}
                        {item.last_checked_at ? relativeTime(item.last_checked_at) : "not recorded"}
                        .
                      </p>
                    </details>
                  </div>

                  <div className="update-delta">
                    {isCaughtUp ? (
                      <>
                        <strong>
                          <Check size={16} />
                        </strong>
                        <span>Caught up</span>
                      </>
                    ) : (
                      <>
                        <strong>+{formatProgress(unread)}</strong>
                        <span>{progressUnit(item.media_type)}</span>
                      </>
                    )}
                  </div>
                </article>
              );
            })
          ) : hasEmptyLibrary ? (
            <div className="state-panel state-compact">
              <BellOff size={24} />
              <h2>No stories yet.</h2>
              <p>
                Your library is empty, so there are no trackers to check yet. Add a Manhwa or
                Donghua with a tracker URL to get release updates here.
              </p>
              <Link className="btn-primary" href="/library">
                Go to Library
              </Link>
            </div>
          ) : hasNoTrackedTitles ? (
            <div className="state-panel state-compact">
              <BellOff size={24} />
              <h2>Nothing tracked yet.</h2>
              <p>
                Add a tracker URL to an active Manhwa or Donghua entry in your library and new
                releases will appear here.
              </p>
              <Link className="btn-secondary" href="/library">
                Manage Library
              </Link>
            </div>
          ) : (
            <div className="state-panel state-compact">
              <Check size={24} />
              <h2>Inbox zero.</h2>
              <p>
                You’re caught up to your latest known releases. New chapters and episodes will
                appear here.
              </p>
            </div>
          )}
        </section>

        <aside className="tracker-attention">
          <span>Tracker health</span>
          <h3>
            {errors.length
              ? `${errors.length} ${errors.length === 1 ? "tracker needs" : "trackers need"} review`
              : hasNoTrackedTitles
                ? "No active trackers"
                : "All trackers healthy"}
          </h3>
          <p>
            {hasNoTrackedTitles
              ? "Add a tracker URL to start monitoring releases."
              : "Your logged progress stays safe, even when a tracker needs attention."}
          </p>
          <div>
            {errors.length ? (
              errors.map((item) => (
                <button
                  key={item._id}
                  onClick={() => openModal(item)}
                  className="tracker-error-btn"
                  title="Click to edit entry"
                >
                  <AlertTriangle size={15} />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.last_scrape_error || "Tracker request failed"}</small>
                  </span>
                </button>
              ))
            ) : (
              <div className="tracker-healthy">
                {hasNoTrackedTitles ? <BellOff size={16} /> : <Check size={16} />}
                {hasNoTrackedTitles ? " No active trackers configured" : " No tracker errors"}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
