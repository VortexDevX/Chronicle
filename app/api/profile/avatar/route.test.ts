import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuthUser: vi.fn(),
  enforceRateLimit: vi.fn(),
  userUpdateOne: vi.fn(),
  avatarUploadFindOne: vi.fn(),
  avatarUploadDeleteOne: vi.fn(),
  getObject: vi.fn(),
  deleteObject: vi.fn(),
  createUploadUrl: vi.fn(),
  verifyObject: vi.fn(),
  imageType: vi.fn(),
  logInternalError: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({
  requireAuthUser: mocks.requireAuthUser,
  enforceRateLimit: mocks.enforceRateLimit,
}));
vi.mock("@/lib/models", () => ({
  User: {
    updateOne: mocks.userUpdateOne,
  },
}));
vi.mock("@/lib/novels/models/AvatarUpload", () => ({
  AvatarUpload: {
    findOne: mocks.avatarUploadFindOne,
    deleteOne: mocks.avatarUploadDeleteOne,
  },
}));
vi.mock("@/lib/novels/storage/r2", () => ({
  getObject: mocks.getObject,
  deleteObject: mocks.deleteObject,
  createUploadUrl: mocks.createUploadUrl,
}));
vi.mock("@/lib/novels/storage/verify", () => ({
  verifyObject: mocks.verifyObject,
  imageType: mocks.imageType,
}));
vi.mock("@/lib/log", () => ({
  logInternalError: mocks.logInternalError,
}));

import { DELETE, GET, PUT } from "./route";

const userId = "507f1f77bcf86cd799439011";
const uploadId = "507f191e810c19729de860ea";
const oldKey = `chronicle/avatars/${userId}/old.png`;
const newKey = `chronicle/avatars/${userId}/new.png`;
const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe("/api/profile/avatar caching, replay prevention, and orphan cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuthUser.mockResolvedValue({
      userId,
      user: { _id: userId, avatar_object_key: oldKey },
    });
    mocks.enforceRateLimit.mockResolvedValue({ allowed: true });
    mocks.getObject.mockResolvedValue(pngBytes);
    mocks.imageType.mockReturnValue("image/png");
    mocks.verifyObject.mockResolvedValue(pngBytes);
    mocks.userUpdateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.avatarUploadDeleteOne.mockResolvedValue({ deletedCount: 1 });
    mocks.deleteObject.mockResolvedValue({});
  });

  it("keeps private, no-store on bare GET /api/profile/avatar", async () => {
    const res = await GET(new NextRequest("https://chronicle.test/api/profile/avatar"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getObject).toHaveBeenCalledWith(oldKey);
  });

  it("serves immutable cache headers and 304 short-circuit on versioned GET /api/profile/avatar?v=...", async () => {
    const first = await GET(
      new NextRequest(`https://chronicle.test/api/profile/avatar?v=${uploadId}`),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private, max-age=86400, immutable");
    const etag = first.headers.get("etag");
    expect(etag).toMatch(/^"[a-f0-9]{64}"$/);

    mocks.getObject.mockClear();
    const second = await GET(
      new NextRequest(`https://chronicle.test/api/profile/avatar?v=${uploadId}`, {
        headers: { "if-none-match": etag! },
      }),
    );
    expect(second.status).toBe(304);
    expect(second.headers.get("etag")).toBe(etag);
    expect(second.headers.get("cache-control")).toBe("private, max-age=86400, immutable");
    expect(mocks.getObject).not.toHaveBeenCalled();
  });

  it("PUT consumes AvatarUpload record and deletes previous R2 object", async () => {
    mocks.avatarUploadFindOne.mockResolvedValue({
      _id: uploadId,
      user_id: userId,
      key: newKey,
      bytes: 123,
      sha256: "b".repeat(64),
      contentType: "image/png",
    });

    const res = await PUT(
      new NextRequest("https://chronicle.test/api/profile/avatar", {
        method: "PUT",
        body: JSON.stringify({ id: uploadId }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.avatar_url).toBe(`/api/profile/avatar?v=${uploadId}`);
    expect(mocks.avatarUploadDeleteOne).toHaveBeenCalledWith({ _id: uploadId });
    expect(mocks.deleteObject).toHaveBeenCalledWith(oldKey);
  });

  it("DELETE clears User.avatar_object_key and deletes R2 object, logging errors safely", async () => {
    mocks.deleteObject.mockRejectedValueOnce(new Error("R2 timeout"));

    const res = await DELETE(
      new NextRequest("https://chronicle.test/api/profile/avatar", {
        method: "DELETE",
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.avatar_url).toBeNull();
    expect(mocks.userUpdateOne).toHaveBeenCalledWith(
      { _id: userId },
      { $set: { avatar_object_key: null } },
    );
    expect(mocks.deleteObject).toHaveBeenCalledWith(oldKey);
    expect(mocks.logInternalError).toHaveBeenCalledWith(
      "avatar_orphan_cleanup_error",
      expect.any(Error),
      expect.objectContaining({ method: "DELETE", user_id: userId }),
    );
  });
});
