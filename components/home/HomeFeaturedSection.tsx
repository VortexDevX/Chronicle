"use client";

import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  FastForward,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Shuffle,
} from "lucide-react";
import { MediaArtwork } from "@/components/MediaArtwork";
import { EditorialArt } from "@/components/illustrations/EditorialArt";
import type { MediaItem } from "@/types/media";
import { formatProgress } from "@/utils/progress";

type FeaturedProgressSummary = {
  label: string;
  knownTotal: boolean;
  percent: number | null;
  availability: string;
  next: number;
  unread: number;
};

interface HomeFeaturedSectionProps {
  featured: MediaItem | null;
  progress: FeaturedProgressSummary | null;
  currentHeroProgress: number;
  latest: number;
  pendingId: string | null;
  heroTicked: boolean;
  rotationPaused: boolean;
  featureLoading: boolean;
  featureError: string;
  styles: Record<string, string>;
  onOpenDetails: (media: MediaItem) => void;
  onLogNext: (media: MediaItem) => void;
  onCatchUp: (media: MediaItem, target: number) => void;
  onToggleRotation: () => void;
  onChangeFeatured: () => void;
  onOpenAddModal: () => void;
}

function shortUnit(mediaType: string) {
  return mediaType === "Anime" || mediaType === "Donghua" ? "Ep" : "Ch";
}

/** Featured continue-reading spotlight card (or empty-library onboarding hero). */
export function HomeFeaturedSection({
  featured,
  progress,
  currentHeroProgress,
  latest,
  pendingId,
  heroTicked,
  rotationPaused,
  featureLoading,
  featureError,
  styles,
  onOpenDetails,
  onLogNext,
  onCatchUp,
  onToggleRotation,
  onChangeFeatured,
  onOpenAddModal,
}: HomeFeaturedSectionProps) {
  if (!featured || !progress) {
    return (
      <section className={styles.welcome} data-motion-reveal>
        <div className={styles.welcomeBody}>
          <div>
            <h2>
              Make room for
              <br />
              <em>a new story.</em>
            </h2>
            <p>Add a title you’re watching or reading. It’ll appear here with your progress.</p>
            <button className="btn-primary" onClick={onOpenAddModal}>
              <Plus size={17} /> Add an active story
            </button>
          </div>
          <div className={styles.welcomeArt}>
            <div className="theme-art-light">
              <EditorialArt motif="desk" tone="light" variant="welcome" />
            </div>
            <div className="theme-art-dark">
              <EditorialArt motif="desk" tone="dark" variant="welcome" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isCaughtUpToTracked = featured.latest_remote_progress != null && progress.unread === 0;
  const canLogNext = progress.next > currentHeroProgress;

  return (
    <section
      className={`${styles.feature} home-hero`}
      aria-label="Featured story"
      data-motion-reveal
      onFocusCapture={(event) => {
        if (
          !(event.target as HTMLElement).closest(".feature-rotation-controls") &&
          !rotationPaused
        ) {
          onToggleRotation();
        }
      }}
      onPointerDown={(event) => {
        if (
          !(event.target as HTMLElement).closest(".feature-rotation-controls") &&
          !rotationPaused
        ) {
          onToggleRotation();
        }
      }}
    >
      <div className={styles.sectionIndex}>
        <span>Continue the story</span>
        <span className={styles.format}>{featured.media_type}</span>
      </div>
      <div className={styles.featurePage} key={featured._id}>
        <button
          className={styles.cover}
          onClick={() => onOpenDetails(featured)}
          aria-label={`View details for ${featured.title}`}
        >
          <MediaArtwork media={featured} priority />
        </button>
        <div className={`${styles.featureCopy} current-volume-copy`}>
          <span className={styles.storyStatus}>
            {featured.status}
            {featured.rating ? ` · ★ ${featured.rating}/10` : ""}
          </span>
          <h2>
            <button onClick={() => onOpenDetails(featured)}>{featured.title}</button>
          </h2>
          <div className={`${styles.progress} hero-progress`}>
            <strong className={`progress-current-val ${heroTicked ? "is-ticked" : ""}`}>
              {progress.label}
            </strong>
            {progress.knownTotal && (
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-label={`Progress for ${featured.title}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.percent ?? 0}
                aria-valuetext={progress.label}
              >
                <i style={{ width: `${progress.percent}%` }} />
              </div>
            )}
            {(!progress.knownTotal || featured.latest_remote_progress != null) && (
              <p>{progress.availability}</p>
            )}
          </div>
          {featured.hosted_novel_slug && (
            <Link
              className={styles.readLink}
              href={`/read/${featured.hosted_novel_slug}/${Math.max(1, Math.min(featured.progress_total || 1, Math.floor(featured.progress_current || 1)))}`}
            >
              <BookOpen size={16} /> Continue reading <ArrowRight size={15} />
            </Link>
          )}
          <div className={styles.featureActions}>
            <button
              className={`hero-primary home-save ${heroTicked ? "is-saved" : ""}`}
              data-manual={isCaughtUpToTracked ? "true" : undefined}
              onClick={() => onLogNext(featured)}
              disabled={!!pendingId || !canLogNext}
              title={
                isCaughtUpToTracked
                  ? "No newer tracked release yet. Click to log manually."
                  : undefined
              }
            >
              {pendingId === featured._id ? (
                <span className="spinner" />
              ) : heroTicked ? (
                <Check size={17} />
              ) : (
                <Plus size={17} />
              )}
              <span>
                Log {shortUnit(featured.media_type)} {formatProgress(progress.next)}
                {isCaughtUpToTracked ? " manually" : ""}
              </span>
            </button>
            <button
              className={styles.detailsButton}
              onClick={() => onOpenDetails(featured)}
              aria-label={`More about ${featured.title}`}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
          {isCaughtUpToTracked && canLogNext && (
            <p className={styles.manualNote}>Manual shortcut — no newer tracked release yet.</p>
          )}
          {progress.unread > 1 && (
            <button
              className={styles.catchUp}
              onClick={() => onCatchUp(featured, latest)}
              disabled={!!pendingId}
            >
              <FastForward size={14} /> Catch up to {formatProgress(latest)}
            </button>
          )}
        </div>
      </div>
      <div
        className={`${styles.rotation} feature-rotation-controls`}
        role="group"
        aria-label="Featured story rotation"
      >
        <span>{rotationPaused ? "Rotation paused" : "A new pick every 30 seconds"}</span>
        <button
          onClick={onToggleRotation}
          aria-label={rotationPaused ? "Resume featured rotation" : "Pause featured rotation"}
        >
          {rotationPaused ? <Play size={15} /> : <Pause size={15} />}
        </button>
        <button
          onClick={onChangeFeatured}
          disabled={!!pendingId || featureLoading}
          aria-label="Another random story"
        >
          {featureLoading ? <span className="spinner" /> : <Shuffle size={17} />}
        </button>
      </div>
      {featureError && (
        <p className="story-save-error" role="status">
          {featureError}
        </p>
      )}
    </section>
  );
}
