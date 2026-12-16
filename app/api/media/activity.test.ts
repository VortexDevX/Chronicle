import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  requireAuthUserId: vi.fn(),
  enforceRateLimit: vi.fn(),
  mediaFindOne: vi.fn(),
  mediaFindOneAndUpdate: vi.fn(),
  mediaFindOneAndDelete: vi.fn(),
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
vi.mock("@/lib/rateLimit", () => ({ getClientIp: () => "127.0.0.1" }));
vi.mock("@/lib/models", () => ({
  MediaItem: {
    findOne: mocks.mediaFindOne,
    findOneAndUpdate: mocks.mediaFindOneAndUpdate,
    findOneAndDelete: mocks.mediaFindOneAndDelete,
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
vi.mock("@/lib/log", () => ({
  logInternalError: mocks.logInternalError,
}));

import { DELETE, PUT } from "./route";

const userId = "507f1f77bcf86cd799439011";
const mediaId = "507f191e810c19729de860ea";

function beforeDocument(progressCurrent: number, lastNotified = 8) {
  return {
    _id: mediaId,
    title: "Progress Test",
    media_type: "Manhwa",
    dedupe_key: "progress test",
    progress_current: progressCurrent,
    last_notified_progress: lastNotified,
  };
}

function progressRequest(progress: number) {
  return new NextRequest(`https://chronicle.test/api/media?id=${mediaId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ progress_current: progress }),
  });
}

describe("media progress activity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuthUserId.mockResolvedValue({ userId });
    mocks.enforceRateLimit.mockResolvedValue({ allowed: true });
    mocks.activityCreate.mockResolvedValue({});
    mocks.activityDeleteMany.mockResolvedValue({ deletedCount: 1 });
    mocks.shelfUpdateMany.mockResolvedValue({ modifiedCount: 0 });
    mocks.mediaUpdateMany.mockResolvedValue({ modifiedCount: 0 });
  });

  it.each([
    { previous: 10, next: 11.25, delta: 1.25 },
    { previous: 10, next: 9.5, delta: -0.5 },
  ])(
    "records a $delta progress change via single-query PUT fast path",
    async ({ previous, next, delta }) => {
      mocks.mediaFindOneAndUpdate.mockResolvedValue(beforeDocument(previous, 10));

      const response = await PUT(progressRequest(next));
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(mocks.mediaFindOne).not.toHaveBeenCalled();
      expect(mocks.mediaFindOneAndUpdate).toHaveBeenCalledWith(
        { _id: mediaId, user_id: expect.anything() },
        expect.objectContaining({
          $set: expect.objectContaining({
            progress_current: next,
            last_updated: expect.any(Date),
          }),
          $max: { last_notified_progress: next },
        }),
        expect.objectContaining({ returnDocument: "before" }),
      );
      expect(body.data.progress_current).toBe(next);
      expect(body.data.last_notified_progress).toBe(Math.max(10, next));
      expect(mocks.activityCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          delta,
          media_id: mediaId,
          user_id: expect.anything(),
        }),
      );
    },
  );

  it("preserves successful progress when activity recording fails", async () => {
    mocks.mediaFindOneAndUpdate.mockResolvedValue(beforeDocument(4, 4));
    mocks.activityCreate.mockRejectedValue(new Error("activity unavailable"));

    const response = await PUT(progressRequest(5));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.progress_current).toBe(5);
    expect(mocks.logInternalError).toHaveBeenCalledWith(
      "media_activity_record_error",
      expect.any(Error),
      expect.any(Object),
    );
  });

  it("does not fabricate activity when progress is unchanged", async () => {
    mocks.mediaFindOneAndUpdate.mockResolvedValue(beforeDocument(5, 5));

    await PUT(progressRequest(5));
    expect(mocks.activityCreate).not.toHaveBeenCalled();
  });

  it("deletes the media activity after its entry is removed", async () => {
    mocks.mediaFindOneAndDelete.mockResolvedValue({ _id: mediaId });
    const response = await DELETE(
      new NextRequest(`https://chronicle.test/api/media?id=${mediaId}`, {
        method: "DELETE",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.activityDeleteMany).toHaveBeenCalledWith({
      user_id: expect.anything(),
      media_id: mediaId,
    });
  });
});
