import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { enforceRateLimit, requireAuthUserId } from "@/lib/guards";
import { jsonError, jsonOk } from "@/lib/http";
import { logInternalError } from "@/lib/log";
import { MediaItem } from "@/lib/models";
import { getClientIp } from "@/lib/rateLimit";
import { isDuplicateKeyError } from "@/lib/services/media/bulkImport";
import {
  buildMediaUpdate,
  cleanupDeletedMediaReferences,
  handleBulkMediaDelete,
  handleBulkMediaImport,
  recordProgressActivityIfChanged,
} from "@/lib/services/media/mutations";
import {
  buildMediaMatch,
  buildMediaSortStage,
  parseMediaListParams,
} from "@/lib/services/media/query";
import { buildTitleKey, MediaPayload, validateMediaPayload } from "@/lib/services/media/validation";

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;

    const userObjectId = new mongoose.Types.ObjectId(userId!);
    const params = parseMediaListParams(req.nextUrl.searchParams);
    const match = buildMediaMatch(params, userObjectId);
    const sortStage = buildMediaSortStage(params.sortBy);

    const isProgressSort = params.sortBy === "progress";
    const pipeline: mongoose.PipelineStage[] = [
      { $match: match },
      ...(isProgressSort
        ? [
            {
              $addFields: {
                progress_pct: {
                  $cond: [
                    { $gt: ["$progress_total", 0] },
                    { $divide: ["$progress_current", "$progress_total"] },
                    0,
                  ],
                },
              },
            } satisfies mongoose.PipelineStage,
          ]
        : []),
      { $sort: sortStage },
      { $skip: params.skip },
      { $limit: params.limit },
      {
        $lookup: {
          from: "mediaitems",
          let: {
            linkedIds: {
              $cond: [{ $isArray: "$linked_entries" }, "$linked_entries", []],
            },
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [{ $in: ["$_id", "$$linkedIds"] }, { $eq: ["$user_id", userObjectId] }],
                },
              },
            },
            {
              $project: {
                _id: 1,
                title: 1,
                media_type: 1,
                status: 1,
                progress_current: 1,
                progress_total: 1,
                custom_cover_url: 1,
                anilist_id: 1,
                mangadex_id: 1,
                hosted_novel_slug: 1,
              },
            },
          ],
          as: "linked_entries_data",
        },
      },
      ...(isProgressSort
        ? [{ $project: { progress_pct: 0 } } satisfies mongoose.PipelineStage]
        : []),
    ];

    const [items, total] = await Promise.all([
      MediaItem.aggregate(pipeline),
      MediaItem.countDocuments(match),
    ]);

    return jsonOk({
      items,
      total,
      page: params.page,
      limit: params.limit,
      has_more: params.skip + items.length < total,
    });
  } catch (err) {
    logInternalError("media_handler_error", err, {
      route: "media",
      method: "GET",
    });
    return jsonError("MEDIA_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    await connectDB();
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;
    const ip = getClientIp(req);
    const userObjectId = new mongoose.Types.ObjectId(userId!);
    const searchParams = req.nextUrl.searchParams;

    if (String(searchParams.get("bulk_delete") || "") === "1") {
      const guard = await enforceRateLimit(req, {
        key: `media:bulk_delete:${userId}:${ip}`,
        limit: 300,
        windowMs: 15 * 60 * 1000,
        strict: true,
        route: "media",
        method: "POST",
        operation: "bulk_delete",
        userId,
        message: "Too many bulk delete requests. Please retry shortly.",
      });
      if (!guard.allowed && guard.errorResponse) return guard.errorResponse;

      const parsed = await req.json().catch(() => ({}));
      return handleBulkMediaDelete(userObjectId, parsed);
    }

    const guard = await enforceRateLimit(req, {
      key: `media:post:${userId}:${ip}`,
      limit: 3000,
      windowMs: 15 * 60 * 1000,
      strict: true,
      route: "media",
      method: "POST",
      userId,
      message: "Too many write requests. Please retry shortly.",
    });
    if (!guard.allowed && guard.errorResponse) return guard.errorResponse;

    const parsed = await req.json().catch(() => ({}));
    if (String(searchParams.get("bulk") || "") === "1") {
      return handleBulkMediaImport(userObjectId, parsed);
    }

    const raw = parsed as MediaPayload;
    const validated = validateMediaPayload(raw, false);
    if (!validated.ok) {
      return jsonError("INVALID_MEDIA_PAYLOAD", validated.message, 400);
    }

    const duplicateMode = String(searchParams.get("duplicate_mode") || "reject");
    const normalizedTitle = String(validated.normalized.title || "")
      .trim()
      .replace(/\s+/g, " ");
    const normalizedType = String(validated.normalized.media_type || "");
    const dedupeKey = buildTitleKey(normalizedTitle);

    if (duplicateMode === "merge") {
      const merged = await MediaItem.findOneAndUpdate(
        {
          user_id: userObjectId,
          media_type: normalizedType,
          dedupe_key: dedupeKey,
        },
        buildMediaUpdate({
          ...validated.normalized,
          dedupe_key: dedupeKey,
          last_updated: new Date(),
        }),
        { new: true },
      );
      if (merged) {
        return jsonOk({ merged: true, item: merged });
      }
    }

    try {
      const newItem = await MediaItem.create({
        ...validated.normalized,
        last_notified_progress: validated.normalized.progress_current ?? 0,
        dedupe_key: duplicateMode === "keep_both" ? null : dedupeKey,
        user_id: userObjectId,
        last_updated: new Date(),
      });
      return jsonOk(newItem, 201);
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return jsonError(
          "DUPLICATE_TITLE",
          "A similar title already exists for this type. Merge or keep both?",
          409,
        );
      }
      throw err;
    }
  } catch (err) {
    logInternalError("media_handler_error", err, {
      route: "media",
      method: "POST",
    });
    return jsonError("MEDIA_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    await connectDB();
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;
    const ip = getClientIp(req);
    const userObjectId = new mongoose.Types.ObjectId(userId!);

    const guard = await enforceRateLimit(req, {
      key: `media:put:${userId}:${ip}`,
      limit: 3000,
      windowMs: 15 * 60 * 1000,
      strict: true,
      route: "media",
      method: "PUT",
      userId,
      message: "Too many write requests. Please retry shortly.",
    });
    if (!guard.allowed && guard.errorResponse) return guard.errorResponse;

    const id = req.nextUrl.searchParams.get("id");
    if (!id || !isValidObjectId(id)) {
      return jsonError("MISSING_OR_INVALID_ID", "Missing or invalid ID", 400);
    }

    const raw = (await req.json().catch(() => ({}))) as MediaPayload;
    const validated = validateMediaPayload(raw, true);
    if (!validated.ok) {
      return jsonError("INVALID_MEDIA_PAYLOAD", validated.message, 400);
    }

    const hasTitleOrTypeChange =
      validated.normalized.title !== undefined || validated.normalized.media_type !== undefined;

    if (!hasTitleOrTypeChange) {
      const updateDoc: Record<string, unknown> = {
        ...validated.normalized,
        last_updated: new Date(),
      };
      const before = (await MediaItem.findOneAndUpdate(
        { _id: id, user_id: userObjectId },
        buildMediaUpdate(updateDoc),
        { returnDocument: "before", lean: true },
      )) as {
        _id: unknown;
        progress_current?: number;
        last_notified_progress?: number | null;
      } | null;

      if (!before) {
        return jsonError("NOT_FOUND", "Not found", 404);
      }

      const previousProgress = Number(before.progress_current || 0);
      const updated = {
        ...before,
        ...updateDoc,
        ...(typeof updateDoc.progress_current === "number"
          ? {
              last_notified_progress:
                typeof before.last_notified_progress === "number"
                  ? Math.max(before.last_notified_progress, updateDoc.progress_current)
                  : updateDoc.progress_current,
            }
          : {}),
      };

      await recordProgressActivityIfChanged(
        userObjectId,
        updated._id,
        previousProgress,
        Number(updated.progress_current || 0),
      );
      return jsonOk(updated);
    }

    const existing = (await MediaItem.findOne({
      _id: id,
      user_id: userObjectId,
    })
      .select("title media_type dedupe_key progress_current hosted_novel_slug")
      .lean()) as {
      _id: unknown;
      title: string;
      media_type: string;
      dedupe_key?: string | null;
      progress_current?: number;
      hosted_novel_slug?: string | null;
    } | null;

    if (!existing) {
      return jsonError("NOT_FOUND", "Not found", 404);
    }

    const updateDoc: Record<string, unknown> = {
      ...validated.normalized,
      last_updated: new Date(),
    };
    if (
      existing.hosted_novel_slug &&
      validated.normalized.media_type &&
      validated.normalized.media_type !== "Light Novel"
    ) {
      return jsonError("HOSTED_NOVEL_TYPE", "Hosted novels must remain Light Novel entries", 400);
    }
    if (!existing.hosted_novel_slug) {
      const nextTitle = String(validated.normalized.title || existing.title);
      const nextType = String(validated.normalized.media_type || existing.media_type);
      const nextDedupeKey = existing.dedupe_key === null ? null : buildTitleKey(nextTitle);

      if (nextDedupeKey) {
        const duplicate = await MediaItem.findOne({
          _id: { $ne: id },
          user_id: userObjectId,
          media_type: nextType,
          dedupe_key: nextDedupeKey,
        })
          .select("_id")
          .lean();
        if (duplicate) {
          return jsonError("DUPLICATE_TITLE", "A similar title already exists for this type.", 409);
        }
      }

      updateDoc.dedupe_key = nextDedupeKey;
    }

    let updated;
    try {
      updated = await MediaItem.findOneAndUpdate(
        { _id: id, user_id: userObjectId },
        buildMediaUpdate(updateDoc),
        { new: true },
      );
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return jsonError("DUPLICATE_TITLE", "A similar title already exists for this type.", 409);
      }
      throw err;
    }
    if (!updated) {
      return jsonError("NOT_FOUND", "Not found", 404);
    }

    await recordProgressActivityIfChanged(
      userObjectId,
      updated._id,
      Number(existing.progress_current || 0),
      Number(updated.progress_current || 0),
    );

    return jsonOk(updated);
  } catch (err) {
    logInternalError("media_handler_error", err, {
      route: "media",
      method: "PUT",
    });
    return jsonError("MEDIA_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await connectDB();
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;
    const ip = getClientIp(req);
    const userObjectId = new mongoose.Types.ObjectId(userId!);

    const guard = await enforceRateLimit(req, {
      key: `media:delete:${userId}:${ip}`,
      limit: 3000,
      windowMs: 15 * 60 * 1000,
      strict: true,
      route: "media",
      method: "DELETE",
      userId,
      message: "Too many write requests. Please retry shortly.",
    });
    if (!guard.allowed && guard.errorResponse) return guard.errorResponse;

    const id = req.nextUrl.searchParams.get("id");
    if (!id || !isValidObjectId(id)) {
      return jsonError("MISSING_OR_INVALID_ID", "Missing or invalid ID", 400);
    }

    const deleted = await MediaItem.findOneAndDelete({
      _id: id,
      user_id: userObjectId,
    });
    if (!deleted) {
      return jsonError("NOT_FOUND", "Not found", 404);
    }
    await cleanupDeletedMediaReferences(userObjectId, deleted._id, {
      method: "DELETE",
      media_id: String(deleted._id),
    });
    return jsonOk({ success: true });
  } catch (err) {
    logInternalError("media_handler_error", err, {
      route: "media",
      method: "DELETE",
    });
    return jsonError("MEDIA_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}
