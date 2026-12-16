import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  requireAuthUserId: vi.fn(),
  enforceRateLimit: vi.fn(),
  mediaAggregate: vi.fn(),
  mediaCountDocuments: vi.fn(),
  mediaFind: vi.fn(),
  mediaFindOne: vi.fn(),
  mediaFindOneAndUpdate: vi.fn(),
  mediaCreate: vi.fn(),
  mediaInsertMany: vi.fn(),
  mediaFindOneAndDelete: vi.fn(),
  mediaDeleteMany: vi.fn(),
  mediaUpdateMany: vi.fn(),
  shelfUpdateMany: vi.fn(),
  activityCreate: vi.fn(),
  activityDeleteMany: vi.fn(),
  logInternalError: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/guards", () => ({
  requireAuthUserId: mocks.requireAuthUserId,
  enforceRateLimit: mocks.enforceRateLimit,
}));
vi.mock("@/lib/rateLimit", () => ({ getClientIp: () => "198.51.100.2" }));
vi.mock("@/lib/models", () => ({
  MediaItem: {
    aggregate: mocks.mediaAggregate,
    countDocuments: mocks.mediaCountDocuments,
    find: mocks.mediaFind,
    findOne: mocks.mediaFindOne,
    findOneAndUpdate: mocks.mediaFindOneAndUpdate,
    create: mocks.mediaCreate,
    insertMany: mocks.mediaInsertMany,
    findOneAndDelete: mocks.mediaFindOneAndDelete,
    deleteMany: mocks.mediaDeleteMany,
    updateMany: mocks.mediaUpdateMany,
  },
  Shelf: {
    updateMany: mocks.shelfUpdateMany,
  },
  ProgressActivity: {
    create: mocks.activityCreate,
    deleteMany: mocks.activityDeleteMany,
  },
}));
vi.mock("@/lib/log", () => ({ logInternalError: mocks.logInternalError }));

import { DELETE, GET, POST, PUT } from "./route";

const userId = "507f1f77bcf86cd799439011";
const mediaIdA = "507f191e810c19729de860ea";
const mediaIdB = "507f191e810c19729de860eb";

describe("/api/media security & integrity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.requireAuthUserId.mockResolvedValue({ userId });
    mocks.enforceRateLimit.mockResolvedValue({ allowed: true });
    mocks.activityDeleteMany.mockResolvedValue({ deletedCount: 0 });
    mocks.shelfUpdateMany.mockResolvedValue({ modifiedCount: 1 });
    mocks.mediaUpdateMany.mockResolvedValue({ modifiedCount: 1 });
  });

  it("scopes GET linked_entries $lookup by user_id and projects only safe fields", async () => {
    mocks.mediaAggregate.mockResolvedValue([]);
    mocks.mediaCountDocuments.mockResolvedValue(0);

    const res = await GET(new NextRequest("https://chronicle.test/api/media"));
    expect(res.status).toBe(200);

    const pipeline = mocks.mediaAggregate.mock.calls[0][0] as Array<Record<string, unknown>>;
    const lookupStage = pipeline.find((s) => "$lookup" in s)?.$lookup as {
      pipeline?: Array<Record<string, unknown>>;
      let?: Record<string, unknown>;
    };

    expect(lookupStage?.let).toBeDefined();
    expect(lookupStage?.pipeline).toEqual([
      {
        $match: {
          $expr: {
            $and: [{ $in: ["$_id", "$$linkedIds"] }, { $eq: ["$user_id", expect.anything()] }],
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
    ]);
  });

  it.each(["last_updated", "title", "rating"])(
    "omits progress_pct computation before $sort for %s sort so indexes can be used",
    async (sortBy) => {
      mocks.mediaAggregate.mockResolvedValue([]);
      mocks.mediaCountDocuments.mockResolvedValue(0);

      const res = await GET(new NextRequest(`https://chronicle.test/api/media?sort_by=${sortBy}`));
      expect(res.status).toBe(200);

      const pipeline = mocks.mediaAggregate.mock.calls[0][0] as Array<Record<string, unknown>>;
      expect(pipeline.some((stage) => "$addFields" in stage)).toBe(false);
      expect(pipeline.some((stage) => "$project" in stage)).toBe(false);
      expect(Object.keys(pipeline[0])).toEqual(["$match"]);
      expect(Object.keys(pipeline[1])).toEqual(["$sort"]);
    },
  );

  it("includes progress_pct before $sort and strips it after when sort_by=progress", async () => {
    mocks.mediaAggregate.mockResolvedValue([]);
    mocks.mediaCountDocuments.mockResolvedValue(0);

    const res = await GET(new NextRequest("https://chronicle.test/api/media?sort_by=progress"));
    expect(res.status).toBe(200);

    const pipeline = mocks.mediaAggregate.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(Object.keys(pipeline[0])).toEqual(["$match"]);
    expect(Object.keys(pipeline[1])).toEqual(["$addFields"]);
    expect(Object.keys(pipeline[2])).toEqual(["$sort"]);
    expect(pipeline[pipeline.length - 1]).toEqual({ $project: { progress_pct: 0 } });
  });

  it("pulls deleted entry from user Shelves and linked_entries on DELETE", async () => {
    mocks.mediaFindOneAndDelete.mockResolvedValue({ _id: mediaIdA });

    const res = await DELETE(
      new NextRequest(`https://chronicle.test/api/media?id=${mediaIdA}`, {
        method: "DELETE",
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.shelfUpdateMany).toHaveBeenCalledWith(
      { user_id: expect.anything(), media_ids: mediaIdA },
      { $pull: { media_ids: mediaIdA } },
    );
    expect(mocks.mediaUpdateMany).toHaveBeenCalledWith(
      { user_id: expect.anything(), linked_entries: mediaIdA },
      { $pull: { linked_entries: mediaIdA } },
    );
  });

  it("keeps DELETE 200 and logs if reference cleanup fails", async () => {
    mocks.mediaFindOneAndDelete.mockResolvedValue({ _id: mediaIdA });
    mocks.shelfUpdateMany.mockRejectedValue(new Error("shelf write timeout"));

    const res = await DELETE(
      new NextRequest(`https://chronicle.test/api/media?id=${mediaIdA}`, {
        method: "DELETE",
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.logInternalError).toHaveBeenCalledWith(
      "media_reference_cleanup_error",
      expect.any(Error),
      expect.objectContaining({ route: "media", method: "DELETE" }),
    );
  });

  it("pulls bulk-deleted IDs from Shelf.media_ids and MediaItem.linked_entries", async () => {
    mocks.mediaDeleteMany.mockResolvedValue({ deletedCount: 2 });

    const res = await POST(
      new NextRequest("https://chronicle.test/api/media?bulk_delete=1", {
        method: "POST",
        body: JSON.stringify({ ids: [mediaIdA, mediaIdB] }),
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.shelfUpdateMany).toHaveBeenCalledWith(
      { user_id: expect.anything(), media_ids: { $in: expect.any(Array) } },
      { $pull: { media_ids: { $in: expect.any(Array) } } },
    );
    expect(mocks.mediaUpdateMany).toHaveBeenCalledWith(
      { user_id: expect.anything(), linked_entries: { $in: expect.any(Array) } },
      { $pull: { linked_entries: { $in: expect.any(Array) } } },
    );
  });

  it("handles ordered:false MongoBulkWriteError duplicates in POST ?bulk=1 without returning 409", async () => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    query.select = vi.fn(() => query);
    query.lean = vi.fn().mockResolvedValue([]);
    mocks.mediaFind.mockReturnValue(query);

    const bulkError = Object.assign(new Error("E11000 duplicate key error"), {
      name: "MongoBulkWriteError",
      code: 11000,
      insertedDocs: [{ _id: "inserted-1" }],
      writeErrors: [{ code: 11000 }, { code: 11000 }],
    });
    mocks.mediaInsertMany.mockRejectedValue(bulkError);

    const res = await POST(
      new NextRequest("https://chronicle.test/api/media?bulk=1", {
        method: "POST",
        body: JSON.stringify([
          { title: "New Title A", media_type: "Manhwa", status: "Active" },
          { title: "Concurrent Dup 1", media_type: "Manhwa", status: "Active" },
          { title: "Concurrent Dup 2", media_type: "Manhwa", status: "Active" },
        ]),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toEqual({
      ok: true,
      data: { inserted: 1, skipped: 2 },
    });
  });

  it("uses single-query PUT fast path for non-title/non-type updates", async () => {
    mocks.mediaFindOneAndUpdate.mockResolvedValue({
      _id: mediaIdA,
      title: "Solo Story",
      media_type: "Manhwa",
      status: "Active",
      progress_current: 10,
      rating: 7,
      notes: "Old note",
    });

    const res = await PUT(
      new NextRequest(`https://chronicle.test/api/media?id=${mediaIdA}`, {
        method: "PUT",
        body: JSON.stringify({
          status: "Completed",
          rating: 9,
          notes: "Updated note",
        }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mocks.mediaFindOne).not.toHaveBeenCalled();
    expect(mocks.mediaFindOneAndUpdate).toHaveBeenCalledWith(
      { _id: mediaIdA, user_id: expect.anything() },
      {
        $set: expect.objectContaining({
          status: "Completed",
          rating: 9,
          notes: "Updated note",
          last_updated: expect.any(Date),
        }),
      },
      expect.objectContaining({ returnDocument: "before" }),
    );
    expect(body.data).toMatchObject({
      _id: mediaIdA,
      status: "Completed",
      rating: 9,
      notes: "Updated note",
    });
  });

  it("runs activity, shelf, and link cleanups concurrently and keeps DELETE 200 if activity cleanup fails", async () => {
    mocks.mediaFindOneAndDelete.mockResolvedValue({ _id: mediaIdA });
    mocks.activityDeleteMany.mockRejectedValue(new Error("activity timeout"));

    const res = await DELETE(
      new NextRequest(`https://chronicle.test/api/media?id=${mediaIdA}`, {
        method: "DELETE",
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.shelfUpdateMany).toHaveBeenCalledTimes(1);
    expect(mocks.mediaUpdateMany).toHaveBeenCalledTimes(1);
    expect(mocks.logInternalError).toHaveBeenCalledWith(
      "media_activity_cleanup_error",
      expect.any(Error),
      expect.objectContaining({ route: "media", method: "DELETE" }),
    );
  });

  it("POST creates without regex pre-scan and merges via indexed dedupe_key", async () => {
    mocks.mediaCreate.mockResolvedValue({
      _id: mediaIdA,
      title: "New Story",
      media_type: "Manhwa",
      status: "Active",
    });

    const createRes = await POST(
      new NextRequest("https://chronicle.test/api/media", {
        method: "POST",
        body: JSON.stringify({
          title: "New Story",
          media_type: "Manhwa",
          status: "Active",
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    expect(mocks.mediaFindOne).not.toHaveBeenCalled();
    expect(mocks.mediaCreate).toHaveBeenCalledWith(
      expect.objectContaining({ dedupe_key: "new story" }),
    );

    mocks.mediaCreate.mockRejectedValueOnce(Object.assign(new Error("E11000"), { code: 11000 }));
    const dupRes = await POST(
      new NextRequest("https://chronicle.test/api/media", {
        method: "POST",
        body: JSON.stringify({
          title: "New Story",
          media_type: "Manhwa",
          status: "Active",
        }),
      }),
    );
    expect(dupRes.status).toBe(409);

    mocks.mediaFindOneAndUpdate.mockResolvedValueOnce({
      _id: mediaIdA,
      title: "New Story",
      media_type: "Manhwa",
      status: "Completed",
    });
    const mergeRes = await POST(
      new NextRequest("https://chronicle.test/api/media?duplicate_mode=merge", {
        method: "POST",
        body: JSON.stringify({
          title: "New Story",
          media_type: "Manhwa",
          status: "Completed",
        }),
      }),
    );
    expect(mergeRes.status).toBe(200);
    expect(mocks.mediaFindOneAndUpdate).toHaveBeenCalledWith(
      {
        user_id: expect.anything(),
        media_type: "Manhwa",
        dedupe_key: "new story",
      },
      expect.any(Object),
      { new: true },
    );
    expect(mocks.mediaFindOne).not.toHaveBeenCalled();
  });
});
