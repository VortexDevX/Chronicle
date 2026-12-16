import mongoose from "mongoose";
import { runAfterResponse } from "@/lib/deferred";
import { jsonError, jsonOk } from "@/lib/http";
import { logInternalError } from "@/lib/log";
import { MediaItem, ProgressActivity, Shelf } from "@/lib/models";
import {
  isDuplicateKeyError,
  mediaIdentityKey,
  prepareBulkMediaDocs,
} from "@/lib/services/media/bulkImport";
import type { MediaPayload } from "@/lib/services/media/validation";

/** Clean up activity rows, shelf links, and mutual media links in the background after delete. */
export async function cleanupDeletedMediaReferences(
  userObjectId: mongoose.Types.ObjectId,
  targetIds: mongoose.Types.ObjectId | mongoose.Types.ObjectId[],
  context: {
    method: "DELETE" | "POST";
    operation?: string;
    media_id?: string;
  },
): Promise<void> {
  const idMatch = Array.isArray(targetIds) ? { $in: targetIds } : targetIds;

  await runAfterResponse(async () => {
    const [activityResult, shelfResult, linkResult] = await Promise.allSettled([
      ProgressActivity.deleteMany({
        user_id: userObjectId,
        media_id: idMatch,
      }),
      Shelf.updateMany(
        { user_id: userObjectId, media_ids: idMatch },
        { $pull: { media_ids: idMatch } },
      ),
      MediaItem.updateMany(
        { user_id: userObjectId, linked_entries: idMatch },
        { $pull: { linked_entries: idMatch } },
      ),
    ]);

    if (activityResult.status === "rejected") {
      logInternalError("media_activity_cleanup_error", activityResult.reason, {
        route: "media",
        ...context,
      });
    }
    if (shelfResult.status === "rejected") {
      logInternalError("media_reference_cleanup_error", shelfResult.reason, {
        route: "media",
        ...context,
        target: "shelf",
      });
    }
    if (linkResult.status === "rejected") {
      logInternalError("media_reference_cleanup_error", linkResult.reason, {
        route: "media",
        ...context,
        target: "linked_entries",
      });
    }
  });
}

/** Record non-zero reading/watching progress deltas after a PUT response completes. */
export async function recordProgressActivityIfChanged(
  userObjectId: mongoose.Types.ObjectId,
  mediaId: unknown,
  previousProgress: number,
  updatedProgress: number,
): Promise<void> {
  const progressDelta = Math.round((updatedProgress - previousProgress) * 1000) / 1000;
  if (progressDelta === 0) return;

  await runAfterResponse(async () => {
    try {
      await ProgressActivity.create({
        user_id: userObjectId,
        media_id: mediaId,
        delta: progressDelta,
        occurred_at: new Date(),
      });
    } catch (err) {
      logInternalError("media_activity_record_error", err, {
        route: "media",
        method: "PUT",
        media_id: String(mediaId),
      });
    }
  });
}

export function buildMediaUpdate(updateDoc: Record<string, unknown>) {
  const progressCurrent = updateDoc.progress_current;
  if (typeof progressCurrent !== "number") {
    return { $set: updateDoc };
  }

  return {
    $set: updateDoc,
    $max: { last_notified_progress: progressCurrent },
  };
}

/** Execute bulk delete for validated user-owned media ObjectIds. */
export async function handleBulkMediaDelete(
  userObjectId: mongoose.Types.ObjectId,
  parsed: unknown,
) {
  const body = (parsed || {}) as { ids?: unknown };
  const ids = Array.isArray(body.ids) ? body.ids : [];
  if (ids.length === 0) {
    return jsonError("INVALID_BULK_PAYLOAD", "ids must be a non-empty array", 400);
  }
  if (ids.length > 500) {
    return jsonError(
      "BULK_LIMIT_EXCEEDED",
      "Bulk delete payload too large (max 500 ids per request)",
      400,
    );
  }

  const objectIds = ids
    .filter((x): x is string => typeof x === "string" && mongoose.Types.ObjectId.isValid(x))
    .map((x) => new mongoose.Types.ObjectId(x));
  if (objectIds.length === 0) {
    return jsonError("INVALID_BULK_PAYLOAD", "No valid ids provided", 400);
  }

  const result = await MediaItem.deleteMany({
    _id: { $in: objectIds },
    user_id: userObjectId,
  });
  await cleanupDeletedMediaReferences(userObjectId, objectIds, {
    method: "POST",
    operation: "bulk_delete",
  });
  return jsonOk({
    deleted: Number(result.deletedCount || 0),
    requested: ids.length,
  });
}

/** Execute bulk import skipping duplicates across existing records and unordered writeErrors. */
export async function handleBulkMediaImport(
  userObjectId: mongoose.Types.ObjectId,
  parsed: unknown,
) {
  if (!Array.isArray(parsed)) {
    return jsonError("INVALID_BULK_PAYLOAD", "Bulk payload must be an array", 400);
  }
  if (parsed.length === 0) {
    return jsonOk({ inserted: 0, skipped: 0 });
  }
  if (parsed.length > 200) {
    return jsonError(
      "BULK_LIMIT_EXCEEDED",
      "Bulk payload too large (max 200 items per request)",
      400,
    );
  }

  const firstPass = prepareBulkMediaDocs(parsed as MediaPayload[], userObjectId);
  const candidateTypes = Array.from(
    new Set(firstPass.docs.map((doc) => String(doc.media_type || "")).filter(Boolean)),
  );

  const existing =
    candidateTypes.length > 0
      ? await MediaItem.find({
          user_id: userObjectId,
          media_type: { $in: candidateTypes },
        })
          .select("title media_type dedupe_key")
          .lean()
      : [];

  const existingKeys = new Set(
    existing
      .map((item) => {
        const titleKey = String(item.dedupe_key || item.title || "");
        return titleKey ? mediaIdentityKey(String(item.media_type || ""), titleKey) : null;
      })
      .filter((key): key is string => Boolean(key)),
  );
  const { docs, skipped } = prepareBulkMediaDocs(
    parsed as MediaPayload[],
    userObjectId,
    existingKeys,
  );

  if (docs.length === 0) {
    return jsonOk({ inserted: 0, skipped });
  }

  try {
    const insertedDocs = await MediaItem.insertMany(docs, {
      ordered: false,
    });
    return jsonOk({ inserted: insertedDocs.length, skipped }, 201);
  } catch (err) {
    const bulkErr = err as {
      code?: unknown;
      writeErrors?:
        | Array<{ code?: unknown; err?: { code?: unknown } }>
        | { code?: unknown; err?: { code?: unknown } };
      insertedDocs?: unknown[];
      result?: { insertedCount?: unknown; nInserted?: unknown };
    };
    const rawWriteErrors = Array.isArray(bulkErr?.writeErrors)
      ? bulkErr.writeErrors
      : bulkErr?.writeErrors
        ? [bulkErr.writeErrors]
        : [];
    const allWriteErrorsDuplicate =
      rawWriteErrors.length > 0 &&
      rawWriteErrors.every((e) => Number(e?.code ?? e?.err?.code) === 11000);

    if (allWriteErrorsDuplicate || (rawWriteErrors.length === 0 && isDuplicateKeyError(err))) {
      let insertedCount: number | null = null;
      if (Array.isArray(bulkErr?.insertedDocs)) {
        insertedCount = bulkErr.insertedDocs.length;
      } else if (typeof bulkErr?.result?.insertedCount === "number") {
        insertedCount = bulkErr.result.insertedCount;
      } else if (typeof bulkErr?.result?.nInserted === "number") {
        insertedCount = bulkErr.result.nInserted;
      }

      const dupFailureCount =
        rawWriteErrors.length > 0
          ? rawWriteErrors.length
          : insertedCount !== null
            ? Math.max(0, docs.length - insertedCount)
            : docs.length;
      const finalInserted =
        insertedCount !== null ? insertedCount : Math.max(0, docs.length - dupFailureCount);

      return jsonOk(
        {
          inserted: finalInserted,
          skipped: skipped + dupFailureCount,
        },
        finalInserted > 0 ? 201 : 200,
      );
    }
    throw err;
  }
}
