import { MediaItem, PushDevice } from "@/lib/models";
import { escapeHtml, sendTelegram, sendTelegramToChat } from "@/lib/notify";
import { sendAndroidPush } from "@/lib/push";
import type { ChapterUpdate, CronMediaType, DeliveryState } from "@/lib/services/cron/history";

export const TELEGRAM_MESSAGE_LIMIT = 4000;

export type NotificationError = {
  title: string;
  message: string;
};

export type TelegramGroup = {
  uid: string;
  username: string;
  updates: ChapterUpdate[];
  errors: NotificationError[];
};

export type CronUserRecord = {
  _id: unknown;
  username?: string;
  is_admin?: boolean;
  notifications_enabled?: boolean;
  push_notifications_enabled?: boolean;
  telegram_chat_id?: string | null;
};

function progressUnit(mediaType: CronMediaType): string {
  return mediaType === "Manhwa" ? "Chapter" : "Episode";
}

function getUnreadDelta(latest: number, current: number): number {
  return Math.max(0, Math.round((latest - current) * 1000) / 1000);
}

/** Format a single unread tracker update bullet for Telegram HTML messages. */
export function formatUpdateItem(update: ChapterUpdate): string {
  const unread = getUnreadDelta(update.latest, update.current);
  const unreadStr = unread > 0 ? ` (+${unread})` : "";
  const unit = progressUnit(update.media_type);

  return `• <a href="${escapeHtml(update.tracker_url)}">${escapeHtml(update.title)}</a> — ${unit} ${update.current}${unreadStr}`;
}

/** Build the title, body, and deep-link path for an Android release push notification. */
export function buildAndroidPushPayload(updates: ChapterUpdate[]) {
  const first = updates[0];
  if (updates.length === 1 && first) {
    const unit = progressUnit(first.media_type);
    const unread = getUnreadDelta(first.latest, first.current);
    return {
      title: "Chronicle Update",
      body: `${first.title} — ${unit} ${first.latest} is available${unread > 0 ? ` (+${unread})` : ""}`,
      path: "/updates",
    };
  }

  const titles = updates
    .slice(0, 2)
    .map((update) => update.title)
    .join(", ");
  const extra = Math.max(0, updates.length - 2);
  return {
    title: `${updates.length} Chronicle updates`,
    body: `${titles}${extra > 0 ? ` and ${extra} more` : ""}`,
    path: "/updates",
  };
}

function formatMediaSection(label: string, icon: string, items: ChapterUpdate[]): string | null {
  if (items.length === 0) return null;

  return [`${icon} <b>${label}</b> <i>(${items.length})</i>`, ...items.map(formatUpdateItem)].join(
    "\n",
  );
}

function formatErrorSection(errors: NotificationError[]): string | null {
  if (errors.length === 0) return null;

  return [
    `⚠️ <b>Tracker Errors</b>`,
    ...errors.map((e) => `• <i>${escapeHtml(e.title)}</i>: ${escapeHtml(e.message)}`),
  ].join("\n");
}

/** Render a personal Telegram update digest grouped by Manhwa, Donghua, and errors. */
export function buildNotificationMessage(
  updates: ChapterUpdate[],
  errors: NotificationError[],
): string {
  const manhwa = updates.filter((u) => u.media_type === "Manhwa");
  const donghua = updates.filter((u) => u.media_type === "Donghua");

  const parts = [
    `━━━━ 🔔 <b>Chronicle Update</b> ━━━━`,
    formatMediaSection("Manhwa", "📖", manhwa),
    formatMediaSection("Donghua", "🎬", donghua),
    formatErrorSection(errors),
    `━━ <i>✨ Total: ${updates.length} update${updates.length !== 1 ? "s" : ""}</i> ━━`,
  ].filter((v): v is string => Boolean(v));

  return parts.join("\n\n");
}

/** Greedily keep as many user updates as fit within the Telegram message character limit. */
export function takeUserUpdatesThatFit(updates: ChapterUpdate[]): ChapterUpdate[] {
  const included: ChapterUpdate[] = [];

  for (const update of updates) {
    const candidate = [...included, update];
    if (buildNotificationMessage(candidate, []).length > TELEGRAM_MESSAGE_LIMIT) {
      break;
    }
    included.push(update);
  }

  return included;
}

/** Render a multi-user admin fallback Telegram digest across included user groups. */
export function buildGlobalNotificationMessage(
  groups: Pick<TelegramGroup, "username" | "updates" | "errors">[],
): string {
  const allLines: string[] = [];
  let totalUpdates = 0;

  for (const { username, updates, errors } of groups) {
    totalUpdates += updates.length;
    allLines.push(`👤 <b>${escapeHtml(username)}</b>`);

    const manhwa = updates.filter((u) => u.media_type === "Manhwa");
    const donghua = updates.filter((u) => u.media_type === "Donghua");
    const sections = [
      formatMediaSection("Manhwa", "📖", manhwa),
      formatMediaSection("Donghua", "🎬", donghua),
      formatErrorSection(errors),
    ].filter((value): value is string => Boolean(value));

    if (sections.length > 0) allLines.push(sections.join("\n\n"));
    allLines.push("");
  }

  return [
    `━━━━ 🔔 <b>Chronicle Update</b> ━━━━`,
    ``,
    ...allLines,
    `━━ <i>✨ Total: ${totalUpdates} update${totalUpdates !== 1 ? "s" : ""}</i> ━━`,
  ].join("\n");
}

/** Greedily select admin fallback update groups fitting inside the Telegram character limit. */
export function takeGlobalUpdatesThatFit(groups: TelegramGroup[]): TelegramGroup[] {
  let included: TelegramGroup[] = [];

  for (const group of groups) {
    for (const update of group.updates) {
      const groupIndex = included.findIndex((candidate) => candidate.username === group.username);
      const candidate = included.map((item) => ({
        ...item,
        updates: [...item.updates],
      }));

      if (groupIndex === -1) {
        candidate.push({ ...group, updates: [update] });
      } else {
        candidate[groupIndex].updates.push(update);
      }

      const withoutErrors = candidate.map((item) => ({ ...item, errors: [] }));
      if (buildGlobalNotificationMessage(withoutErrors).length > TELEGRAM_MESSAGE_LIMIT) {
        return included;
      }
      included = candidate;
    }
  }

  return included;
}

async function markProgressFieldNotified(
  updates: ChapterUpdate[],
  field: "last_notified_progress" | "last_push_notified_progress",
): Promise<void> {
  if (updates.length === 0) return;

  await MediaItem.bulkWrite(
    updates.map((update) => ({
      updateOne: {
        filter: { _id: update.media_id },
        update: { $max: { [field]: update.latest } },
      },
    })),
  );
}

/** Send pending Android push alerts per user and advance push cursors only after delivery succeeds. */
export async function dispatchAndroidPushNotifications({
  pushUpdatesByUser,
  userMap,
  pushTokensByUser,
  pushDeliveryByUser,
  signal,
}: {
  pushUpdatesByUser: Map<string, ChapterUpdate[]>;
  userMap: Map<string, CronUserRecord>;
  pushTokensByUser: Map<string, string[]>;
  pushDeliveryByUser: Map<string, DeliveryState>;
  signal: AbortSignal;
}) {
  let pushUsersNotified = 0;
  let pushFailures = 0;
  let pushNotificationsDeferred = 0;
  let pushDevicesInvalidated = 0;

  for (const [uid, updates] of pushUpdatesByUser) {
    const user = userMap.get(uid);
    if (!user?.push_notifications_enabled) {
      pushDeliveryByUser.set(uid, "disabled");
      continue;
    }

    const tokens = pushTokensByUser.get(uid) || [];
    if (tokens.length === 0) {
      pushDeliveryByUser.set(uid, "unavailable");
      continue;
    }

    if (signal.aborted) {
      pushDeliveryByUser.set(uid, "deferred");
      pushNotificationsDeferred += 1;
      continue;
    }

    const result = await sendAndroidPush(tokens, buildAndroidPushPayload(updates), signal);
    pushFailures += result.failed;

    if (result.invalidTokens.length > 0) {
      const deletion = await PushDevice.deleteMany({
        token: { $in: result.invalidTokens },
      });
      pushDevicesInvalidated += deletion.deletedCount || 0;
    }

    if (result.sent > 0) {
      await markProgressFieldNotified(updates, "last_push_notified_progress");
      pushUsersNotified += 1;
      pushDeliveryByUser.set(uid, result.failed > 0 ? "partial" : "sent");
    } else if (signal.aborted) {
      pushDeliveryByUser.set(uid, "deferred");
      pushNotificationsDeferred += 1;
    } else {
      pushDeliveryByUser.set(uid, "failed");
    }
  }

  return {
    pushUsersNotified,
    pushFailures,
    pushNotificationsDeferred,
    pushDevicesInvalidated,
  };
}

/** Send personal Telegram digests (and admin-only global fallback) and advance notification cursors on success. */
export async function dispatchTelegramNotifications({
  updatesByUser,
  unreadByUser,
  errorsByUser,
  userMap,
  telegramDeliveryByUser,
  signal,
}: {
  updatesByUser: Map<string, ChapterUpdate[]>;
  unreadByUser: Map<string, ChapterUpdate[]>;
  errorsByUser: Map<string, NotificationError[]>;
  userMap: Map<string, CronUserRecord>;
  telegramDeliveryByUser: Map<string, DeliveryState>;
  signal: AbortSignal;
}) {
  let usersNotified = 0;
  let failures = 0;
  let notificationsDeferred = 0;
  const globalFallbackUpdates: TelegramGroup[] = [];

  for (const uid of updatesByUser.keys()) {
    const unreadUpdates = unreadByUser.get(uid) || [];
    const errors = errorsByUser.get(uid) || [];
    const user = userMap.get(uid);
    const username = user?.username || "Unknown";
    const notificationsEnabled = Boolean(user?.notifications_enabled);
    const hasPersonalChat = Boolean(user?.telegram_chat_id);

    if (!notificationsEnabled) {
      telegramDeliveryByUser.set(uid, "disabled");
      continue;
    }

    if (signal.aborted) {
      telegramDeliveryByUser.set(uid, "deferred");
      notificationsDeferred += 1;
      continue;
    }

    if (hasPersonalChat) {
      const sentUpdates = takeUserUpdatesThatFit(unreadUpdates);
      const messageWithErrors = buildNotificationMessage(sentUpdates, errors);
      const sentMessage =
        messageWithErrors.length <= TELEGRAM_MESSAGE_LIMIT
          ? messageWithErrors
          : buildNotificationMessage(sentUpdates, []);
      const ok = await sendTelegramToChat(user?.telegram_chat_id as string, sentMessage, signal);
      if (ok) {
        await markProgressFieldNotified(sentUpdates, "last_notified_progress");
        telegramDeliveryByUser.set(uid, "sent");
        usersNotified += 1;
      } else if (signal.aborted) {
        telegramDeliveryByUser.set(uid, "deferred");
        notificationsDeferred += 1;
      } else {
        telegramDeliveryByUser.set(uid, "failed");
        failures += 1;
      }
    } else if (user?.is_admin) {
      telegramDeliveryByUser.set(uid, "deferred");
      globalFallbackUpdates.push({
        uid,
        username,
        updates: unreadUpdates,
        errors,
      });
    } else {
      telegramDeliveryByUser.set(uid, "unavailable");
    }
  }

  if (globalFallbackUpdates.length > 0 && !signal.aborted) {
    const sentGroups = takeGlobalUpdatesThatFit(globalFallbackUpdates);
    const messageWithErrors = buildGlobalNotificationMessage(sentGroups);
    const globalMessage =
      messageWithErrors.length <= TELEGRAM_MESSAGE_LIMIT
        ? messageWithErrors
        : buildGlobalNotificationMessage(sentGroups.map((group) => ({ ...group, errors: [] })));

    const ok = await sendTelegram(globalMessage, signal);
    if (ok) {
      await markProgressFieldNotified(
        sentGroups.flatMap(({ updates }) => updates),
        "last_notified_progress",
      );
      for (const group of sentGroups) {
        telegramDeliveryByUser.set(group.uid, "sent");
      }
      usersNotified += sentGroups.length;
    } else if (signal.aborted) {
      for (const group of sentGroups) {
        telegramDeliveryByUser.set(group.uid, "deferred");
      }
      notificationsDeferred += sentGroups.length;
    } else {
      for (const group of sentGroups) {
        telegramDeliveryByUser.set(group.uid, "failed");
      }
      failures += sentGroups.length;
    }
  } else if (globalFallbackUpdates.length > 0) {
    for (const group of globalFallbackUpdates) {
      telegramDeliveryByUser.set(group.uid, "deferred");
    }
    notificationsDeferred += globalFallbackUpdates.length;
  }

  return { usersNotified, failures, notificationsDeferred };
}
