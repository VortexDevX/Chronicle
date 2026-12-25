import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  countDocuments: vi.fn(),
  exists: vi.fn(),
}));

vi.mock("@/lib/models", () => ({
  MediaItem: {
    find: mocks.find,
    countDocuments: mocks.countDocuments,
    exists: mocks.exists,
  },
}));

import { getUpdateFeed } from "./updateFeedQuery";

function makeQuery(result: unknown[]) {
  const query = {
    sort: vi.fn(() => query),
    limit: vi.fn(() => query),
    lean: vi.fn().mockResolvedValue(result),
  };
  return query;
}

describe("getUpdateFeed", () => {
  const userId = new mongoose.Types.ObjectId("507f1f77bcf86cd799439011");

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.find.mockImplementation(() => makeQuery([]));
    mocks.countDocuments.mockResolvedValue(0);
    mocks.exists.mockResolvedValue(null);
  });

  it("skips extra count queries unless includeCounts is requested", async () => {
    const result = await getUpdateFeed(userId, 4);
    expect(result).toEqual({ items: [], tracker_errors: [] });
    expect(mocks.countDocuments).not.toHaveBeenCalled();
    expect(mocks.exists).not.toHaveBeenCalled();
  });

  it("returns tracked_count and has_library_items when includeCounts is true", async () => {
    mocks.countDocuments.mockResolvedValue(0);
    mocks.exists.mockResolvedValue(null);

    const emptyLibrary = await getUpdateFeed(userId, 100, { includeCounts: true });
    expect(emptyLibrary).toEqual({
      items: [],
      tracker_errors: [],
      tracked_count: 0,
      has_library_items: false,
    });

    mocks.countDocuments.mockResolvedValue(3);
    mocks.exists.mockResolvedValue({ _id: "item-1" });

    const populated = await getUpdateFeed(userId, 100, { includeCounts: true });
    expect(populated).toEqual({
      items: [],
      tracker_errors: [],
      tracked_count: 3,
      has_library_items: true,
    });
  });
});
