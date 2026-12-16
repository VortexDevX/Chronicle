import { MediaItem } from "@/lib/models";
import { runBoundedQueue } from "@/lib/services/cron/boundedQueue";
import type {
  ChapterUpdate,
  CronHistoryErrorEntry,
  CronMediaType,
  UserScanStats,
} from "@/lib/services/cron/history";
import {
  getNotificationBaseline,
  shouldNotifyProgress,
} from "@/lib/services/cron/notificationState";
import type { NotificationError } from "@/lib/services/cron/notifications";
import { getErrorMessage, isTransientScrapeError, scrapeTrackerUrl } from "@/lib/trackerScraper";

const DEFAULT_CRON_CONCURRENCY = 6;
const MAX_CRON_CONCURRENCY = 8;
const DEFAULT_CRON_SCRAPE_RETRIES = 2;
const MAX_CRON_SCRAPE_RETRIES = 2;
const SCRAPE_BULK_WRITE_BATCH_SIZE = 25;
const HOST_COOLDOWN_MS = 10 * 60 * 1000;

const hostCooldownUntil = new Map<string, number>();

export type CronScanEntry = {
  _id: unknown;
  user_id: unknown;
  title?: string;
  media_type: string;
  progress_current?: number;
  tracker_url?: string | null;
  latest_remote_progress?: number | null;
  last_notified_progress?: number | null;
  last_push_notified_progress?: number | null;
};

type MediaScrapeUpdateOp = {
  updateOne: {
    filter: { _id: unknown };
    update: Record<string, unknown>;
  };
};

function getHostFromUrl(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

function shouldCooldownHost(message: string): boolean {
  const normalized = message.toLowerCase();
  if (
    normalized.includes("http 404") ||
    normalized.includes("no chapter numbers found") ||
    normalized.includes("no episode numbers found") ||
    normalized.includes("blocked host") ||
    normalized.includes("blocked ip") ||
    normalized.includes("blocked resolved ip") ||
    normalized.includes("unsupported protocol") ||
    normalized.includes("invalid outbound url") ||
    normalized.includes("response body exceeded") ||
    normalized.includes("too many redirects") ||
    normalized.includes("scrape cancelled by caller")
  ) {
    return false;
  }

  return (
    normalized.includes("http 403") ||
    normalized.includes("403 forbidden") ||
    normalized.includes("cloudflare") ||
    normalized.includes("http 429") ||
    /http 5\d\d/.test(normalized) ||
    normalized.includes("fetch timeout") ||
    normalized.includes("timed out") ||
    normalized.includes("fetch_retry_failed") ||
    normalized.includes("fetch failed") ||
    normalized.includes("upstream_fetch_failed") ||
    normalized.includes("econnrefused") ||
    normalized.includes("econnreset") ||
    normalized.includes("etimedout") ||
    normalized.includes("enotfound") ||
    normalized.includes("eai_again") ||
    normalized.includes("socket hang up") ||
    normalized.includes("network")
  );
}

function getCronConcurrency(): number {
  const raw = Number(process.env.CRON_CHECK_CONCURRENCY || "");
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_CRON_CONCURRENCY;
  return Math.min(MAX_CRON_CONCURRENCY, Math.floor(raw));
}

function getCronScrapeRetries(): number {
  const raw = Number(process.env.CRON_SCRAPE_RETRIES || "");
  if (!Number.isFinite(raw) || raw < 0) return DEFAULT_CRON_SCRAPE_RETRIES;
  return Math.min(MAX_CRON_SCRAPE_RETRIES, Math.floor(raw));
}

function setUnreadUpdate(
  unreadByUser: Map<string, ChapterUpdate[]>,
  uid: string,
  update: ChapterUpdate,
): void {
  const unread = unreadByUser.get(uid) || [];
  const existingIndex = unread.findIndex((candidate) => candidate.media_id === update.media_id);

  if (existingIndex === -1) unread.push(update);
  else unread[existingIndex] = update;

  unreadByUser.set(uid, unread);
}

/** Run bounded tracker scraping, batch DB updates, and collect updates and errors per user. */
export async function runTrackerScan({
  selectedEntries,
  scanStatsByUser,
  signal,
}: {
  selectedEntries: CronScanEntry[];
  scanStatsByUser: Map<string, UserScanStats>;
  signal: AbortSignal;
}) {
  const updatesByUser = new Map<string, ChapterUpdate[]>();
  const pushUpdatesByUser = new Map<string, ChapterUpdate[]>();
  const foundUpdatesByUser = new Map<string, ChapterUpdate[]>();
  const unreadByUser = new Map<string, ChapterUpdate[]>();
  const errorsByUser = new Map<string, NotificationError[]>();
  const historyErrorsByUser = new Map<string, CronHistoryErrorEntry[]>();

  let totalChecked = 0;
  let totalStarted = 0;
  let totalFinished = 0;
  let deadlineDeferred = 0;

  const pendingMediaUpdates: MediaScrapeUpdateOp[] = [];
  let flushChain: Promise<void> = Promise.resolve();

  const flushMediaUpdates = async (force = false): Promise<void> => {
    if (!force && pendingMediaUpdates.length < SCRAPE_BULK_WRITE_BATCH_SIZE) {
      return;
    }
    const batch = pendingMediaUpdates.splice(0, pendingMediaUpdates.length);
    if (batch.length === 0) {
      if (force) await flushChain;
      return;
    }

    const runBatch = flushChain.then(async () => {
      await MediaItem.bulkWrite(batch, { ordered: false });
    });
    flushChain = runBatch.catch(() => undefined);
    await runBatch;
  };

  await runBoundedQueue(
    selectedEntries,
    getCronConcurrency(),
    async (entry) => {
      totalStarted += 1;
      const uid = String(entry.user_id);
      const userStats = scanStatsByUser.get(uid);
      if (userStats) userStats.started += 1;
      const mediaType = entry.media_type as CronMediaType;
      const trackerUrl = String(entry.tracker_url || "");
      const current = Number(entry.progress_current || 0);
      const notificationBaseline = getNotificationBaseline({
        progressCurrent: current,
        latestRemoteProgress: entry.latest_remote_progress as number | null,
        lastNotifiedProgress: entry.last_notified_progress as number | null,
      });
      const pushNotificationBaseline = getNotificationBaseline({
        progressCurrent: current,
        latestRemoteProgress: entry.latest_remote_progress as number | null,
        lastNotifiedProgress: entry.last_push_notified_progress as number | null,
      });
      const storedLatest = Number(entry.latest_remote_progress);
      if (Number.isFinite(storedLatest) && storedLatest > current) {
        setUnreadUpdate(unreadByUser, uid, {
          media_id: String(entry._id),
          title: entry.title as string,
          latest: storedLatest,
          current,
          tracker_url: trackerUrl,
          media_type: mediaType,
        });
      }
      const host = getHostFromUrl(trackerUrl);
      const cooldownUntil = host ? hostCooldownUntil.get(host) || 0 : 0;

      try {
        if (cooldownUntil > Date.now()) {
          throw new Error(
            `Host cooldown active for ${host} (${Math.ceil((cooldownUntil - Date.now()) / 1000)}s remaining)`,
          );
        }

        const latest = await scrapeTrackerUrl(trackerUrl, mediaType, {
          signal,
          retryAttempts: getCronScrapeRetries(),
        });

        totalChecked += 1;
        if (userStats) userStats.checked += 1;

        pendingMediaUpdates.push({
          updateOne: {
            filter: { _id: entry._id },
            update: {
              $set: {
                last_attempted_at: new Date(),
                last_checked_at: new Date(),
                last_scrape_status: "ok",
                last_scrape_error: null,
                ...(latest !== null && latest >= current ? { latest_remote_progress: latest } : {}),
              },
              $max: {
                last_notified_progress: notificationBaseline,
                last_push_notified_progress: pushNotificationBaseline,
              },
            },
          },
        });
        totalFinished += 1;
        if (userStats) userStats.scanned += 1;

        if (latest !== null && latest > current) {
          const update: ChapterUpdate = {
            media_id: String(entry._id),
            title: entry.title as string,
            latest,
            current,
            tracker_url: trackerUrl,
            media_type: mediaType,
          };
          setUnreadUpdate(unreadByUser, uid, update);
          setUnreadUpdate(foundUpdatesByUser, uid, update);

          if (shouldNotifyProgress(latest, notificationBaseline)) {
            const updates = updatesByUser.get(uid) || [];
            updates.push(update);
            updatesByUser.set(uid, updates);
          }
          if (shouldNotifyProgress(latest, pushNotificationBaseline)) {
            const pushUpdates = pushUpdatesByUser.get(uid) || [];
            pushUpdates.push(update);
            pushUpdatesByUser.set(uid, pushUpdates);
          }
        }
      } catch (err) {
        if (signal.aborted) {
          deadlineDeferred += 1;
          if (userStats) userStats.deadlineDeferred += 1;
          pendingMediaUpdates.push({
            updateOne: {
              filter: { _id: entry._id },
              update: { $set: { last_attempted_at: new Date() } },
            },
          });
        } else {
          const message = getErrorMessage(err);
          const transient = isTransientScrapeError(err);
          const historyErrors = historyErrorsByUser.get(uid) || [];
          historyErrors.push({
            title: entry.title as string,
            message,
            media_type: mediaType,
          });
          historyErrorsByUser.set(uid, historyErrors);

          if (host && shouldCooldownHost(message)) {
            hostCooldownUntil.set(host, Date.now() + HOST_COOLDOWN_MS);
          }
          pendingMediaUpdates.push({
            updateOne: {
              filter: { _id: entry._id },
              update: {
                $set: {
                  last_attempted_at: new Date(),
                  last_checked_at: new Date(),
                  last_scrape_status: "error",
                  last_scrape_error: message.slice(0, 500),
                },
              },
            },
          });
          totalFinished += 1;
          if (userStats) {
            userStats.scanned += 1;
            userStats.trackerFailures += 1;
          }
          if (!transient) {
            const errors = errorsByUser.get(uid) || [];
            errors.push({ title: entry.title as string, message });
            errorsByUser.set(uid, errors);
          }
        }
      }

      if (pendingMediaUpdates.length >= SCRAPE_BULK_WRITE_BATCH_SIZE) {
        await flushMediaUpdates();
      }
    },
    { signal },
  );

  await flushMediaUpdates(true);

  return {
    updatesByUser,
    pushUpdatesByUser,
    foundUpdatesByUser,
    unreadByUser,
    errorsByUser,
    historyErrorsByUser,
    totalChecked,
    totalStarted,
    totalFinished,
    deadlineDeferred,
  };
}
