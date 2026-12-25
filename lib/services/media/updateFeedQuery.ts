import mongoose from "mongoose";
import { MediaItem } from "@/lib/models";
import { toUpdateFeedItem } from "@/lib/services/media/updateFeed";
import type { MediaItem as MediaItemType, UpdatesPayload } from "@/types/media";

export async function getUpdateFeed(
  userObjectId: mongoose.Types.ObjectId,
  itemLimit = 100,
  options?: { includeCounts?: boolean },
): Promise<UpdatesPayload> {
  const activeStatuses = ["Active", "Watching/Reading"];
  const tracked = {
    user_id: userObjectId,
    status: { $in: activeStatuses },
    media_type: { $in: ["Manhwa", "Donghua"] },
    tracker_url: { $exists: true, $nin: [null, ""] },
  };

  const includeCounts = Boolean(options?.includeCounts);
  const [unreadResult, trackerErrorsResult, trackedCountResult, hasLibraryResult] =
    await Promise.allSettled([
      MediaItem.find({
        ...tracked,
        $expr: {
          $gt: [{ $ifNull: ["$latest_remote_progress", "$progress_current"] }, "$progress_current"],
        },
      })
        .sort({ last_checked_at: -1, last_updated: -1 })
        .limit(itemLimit)
        .lean(),
      MediaItem.find({
        ...tracked,
        media_type: { $in: ["Manhwa", "Donghua"] },
        last_scrape_status: "error",
      })
        .sort({ last_checked_at: -1 })
        .limit(20)
        .lean(),
      includeCounts ? MediaItem.countDocuments(tracked) : Promise.resolve(undefined),
      includeCounts ? MediaItem.exists({ user_id: userObjectId }) : Promise.resolve(undefined),
    ]);
  const partialFailures: string[] = [];
  const unread =
    unreadResult.status === "fulfilled"
      ? unreadResult.value
      : (partialFailures.push("unread updates"), []);
  const trackerErrors =
    trackerErrorsResult.status === "fulfilled"
      ? trackerErrorsResult.value
      : (partialFailures.push("tracker health"), []);

  const trackedCount =
    includeCounts &&
    trackedCountResult.status === "fulfilled" &&
    typeof trackedCountResult.value === "number"
      ? trackedCountResult.value
      : undefined;
  const hasLibraryItems =
    includeCounts && hasLibraryResult.status === "fulfilled" && hasLibraryResult.value !== undefined
      ? Boolean(hasLibraryResult.value)
      : undefined;

  return {
    items: (unread as unknown as MediaItemType[]).map(toUpdateFeedItem),
    tracker_errors: trackerErrors as unknown as MediaItemType[],
    ...(trackedCount !== undefined ? { tracked_count: trackedCount } : {}),
    ...(hasLibraryItems !== undefined ? { has_library_items: hasLibraryItems } : {}),
    ...(partialFailures.length ? { partial_failures: partialFailures } : {}),
  };
}
