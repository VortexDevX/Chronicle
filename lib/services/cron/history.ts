import { logInternalError } from "@/lib/log";
import { CRON_HISTORY_RETENTION_SECONDS, CronHistory } from "@/lib/models";
import type { MediaTypeSupported } from "@/lib/trackerScraper";

export type CronMediaType = MediaTypeSupported;

export type ChapterUpdate = {
  media_id: string;
  title: string;
  latest: number;
  current: number;
  tracker_url: string;
  media_type: CronMediaType;
};

export type DeliveryState =
  "not_needed" | "disabled" | "unavailable" | "sent" | "partial" | "failed" | "deferred";

export type UserScanStats = {
  selected: number;
  started: number;
  checked: number;
  scanned: number;
  trackerFailures: number;
  deadlineDeferred: number;
};

export type CronHistoryErrorEntry = {
  title: string;
  message: string;
  media_type: CronMediaType;
};

export type SaveCronHistoryParams = {
  userIds: string[];
  runStartedAt: number;
  durationMs: number;
  scanStatsByUser: Map<string, UserScanStats>;
  foundUpdatesByUser: Map<string, ChapterUpdate[]>;
  errorsByUser: Map<string, CronHistoryErrorEntry[]>;
  telegramDeliveryByUser: Map<string, DeliveryState>;
  pushDeliveryByUser: Map<string, DeliveryState>;
};

const ISSUE_DELIVERY_STATES = new Set<DeliveryState>([
  "unavailable",
  "partial",
  "failed",
  "deferred",
]);

/** Persist per-user cron run summaries via a single bulkWrite without failing the cron response on error. */
export async function saveCronHistory({
  userIds,
  runStartedAt,
  durationMs,
  scanStatsByUser,
  foundUpdatesByUser,
  errorsByUser,
  telegramDeliveryByUser,
  pushDeliveryByUser,
}: SaveCronHistoryParams): Promise<void> {
  const completedAt = new Date();
  const documents = userIds.flatMap((uid) => {
    const stats = scanStatsByUser.get(uid);
    if (!stats || stats.selected === 0) return [];

    const updates = foundUpdatesByUser.get(uid) || [];
    const errors = errorsByUser.get(uid) || [];
    const telegramDelivery = telegramDeliveryByUser.get(uid) || "not_needed";
    const pushDelivery = pushDeliveryByUser.get(uid) || "not_needed";
    const deferred = Math.max(0, stats.selected - stats.scanned);
    const partial =
      deferred > 0 ||
      stats.trackerFailures > 0 ||
      ISSUE_DELIVERY_STATES.has(telegramDelivery) ||
      ISSUE_DELIVERY_STATES.has(pushDelivery);

    return [
      {
        user_id: uid,
        started_at: new Date(runStartedAt),
        completed_at: completedAt,
        expires_at: new Date(completedAt.getTime() + CRON_HISTORY_RETENTION_SECONDS * 1000),
        status: partial ? "partial" : "success",
        selected: stats.selected,
        checked: stats.checked,
        updates_found: updates.length,
        tracker_failures: stats.trackerFailures,
        deferred,
        duration_ms: durationMs,
        telegram_delivery: telegramDelivery,
        push_delivery: pushDelivery,
        updates: updates.slice(0, 20).map((update) => ({
          media_id: update.media_id,
          title: update.title.slice(0, 200),
          media_type: update.media_type,
          current: update.current,
          latest: update.latest,
        })),
        tracker_errors: errors.slice(0, 10).map((error) => ({
          title: error.title.slice(0, 200),
          message: error.message.slice(0, 300),
          media_type: error.media_type,
        })),
      },
    ];
  });

  if (documents.length === 0) return;

  try {
    await CronHistory.bulkWrite(
      documents.map((document) => ({ insertOne: { document } })),
      { ordered: false, timeoutMS: 1_500 },
    );
  } catch (err) {
    logInternalError("cron_history_write_error", err, {
      route: "cron/checkChapters",
      users: documents.length,
    });
  }
}
