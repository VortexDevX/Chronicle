import { NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { MediaItem } from "@/lib/models";
import { requireAuthUserId } from "@/lib/guards";
import { jsonOk, jsonError } from "@/lib/http";
import { logInternalError } from "@/lib/log";
import mongoose from "mongoose";

export async function POST(req: NextRequest) {
  try {
    await connectDB();
    const { userId, errorResponse } = await requireAuthUserId(req);
    if (!userId && errorResponse) return errorResponse;

    const body = await req.json().catch(() => ({}));
    const { sourceId, targetId, action } = body as {
      sourceId?: unknown;
      targetId?: unknown;
      action?: unknown;
    };

    if (
      typeof sourceId !== "string" ||
      typeof targetId !== "string" ||
      !mongoose.Types.ObjectId.isValid(sourceId) ||
      !mongoose.Types.ObjectId.isValid(targetId)
    ) {
      return jsonError("INVALID_IDS", "Valid source and target IDs are required", 400);
    }

    const sId = new mongoose.Types.ObjectId(sourceId);
    const tId = new mongoose.Types.ObjectId(targetId);
    const uId = new mongoose.Types.ObjectId(userId!);

    if (sId.equals(tId)) {
      return jsonError("INVALID_IDS", "Cannot link an entry to itself", 400);
    }

    if (action === "link") {
      const ownedCount = await MediaItem.countDocuments({
        _id: { $in: [sId, tId] },
        user_id: uId,
      });
      if (ownedCount !== 2) {
        return jsonError("NOT_FOUND", "Media entry not found", 404);
      }
      await MediaItem.updateOne({ _id: sId, user_id: uId }, { $addToSet: { linked_entries: tId } });
      await MediaItem.updateOne({ _id: tId, user_id: uId }, { $addToSet: { linked_entries: sId } });
    } else if (action === "unlink") {
      await MediaItem.updateOne({ _id: sId, user_id: uId }, { $pull: { linked_entries: tId } });
      await MediaItem.updateOne({ _id: tId, user_id: uId }, { $pull: { linked_entries: sId } });
    } else {
      return jsonError("INVALID_ACTION", "Action must be link or unlink", 400);
    }

    return jsonOk({ success: true });
  } catch (err) {
    logInternalError("media_link_error", err, { route: "media/link" });
    return jsonError("LINK_ERROR", "Internal server error", 500);
  }
}
