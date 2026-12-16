"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, Layers3, Plus, RefreshCw } from "lucide-react";
import { useFeedback } from "@/components/FeedbackProvider";
import { HomeFeaturedSection } from "@/components/home/HomeFeaturedSection";
import { HomeReadingAside } from "@/components/home/HomeReadingAside";
import { MediaArtwork } from "@/components/MediaArtwork";
import { PageLoader } from "@/components/PageLoader";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import { useMediaStore } from "@/store/mediaStore";
import type { HomePayload, MediaItem } from "@/types/media";
import { formatProgress, progressSummary } from "@/utils/progress";
import styles from "./page.module.css";

function progressUnit(mediaType: string) {
  return mediaType === "Anime" || mediaType === "Donghua" ? "episode" : "chapter";
}

export default function HomePage() {
  const setActiveRoute = useMediaStore((state) => state.setActiveRoute);
  const openModal = useMediaStore((state) => state.openModal);
  const openDetails = useMediaStore((state) => state.openDetails);
  const mediaRev = useMediaStore((state) => state.mediaRev);
  const patchMediaItem = useMediaStore((state) => state.patchMediaItem);
  const restoreMediaSnapshot = useMediaStore((state) => state.restoreMediaSnapshot);
  const panelOpen = useMediaStore(
    (state) => state.modalOpen || state.settingsOpen || !!state.detailsMedia,
  );
  const { toast, confirm } = useFeedback();
  const [payload, setPayload] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [heroOptimisticProgress, setHeroOptimisticProgress] = useState<{
    id: string;
    value: number;
  } | null>(null);
  const [heroTickedId, setHeroTickedId] = useState<string | null>(null);
  const tickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [featured, setFeatured] = useState<MediaItem | null>(null);
  const [featureLoading, setFeatureLoading] = useState(false);
  const [featureError, setFeatureError] = useState("");
  const [rotationCycle, setRotationCycle] = useState(0);
  const featureRequest = useRef<AbortController | null>(null);
  const [rotationPaused, setRotationPaused] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const heroTicked = heroTickedId === featured?._id;

  const changeFeatured = useCallback(async () => {
    featureRequest.current?.abort();
    const controller = new AbortController();
    featureRequest.current = controller;
    setFeatureLoading(true);
    setFeatureError("");
    try {
      const query = featured ? `?exclude=${encodeURIComponent(featured._id)}` : "";
      const data = await apiRequest<{ featured: MediaItem | null }>(`/api/home/featured${query}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setFeatured(data.featured);
    } catch (err) {
      if (!controller.signal.aborted)
        setFeatureError(getErrorMessage(err, "Could not load another story. Try again."));
    } finally {
      if (featureRequest.current === controller) {
        featureRequest.current = null;
        setFeatureLoading(false);
        setRotationCycle((cycle) => cycle + 1);
      }
    }
  }, [featured]);

  useEffect(() => {
    const visibilityChanged = () => setPageVisible(!document.hidden);
    visibilityChanged();
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => document.removeEventListener("visibilitychange", visibilityChanged);
  }, []);

  useEffect(() => {
    if (!featured || rotationPaused || pendingId || panelOpen || !pageVisible) return;
    if (featureLoading) return;
    const timer = window.setTimeout(() => {
      void changeFeatured();
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [
    featured,
    changeFeatured,
    rotationCycle,
    featureLoading,
    rotationPaused,
    pendingId,
    panelOpen,
    pageVisible,
  ]);

  useEffect(() => {
    if (rotationPaused || pendingId || panelOpen || !pageVisible) featureRequest.current?.abort();
  }, [rotationPaused, pendingId, panelOpen, pageVisible]);

  useEffect(
    () => () => {
      if (tickTimer.current) clearTimeout(tickTimer.current);
      const request = featureRequest.current;
      featureRequest.current = null;
      request?.abort();
    },
    [],
  );

  const loadHome = useCallback(async () => {
    featureRequest.current?.abort();
    setError("");
    try {
      const data = await apiRequest<HomePayload>("/api/home", {
        cache: "no-store",
      });
      setPayload(data);
      setFeatured(data.featured);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load Home"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setActiveRoute("home");
    loadHome();
  }, [loadHome, setActiveRoute, mediaRev]);

  useEffect(() => {
    if (
      heroOptimisticProgress &&
      featured?._id === heroOptimisticProgress.id &&
      featured.progress_current >= heroOptimisticProgress.value
    ) {
      setHeroOptimisticProgress(null);
    }
  }, [featured, heroOptimisticProgress]);

  const triggerHeroTick = (id: string) => {
    setHeroTickedId(id);
    if (tickTimer.current) clearTimeout(tickTimer.current);
    tickTimer.current = setTimeout(() => setHeroTickedId(null), 320);
  };

  const applyHomeMediaPatch = (id: string, patch: Partial<MediaItem>) => {
    setFeatured((curr) => (curr && curr._id === id ? { ...curr, ...patch } : curr));
    setPayload((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        featured:
          curr.featured && curr.featured._id === id
            ? { ...curr.featured, ...patch }
            : curr.featured,
        continue_items: curr.continue_items.map((item) =>
          item._id === id ? { ...item, ...patch } : item,
        ),
        upcoming_releases: curr.upcoming_releases?.map((item) =>
          item._id === id ? { ...item, ...patch } : item,
        ),
        updates: curr.updates
          .map((item) => {
            if (item._id !== id) return item;
            const merged = { ...item, ...patch };
            const remote = merged.latest_remote_progress ?? 0;
            const unreadDelta = Math.max(
              0,
              Math.round((remote - merged.progress_current) * 1000) / 1000,
            );
            return { ...merged, unread_delta: unreadDelta };
          })
          .filter((item) => item.unread_delta > 0),
      };
    });
    patchMediaItem(id, patch);
  };

  const logNext = async (media: MediaItem, propagateError = false) => {
    if (pendingId) {
      if (propagateError) throw new Error("Another progress update is still saving. Try again.");
      return;
    }
    const isFeatured = media._id === featured?._id;
    const currentVal =
      isFeatured && heroOptimisticProgress?.id === media._id
        ? heroOptimisticProgress.value
        : media.progress_current;
    const incremented = Math.round((currentVal + 1) * 1000) / 1000;
    const nextProgress =
      media.progress_total > 0 ? Math.min(media.progress_total, incremented) : incremented;
    if (nextProgress === currentVal) {
      toast(`${media.title} is already complete`, "info");
      return;
    }

    const prevFeatured = featured;
    const prevPayload = payload;
    const storeState = useMediaStore.getState();
    const storeSnapshot = {
      media: storeState.media,
      total: storeState.total,
      detailsMedia: storeState.detailsMedia,
    };

    if (isFeatured) {
      setHeroOptimisticProgress({ id: media._id, value: nextProgress });
    }
    applyHomeMediaPatch(media._id, { progress_current: nextProgress });

    setPendingId(media._id);
    try {
      const updated = await apiRequest<MediaItem>(`/api/media?id=${media._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progress_current: nextProgress }),
      });
      if (isFeatured) triggerHeroTick(media._id);
      applyHomeMediaPatch(media._id, updated);
    } catch (err) {
      setFeatured(prevFeatured);
      setPayload(prevPayload);
      setHeroOptimisticProgress(null);
      restoreMediaSnapshot(storeSnapshot);
      toast(getErrorMessage(err, "Progress update failed"), "error");
      if (propagateError) throw err;
    } finally {
      setPendingId(null);
    }
  };

  const catchUp = async (media: MediaItem, targetProgress: number) => {
    if (pendingId) return;
    const approved = await confirm({
      title: `Catch up ${media.title}?`,
      message: `Advance progress from ${media.progress_current} to ${targetProgress} ${progressUnit(media.media_type)}s?`,
      confirmLabel: `Catch up to ${targetProgress}`,
    });
    if (!approved) return;

    const prevFeatured = featured;
    const prevPayload = payload;
    const storeState = useMediaStore.getState();
    const storeSnapshot = {
      media: storeState.media,
      total: storeState.total,
      detailsMedia: storeState.detailsMedia,
    };

    const isFeatured = media._id === featured?._id;
    if (isFeatured) {
      setHeroOptimisticProgress({ id: media._id, value: targetProgress });
    }
    applyHomeMediaPatch(media._id, { progress_current: targetProgress });

    setPendingId(media._id);
    try {
      const updated = await apiRequest<MediaItem>(`/api/media?id=${media._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progress_current: targetProgress }),
      });
      if (isFeatured) triggerHeroTick(media._id);
      applyHomeMediaPatch(media._id, updated);
      toast(`Caught up ${media.title} to ${targetProgress}`, "success");
    } catch (err) {
      setFeatured(prevFeatured);
      setPayload(prevPayload);
      setHeroOptimisticProgress(null);
      restoreMediaSnapshot(storeSnapshot);
      toast(getErrorMessage(err, "Catch up failed"), "error");
    } finally {
      setPendingId(null);
    }
  };

  if (loading && !payload) {
    return <PageLoader label="Building your Home" detail="Finding what moved" compact />;
  }

  if (error && !payload) {
    return (
      <section className="state-panel state-error">
        <RefreshCw size={24} />
        <h2>Home could not load.</h2>
        <p>{error}</p>
        <button
          className="btn-primary"
          onClick={() => {
            setLoading(true);
            loadHome();
          }}
        >
          Try again
        </button>
      </section>
    );
  }

  const currentHeroProgress = featured
    ? heroOptimisticProgress?.id === featured._id
      ? heroOptimisticProgress.value
      : featured.progress_current
    : 0;
  const latest = featured?.latest_remote_progress ?? currentHeroProgress;
  const progress = featured ? progressSummary(featured, currentHeroProgress) : null;

  return (
    <div className={`${styles.journal} home-view`}>
      <header className={styles.header} data-motion-reveal>
        <div>
          <h2>
            Your next chapter<span>.</span>
          </h2>
          <p>Pick up where you left off and see what’s been released.</p>
        </div>
        <Link href="/library" className={styles.textLink}>
          Browse your library <ArrowRight size={17} />
        </Link>
      </header>
      {error || payload?.partial_failures?.length ? (
        <div className="partial-notice" role="status">
          <RefreshCw size={15} />
          <span>
            {error || `Temporarily unavailable: ${payload?.partial_failures?.join(", ")}.`}
          </span>
          <button onClick={loadHome}>Retry</button>
        </div>
      ) : null}
      <div className={styles.spread}>
        <div className={styles.mainColumn}>
          <HomeFeaturedSection
            featured={featured}
            progress={progress}
            currentHeroProgress={currentHeroProgress}
            latest={latest}
            pendingId={pendingId}
            heroTicked={heroTicked}
            rotationPaused={rotationPaused}
            featureLoading={featureLoading}
            featureError={featureError}
            styles={styles}
            onOpenDetails={openDetails}
            onLogNext={logNext}
            onCatchUp={catchUp}
            onToggleRotation={() => setRotationPaused((paused) => !paused)}
            onChangeFeatured={() => {
              void changeFeatured();
            }}
            onOpenAddModal={() => openModal(null)}
          />
          <section className={styles.queue} aria-labelledby="queue-title" data-motion-reveal>
            <div className={styles.heading}>
              <h2 id="queue-title">Back to your stories</h2>
              <span className={styles.caption}>By last activity</span>
            </div>
            {payload?.continue_items.length ? (
              <ol className={styles.queueList}>
                {payload.continue_items.map((media, index) => {
                  const itemProgress = progressSummary(media);
                  return (
                    <li key={media._id} className={`${styles.queueItem} queue-row`}>
                      <button
                        className={styles.queueCover}
                        onClick={() => openDetails(media)}
                        aria-label={`View details for ${media.title}`}
                      >
                        <MediaArtwork media={media} priority={index < 2} />
                      </button>
                      <div className={`${styles.queueCopy} queue-copy`}>
                        <span>{media.media_type}</span>
                        <h3>
                          <button onClick={() => openDetails(media)}>{media.title}</button>
                        </h3>
                        <p>{itemProgress.label}</p>
                        {itemProgress.unread > 0 && (
                          <small>
                            {formatProgress(itemProgress.unread)} {itemProgress.unit} unread
                          </small>
                        )}
                      </div>
                      <button
                        className={`${styles.queueLog} queue-log`}
                        onClick={() => logNext(media)}
                        disabled={!!pendingId || itemProgress.next <= media.progress_current}
                        aria-label={`Log next for ${media.title}`}
                        title={`Log ${itemProgress.shortUnit} ${formatProgress(itemProgress.next)}`}
                      >
                        {pendingId === media._id ? (
                          <span className="spinner" />
                        ) : (
                          <Plus size={16} />
                        )}
                        <span>Next</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className={styles.queueEmpty}>
                <BookOpen size={24} />
                <p>No active stories yet.</p>
                <Link href="/library">
                  Open Library <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </section>
          <nav
            className={styles.destinations}
            aria-label="Explore your story space"
            data-motion-reveal
          >
            <Link href="/novels">
              <BookOpen size={22} />
              <strong>Browse light novels</strong>
              <ArrowRight size={18} />
            </Link>
            <Link href="/shelves">
              <Layers3 size={22} />
              <strong>Open shelves</strong>
              <ArrowRight size={18} />
            </Link>
          </nav>
        </div>
        <HomeReadingAside payload={payload} styles={styles} />
      </div>
    </div>
  );
}
