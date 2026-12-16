import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  requireAuthUserId: vi.fn(),
  countDocuments: vi.fn(),
  updateOne: vi.fn(),
  logInternalError: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/guards", () => ({ requireAuthUserId: mocks.requireAuthUserId }));
vi.mock("@/lib/models", () => ({
  MediaItem: {
    countDocuments: mocks.countDocuments,
    updateOne: mocks.updateOne,
  },
}));
vi.mock("@/lib/log", () => ({ logInternalError: mocks.logInternalError }));

import { POST } from "./route";

const userId = "507f1f77bcf86cd799439011";
const idA = "507f191e810c19729de860ea";
const idB = "507f191e810c19729de860eb";

function linkRequest(body: unknown) {
  return new NextRequest("https://chronicle.test/api/media/link", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/media/link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.requireAuthUserId.mockResolvedValue({ userId });
    mocks.updateOne.mockResolvedValue({ acknowledged: true });
  });

  it("rejects self-links with 400 before touching database", async () => {
    const res = await POST(linkRequest({ sourceId: idA, targetId: idA, action: "link" }));
    expect(res.status).toBe(400);
    expect(mocks.countDocuments).not.toHaveBeenCalled();
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant link with 404 before any updateOne", async () => {
    mocks.countDocuments.mockResolvedValue(1);

    const res = await POST(linkRequest({ sourceId: idA, targetId: idB, action: "link" }));
    expect(res.status).toBe(404);
    expect(mocks.countDocuments).toHaveBeenCalledOnce();
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });

  it("links two entries owned by the authenticated user", async () => {
    mocks.countDocuments.mockResolvedValue(2);

    const res = await POST(linkRequest({ sourceId: idA, targetId: idB, action: "link" }));
    expect(res.status).toBe(200);
    expect(mocks.updateOne).toHaveBeenCalledTimes(2);
  });
});
