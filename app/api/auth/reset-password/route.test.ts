import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  enforceRateLimit: vi.fn(),
  bcryptHash: vi.fn(),
  tokenFindOneAndUpdate: vi.fn(),
  userFindByIdAndUpdate: vi.fn(),
  logInternalError: vi.fn(),
}));

vi.mock("bcryptjs", () => ({
  default: { hash: mocks.bcryptHash },
}));
vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/guards", () => ({ enforceRateLimit: mocks.enforceRateLimit }));
vi.mock("@/lib/rateLimit", () => ({ getClientIp: () => "198.51.100.1" }));
vi.mock("@/lib/models", () => ({
  PasswordResetToken: {
    findOneAndUpdate: mocks.tokenFindOneAndUpdate,
  },
  User: {
    findByIdAndUpdate: mocks.userFindByIdAndUpdate,
  },
}));
vi.mock("@/lib/log", () => ({ logInternalError: mocks.logInternalError }));

import { POST } from "./route";

function resetReq(token = "raw-reset-token", password = "newpassword123") {
  return new NextRequest("https://chronicle.test/api/auth/reset-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
}

describe("POST /api/auth/reset-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.enforceRateLimit.mockResolvedValue({ allowed: true });
    mocks.bcryptHash.mockResolvedValue("new-bcrypt-hash");
    mocks.userFindByIdAndUpdate.mockReturnValue({
      select: vi.fn().mockResolvedValue({ _id: "user-1" }),
    });
  });

  it("atomically claims the reset token before hashing password", async () => {
    const callOrder: string[] = [];
    mocks.tokenFindOneAndUpdate.mockImplementation(async () => {
      callOrder.push("claimToken");
      return { _id: "tok-1", user_id: "user-1" };
    });
    mocks.bcryptHash.mockImplementation(async () => {
      callOrder.push("bcryptHash");
      return "hashed";
    });

    const res = await POST(resetReq());
    expect(res.status).toBe(200);
    expect(callOrder).toEqual(["claimToken", "bcryptHash"]);
    expect(mocks.tokenFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        used_at: null,
        expires_at: { $gt: expect.any(Date) },
      }),
      { $set: { used_at: expect.any(Date) } },
      { new: true },
    );
  });

  it("prevents replay when token was already claimed by another concurrent request", async () => {
    mocks.tokenFindOneAndUpdate
      .mockResolvedValueOnce({ _id: "tok-1", user_id: "user-1" })
      .mockResolvedValueOnce(null);

    const [first, second] = await Promise.all([POST(resetReq()), POST(resetReq())]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(400);
    expect(mocks.bcryptHash).toHaveBeenCalledOnce();
    expect(mocks.userFindByIdAndUpdate).toHaveBeenCalledOnce();
  });
});
