import { NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { Shelf, MediaItem } from "@/lib/models";
import { jsonOk, jsonError } from "@/lib/http";
import { logInternalError } from "@/lib/log";
import { requireAuthUserId } from "@/lib/guards";
import mongoose from "mongoose";

const MAX_SHELF_NAME = 80;
const MAX_SHELF_DESCRIPTION = 300;

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

function normalizeShelfText(value: unknown, maxLength: number): string {
  return String(value || "")
    .trim()
    .slice(0, maxLength);
}

export async function GET(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;

    await connectDB();

    const id = req.nextUrl.searchParams.get("id");
    if (id) {
      if (!isValidObjectId(id)) {
        return jsonError("INVALID_ID", "Invalid shelf ID", 400);
      }

      const shelf = await Shelf.findOne({ _id: id, user_id: userId }).lean();
      if (!shelf) return jsonError("NOT_FOUND", "Shelf not found", 404);
      const mediaIds = Array.isArray((shelf as { media_ids?: unknown[] }).media_ids)
        ? (shelf as { media_ids?: unknown[] }).media_ids
        : [];

      const media = await MediaItem.find({
        _id: { $in: mediaIds },
        user_id: userId,
      })
        .sort({ last_updated: -1 })
        .lean();

      return jsonOk({ items: media });
    }

    if (req.nextUrl.searchParams.get("picker") === "1") {
      const items = await Shelf.find({ user_id: userId })
        .select("_id name media_ids")
        .sort({ created_at: -1 })
        .lean();
      return jsonOk({ items });
    }
    const shelves = await Shelf.find({ user_id: userId }).sort({ created_at: -1 }).lean();
    const allMediaIds = shelves.flatMap((s: unknown) => {
      const doc = s as Record<string, unknown>;
      return Array.isArray(doc.media_ids) ? (doc.media_ids as unknown[]).slice(0, 4) : [];
    });

    const mediaMap = new Map();
    if (allMediaIds.length > 0) {
      const mediaItems = await MediaItem.find({
        _id: { $in: allMediaIds },
        user_id: userId,
      })
        .select("_id title media_type status custom_cover_url mangadex_id")
        .lean();
      for (const m of mediaItems) {
        mediaMap.set(String(m._id), m);
      }
    }

    const enrichedShelves = shelves.map((s: unknown) => {
      const doc = s as Record<string, unknown>;
      const ids = Array.isArray(doc.media_ids) ? (doc.media_ids as unknown[]) : [];
      return {
        ...doc,
        item_count: ids.length,
        previews: ids
          .slice(0, 4)
          .map((id) => mediaMap.get(String(id)))
          .filter(Boolean),
      };
    });

    return jsonOk({ items: enrichedShelves });
  } catch (err) {
    logInternalError("shelves_get_error", err, { route: "shelves" });
    return jsonError("SHELVES_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;

    const body = await req.json().catch(() => ({}));
    const name = normalizeShelfText(body.name, MAX_SHELF_NAME);
    const description = normalizeShelfText(body.description, MAX_SHELF_DESCRIPTION);

    if (!name) {
      return jsonError("INVALID_NAME", "Shelf name is required", 400);
    }

    await connectDB();

    const existing = await Shelf.findOne({ user_id: userId, name });
    if (existing) {
      return jsonError("DUPLICATE_NAME", "A shelf with this name already exists", 409);
    }

    const shelf = await Shelf.create({
      user_id: new mongoose.Types.ObjectId(userId as string),
      name,
      description,
      media_ids: [],
    });

    return jsonOk(shelf);
  } catch (err) {
    logInternalError("shelves_post_error", err, { route: "shelves" });
    return jsonError("SHELVES_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;

    const id = req.nextUrl.searchParams.get("id");
    if (!id) return jsonError("MISSING_ID", "Shelf ID is required", 400);
    if (!isValidObjectId(id)) return jsonError("INVALID_ID", "Invalid shelf ID", 400);

    const body = await req.json().catch(() => ({}));
    const { media_ids } = body;

    await connectDB();

    if (body.add_media_id !== undefined || body.remove_media_id !== undefined) {
      const adding = body.add_media_id !== undefined;
      const mediaId = adding ? body.add_media_id : body.remove_media_id;
      if (
        (body.add_media_id !== undefined && body.remove_media_id !== undefined) ||
        typeof mediaId !== "string" ||
        !isValidObjectId(mediaId)
      ) {
        return jsonError("INVALID_MEDIA_ID", "Choose one valid entry to add or remove", 400);
      }
      if (adding && !(await MediaItem.exists({ _id: mediaId, user_id: userId })))
        return jsonError("NOT_FOUND", "Entry not found", 404);
      const itemId = new mongoose.Types.ObjectId(mediaId);
      const shelf = await Shelf.findOneAndUpdate(
        { _id: id, user_id: userId },
        adding ? { $addToSet: { media_ids: itemId } } : { $pull: { media_ids: itemId } },
        { new: true },
      );
      if (!shelf) return jsonError("NOT_FOUND", "Shelf not found", 404);
      return jsonOk(shelf);
    }

    const shelf = await Shelf.findOne({ _id: id, user_id: userId });
    if (!shelf) return jsonError("NOT_FOUND", "Shelf not found", 404);

    if (body.name !== undefined) {
      const name = normalizeShelfText(body.name, MAX_SHELF_NAME);
      if (!name) return jsonError("INVALID_NAME", "Shelf name is required", 400);

      const existing = await Shelf.findOne({ user_id: userId, name, _id: { $ne: id } });
      if (existing)
        return jsonError("DUPLICATE_NAME", "A shelf with this name already exists", 409);
      shelf.name = name;
    }

    if (body.description !== undefined) {
      shelf.description = normalizeShelfText(body.description, MAX_SHELF_DESCRIPTION);
    }

    if (Array.isArray(media_ids)) {
      const validMediaIds = media_ids.filter(
        (m: unknown) => typeof m === "string" && isValidObjectId(m),
      );
      shelf.media_ids = validMediaIds.map((m: string) => new mongoose.Types.ObjectId(m));
    }

    await shelf.save();

    return jsonOk(shelf);
  } catch (err) {
    logInternalError("shelves_put_error", err, { route: "shelves" });
    return jsonError("SHELVES_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;

    const id = req.nextUrl.searchParams.get("id");
    if (!id) return jsonError("MISSING_ID", "Shelf ID is required", 400);
    if (!isValidObjectId(id)) return jsonError("INVALID_ID", "Invalid shelf ID", 400);

    await connectDB();

    const deleted = await Shelf.findOneAndDelete({ _id: id, user_id: userId });
    if (!deleted) return jsonError("NOT_FOUND", "Shelf not found", 404);

    return jsonOk({ success: true });
  } catch (err) {
    logInternalError("shelves_delete_error", err, { route: "shelves" });
    return jsonError("SHELVES_INTERNAL_ERROR", "Internal Server Error", 500);
  }
}
