import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { MediaItem, PushDevice, User } from "@/lib/models";
import { isAndroidPushConfigured } from "@/lib/push";
import { jsonError, jsonOk } from "@/lib/http";
import { logInfo, logInternalError } from "@/lib/log";
import {
  saveCronHistory,
  type DeliveryState,
  type UserScanStats,
} from "@/lib/services/cron/history";
import {
  dispatchAndroidPushNotifications,
  dispatchTelegramNotifications,
  type CronUserRecord,
} from "@/lib/services/cron/notifications";
import { runTrackerScan, type CronScanEntry } from "@/lib/services/cron/scan";

export const maxDuration = 60;

const MAX_USERS = 50;
const MAX_ENTRIES_PER_RUN = 200;
const DEFAULT_CRON_TIME_BUDGET_MS = 50_000;
const MIN_CRON_TIME_BUDGET_MS = 10_000;
const MAX_CRON_TIME_BUDGET_MS = 55_000;
const NOTIFICATION_RESERVE_MS = 6_000;
const CRON_DB_QUERY_TIMEOUT_MS = 5_000;

function timingSafeBearerMatch(authHeader: string | null, secret: string): boolean {
  if (!authHeader) return false;
  const expected = `Bearer ${secret}`;
  const providedDigest = crypto.createHash("sha256").update(authHeader).digest();
  const expectedDigest = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function getCronTimeBudgetMs(): number {
  const raw = Number(process.env.CRON_TIME_BUDGET_MS || "");
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_CRON_TIME_BUDGET_MS;
  return Math.min(MAX_CRON_TIME_BUDGET_MS, Math.max(MIN_CRON_TIME_BUDGET_MS, Math.floor(raw)));
}

/** Execute scheduled tracker scans within budget and dispatch release alerts. */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret && process.env.NODE_ENV === "production") {
    return jsonError("CRON_SECRET_MISSING", "Cron endpoint is not configured", 500);
  }
  if (cronSecret && !timingSafeBearerMatch(authHeader, cronSecret)) {
    return jsonError("UNAUTHORIZED", "Unauthorized", 401);
  }

  const runStartedAt = Date.now();
  const timeBudgetMs = getCronTimeBudgetMs();
  const scanBudgetMs = Math.max(1_000, timeBudgetMs - NOTIFICATION_RESERVE_MS);
  const requestDeadline = new AbortController();
  const scanDeadline = new AbortController();
  const requestTimer = setTimeout(() => {
    requestDeadline.abort();
    scanDeadline.abort();
  }, timeBudgetMs);
  const scanTimer = setTimeout(() => scanDeadline.abort(), scanBudgetMs);

  try {
    logInfo("cron_check_chapters_start", {
      at: new Date().toISOString(),
      user_agent: req.headers.get("user-agent") || "",
      request_id: req.headers.get("x-vercel-id") || "",
      time_budget_ms: timeBudgetMs,
      scan_budget_ms: scanBudgetMs,
    });

    await connectDB();

    const entries = (await MediaItem.find({
      status: { $in: ["Active", "Watching/Reading"] },
      tracker_url: { $exists: true, $nin: [null, ""] },
      media_type: { $in: ["Manhwa", "Donghua"] },
    })
      .select(
        "title progress_current tracker_url user_id media_type last_attempted_at last_checked_at latest_remote_progress last_notified_progress last_push_notified_progress",
      )
      .sort({ last_attempted_at: 1, last_checked_at: 1, _id: 1 })
      .limit(MAX_ENTRIES_PER_RUN)
      .maxTimeMS(CRON_DB_QUERY_TIMEOUT_MS)
      .lean()) as unknown as CronScanEntry[];

    if (entries.length === 0) {
      return jsonOk({
        checked: 0,
        selected: 0,
        started: 0,
        scanned: 0,
        deferred: 0,
        deadline_deferred: 0,
        partial: false,
        users_scanned: 0,
        users_notified: 0,
        push_users_notified: 0,
        notifications_deferred: 0,
        push_notifications_deferred: 0,
        failures: 0,
        push_failures: 0,
        time_budget_ms: timeBudgetMs,
        duration_ms: Date.now() - runStartedAt,
        message: "No entries to check",
      });
    }

    const byUser = new Map<string, CronScanEntry[]>();
    for (const entry of entries) {
      const uid = String(entry.user_id);
      if (!byUser.has(uid)) byUser.set(uid, []);
      byUser.get(uid)!.push(entry);
    }

    const userIds = Array.from(byUser.keys()).slice(0, MAX_USERS);

    const users = (await User.find({ _id: { $in: userIds } })
      .select(
        "_id username is_admin notifications_enabled push_notifications_enabled telegram_chat_id",
      )
      .maxTimeMS(CRON_DB_QUERY_TIMEOUT_MS)
      .lean()) as CronUserRecord[];

    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const pushTokensByUser = new Map<string, string[]>();
    if (isAndroidPushConfigured()) {
      const devices = await PushDevice.find({
        user_id: { $in: userIds },
        platform: "android",
      })
        .select("user_id token")
        .limit(MAX_USERS * 20)
        .maxTimeMS(CRON_DB_QUERY_TIMEOUT_MS)
        .lean();
      for (const device of devices) {
        const uid = String(device.user_id);
        const tokens = pushTokensByUser.get(uid) || [];
        tokens.push(String(device.token));
        pushTokensByUser.set(uid, tokens);
      }
    }

    const selectedEntries = entries.filter((entry) => userIds.includes(String(entry.user_id)));
    const scanStatsByUser = new Map<string, UserScanStats>();
    const telegramDeliveryByUser = new Map<string, DeliveryState>();
    const pushDeliveryByUser = new Map<string, DeliveryState>();
    for (const uid of userIds) {
      const selected = selectedEntries.filter((entry) => String(entry.user_id) === uid).length;
      scanStatsByUser.set(uid, {
        selected,
        started: 0,
        checked: 0,
        scanned: 0,
        trackerFailures: 0,
        deadlineDeferred: 0,
      });
      telegramDeliveryByUser.set(uid, "not_needed");
      pushDeliveryByUser.set(uid, "not_needed");
    }

    const scanResult = await runTrackerScan({
      selectedEntries,
      scanStatsByUser,
      signal: scanDeadline.signal,
    });

    const deferredEntries = Math.max(0, selectedEntries.length - scanResult.totalFinished);

    const pushResult = await dispatchAndroidPushNotifications({
      pushUpdatesByUser: scanResult.pushUpdatesByUser,
      userMap,
      pushTokensByUser,
      pushDeliveryByUser,
      signal: requestDeadline.signal,
    });

    const telegramResult = await dispatchTelegramNotifications({
      updatesByUser: scanResult.updatesByUser,
      unreadByUser: scanResult.unreadByUser,
      errorsByUser: scanResult.errorsByUser,
      userMap,
      telegramDeliveryByUser,
      signal: requestDeadline.signal,
    });

    const payload = {
      checked: scanResult.totalChecked,
      selected: selectedEntries.length,
      started: scanResult.totalStarted,
      scanned: scanResult.totalFinished,
      deferred: deferredEntries,
      deadline_deferred: scanResult.deadlineDeferred,
      partial:
        deferredEntries > 0 ||
        telegramResult.notificationsDeferred > 0 ||
        pushResult.pushNotificationsDeferred > 0,
      users_scanned: userIds.length,
      users_notified: telegramResult.usersNotified,
      push_users_notified: pushResult.pushUsersNotified,
      notifications_deferred: telegramResult.notificationsDeferred,
      push_notifications_deferred: pushResult.pushNotificationsDeferred,
      failures: telegramResult.failures,
      push_failures: pushResult.pushFailures,
      push_devices_invalidated: pushResult.pushDevicesInvalidated,
      time_budget_ms: timeBudgetMs,
      duration_ms: Date.now() - runStartedAt,
      updates_by_user: Object.fromEntries(
        Array.from(scanResult.updatesByUser.entries()).map(([uid, updates]) => {
          const user = userMap.get(uid);
          return [user?.username || uid, updates];
        }),
      ),
    };

    await saveCronHistory({
      userIds,
      runStartedAt,
      durationMs: payload.duration_ms,
      scanStatsByUser,
      foundUpdatesByUser: scanResult.foundUpdatesByUser,
      errorsByUser: scanResult.historyErrorsByUser,
      telegramDeliveryByUser,
      pushDeliveryByUser,
    });

    logInfo("cron_check_chapters_complete", {
      at: new Date().toISOString(),
      checked: payload.checked,
      selected: payload.selected,
      started: payload.started,
      scanned: payload.scanned,
      deferred: payload.deferred,
      partial: payload.partial,
      users_scanned: payload.users_scanned,
      users_notified: payload.users_notified,
      push_users_notified: payload.push_users_notified,
      notifications_deferred: payload.notifications_deferred,
      push_notifications_deferred: payload.push_notifications_deferred,
      failures: payload.failures,
      push_failures: payload.push_failures,
      duration_ms: payload.duration_ms,
    });

    return jsonOk(payload);
  } catch (err) {
    logInternalError("cron_check_chapters", err, {
      route: "cron/checkChapters",
    });
    return jsonError("CRON_ERROR", "Internal server error", 500);
  } finally {
    clearTimeout(scanTimer);
    clearTimeout(requestTimer);
  }
}
