import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAuthTokenClaims: vi.fn(),
  connectDB: vi.fn(),
  userFindById: vi.fn(),
  select: vi.fn(),
  lean: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getAuthTokenClaims: mocks.getAuthTokenClaims,
}));
vi.mock("@/lib/db", () => ({
  connectDB: mocks.connectDB,
}));
vi.mock("@/lib/models", () => ({
  User: {
    findById: mocks.userFindById,
  },
}));
vi.mock("@/lib/log", () => ({
  logSecurityEvent: vi.fn(),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: vi.fn(),
  checkRateLimitStrict: vi.fn(),
  getClientIp: vi.fn(),
}));

import { clearAuthUserCache, invalidateAuthUserCache } from "./authCache";
import { requireAuthUser, requireAuthUserId } from "./guards";

describe("auth guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAuthUserCache();
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.getAuthTokenClaims.mockReturnValue({
      userId: "507f1f77bcf86cd799439011",
      authVersion: 2,
    });
    mocks.lean.mockResolvedValue({
      _id: "507f1f77bcf86cd799439011",
      auth_version: 2,
      is_admin: true,
    });
    mocks.select.mockReturnValue({ lean: mocks.lean });
    mocks.userFindById.mockReturnValue({ select: mocks.select });
  });

  it("fetches user with selected fields and lean() in a single query, stripping password_hash", async () => {
    const req = new NextRequest("https://chronicle.test/api/novels");
    const result = await requireAuthUser<{ is_admin?: boolean }>(
      req,
      "is_admin password_hash +password_hash",
    );

    expect(result.errorResponse).toBeUndefined();
    expect(result.userId).toBe("507f1f77bcf86cd799439011");
    expect(result.user?.is_admin).toBe(true);
    expect(mocks.userFindById).toHaveBeenCalledTimes(1);

    const selectArg = String(mocks.select.mock.calls[0][0]);
    const selectedFields = selectArg.split(/\s+/);
    expect(selectedFields).toContain("_id");
    expect(selectedFields).toContain("auth_version");
    expect(selectedFields).toContain("is_admin");
    expect(selectedFields).not.toContain("password_hash");
    expect(selectedFields).not.toContain("+password_hash");
    expect(mocks.lean).toHaveBeenCalledTimes(1);
  });

  it("keeps requireAuthUserId backward compatible", async () => {
    const req = new NextRequest("https://chronicle.test/api/media");
    const result = await requireAuthUserId(req);

    expect(result).toEqual({ userId: "507f1f77bcf86cd799439011" });
    expect(mocks.select).toHaveBeenCalledWith("_id auth_version");
  });

  it("reuses cached auth user briefly and re-queries after invalidation", async () => {
    const req = new NextRequest("https://chronicle.test/api/media");
    await requireAuthUserId(req);
    await requireAuthUserId(req);
    expect(mocks.userFindById).toHaveBeenCalledTimes(1);

    invalidateAuthUserCache("507f1f77bcf86cd799439011");
    await requireAuthUserId(req);
    expect(mocks.userFindById).toHaveBeenCalledTimes(2);
  });

  it("always reads is_admin fresh from MongoDB instead of caching privileges", async () => {
    const req = new NextRequest("https://chronicle.test/api/novels");
    await requireAuthUser(req, "is_admin");
    await requireAuthUser(req, "is_admin");
    expect(mocks.userFindById).toHaveBeenCalledTimes(2);
  });
});
