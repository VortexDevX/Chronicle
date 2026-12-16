import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

vi.mock("bcryptjs", () => ({
  default: { hash: vi.fn().mockResolvedValue("hashed-password") },
}));

vi.mock("@/lib/db", () => ({
  connectDB: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
  requireAuthUser: vi.fn(),
  requireAuthUserId: vi.fn(),
}));

vi.mock("@/lib/models", () => ({
  User: {
    findOne: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
  },
  PushDevice: {
    deleteOne: vi.fn(),
  },
}));

vi.mock("@/lib/config", () => ({
  getRequiredEnv: vi.fn().mockReturnValue("secret"),
}));

vi.mock("@/lib/auth", () => ({
  signAuthToken: vi.fn().mockReturnValue("signed-token"),
  getAuthTokenClaims: vi.fn().mockReturnValue(null),
}));

vi.mock("@/lib/log", () => ({
  logInternalError: vi.fn(),
}));

vi.mock("@/lib/verification", () => ({
  createAndSendVerificationEmail: vi.fn().mockResolvedValue(true),
}));

import { User } from "@/lib/models";
import { requireAuthUser } from "@/lib/guards";
import { getRequiredEnv } from "@/lib/config";
import { createAndSendVerificationEmail } from "@/lib/verification";
import bcrypt from "bcryptjs";

const findOneMock = User.findOne as unknown as ReturnType<typeof vi.fn>;
const findByIdMock = User.findById as unknown as ReturnType<typeof vi.fn>;
const createMock = User.create as unknown as ReturnType<typeof vi.fn>;
const requireAuthUserMock = requireAuthUser as unknown as ReturnType<typeof vi.fn>;
const getRequiredEnvMock = getRequiredEnv as unknown as ReturnType<typeof vi.fn>;
const bcryptHashMock = bcrypt.hash as unknown as ReturnType<typeof vi.fn>;
const createAndSendMock = createAndSendVerificationEmail as unknown as ReturnType<typeof vi.fn>;

describe("auth API route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRequiredEnvMock.mockReturnValue("secret");
  });

  it("does not mark registration email as verified", async () => {
    findOneMock.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    createMock.mockResolvedValue({
      _id: "507f1f77bcf86cd799439011",
      auth_version: 0,
    });

    const res = await POST(
      new NextRequest("https://chronicle.example/api/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          username: "reader",
          email: "reader@example.com",
          password: "secret123",
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "reader@example.com",
        email_verified_at: null,
      }),
    );
    expect(createAndSendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "reader@example.com",
        username: "reader",
        isWelcome: true,
      }),
    );
    const cookie = res.cookies.get("auth_token");
    expect(cookie?.value).toBe("signed-token");
    expect(cookie?.maxAge).toBe(30 * 24 * 60 * 60);
    expect(cookie?.expires).toBeInstanceOf(Date);
  });

  it("rejects missing JWT_SECRET before creating a user in register or querying in login", async () => {
    getRequiredEnvMock.mockImplementation(() => {
      throw new Error("Missing required environment variable: JWT_SECRET");
    });

    const regRes = await POST(
      new NextRequest("https://chronicle.example/api/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          username: "reader",
          email: "reader@example.com",
          password: "secret123",
        }),
      }),
    );
    expect(regRes.status).toBe(500);
    expect(createMock).not.toHaveBeenCalled();
    expect(bcryptHashMock).not.toHaveBeenCalled();

    const loginRes = await POST(
      new NextRequest("https://chronicle.example/api/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "login",
          username: "reader",
          password: "secret123",
        }),
      }),
    );
    expect(loginRes.status).toBe(500);
    expect(findOneMock).not.toHaveBeenCalled();
  });

  it("returns 409 EMAIL_TAKEN or USERNAME_TAKEN on User.create E11000 race", async () => {
    findOneMock.mockResolvedValue(null);
    createMock.mockRejectedValueOnce(
      Object.assign(new Error("E11000"), { code: 11000, keyPattern: { email: 1 } }),
    );

    const emailDupRes = await POST(
      new NextRequest("https://chronicle.example/api/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          username: "reader1",
          email: "dup@example.com",
          password: "secret123",
        }),
      }),
    );
    expect(emailDupRes.status).toBe(409);
    expect((await emailDupRes.json()).code).toBe("EMAIL_TAKEN");

    createMock.mockRejectedValueOnce(
      Object.assign(new Error("E11000"), { code: 11000, keyPattern: { username: 1 } }),
    );
    const userDupRes = await POST(
      new NextRequest("https://chronicle.example/api/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          username: "dupuser",
          email: "fresh@example.com",
          password: "secret123",
        }),
      }),
    );
    expect(userDupRes.status).toBe(409);
    expect((await userDupRes.json()).code).toBe("USERNAME_TAKEN");
  });

  it("clears auth_token cookie on logout with maxAge 0 and expires Date", async () => {
    const res = await POST(
      new NextRequest("https://chronicle.example/api/auth", {
        method: "POST",
        body: JSON.stringify({ action: "logout" }),
      }),
    );

    expect(res.status).toBe(200);
    const cookie = res.cookies.get("auth_token");
    expect(cookie?.value).toBe("");
    expect(cookie?.maxAge).toBe(0);
    expect(cookie?.expires).toEqual(new Date(0));
  });

  it("GET uses single requireAuthUser query without password_hash or redundant User.findById", async () => {
    requireAuthUserMock.mockResolvedValue({
      userId: "507f1f77bcf86cd799439011",
      user: {
        _id: "507f1f77bcf86cd799439011",
        username: "reader",
        email: "reader@example.com",
        avatar_object_key: "chronicle/avatars/507f1f77bcf86cd799439011/abc.webp",
        auth_version: 1,
      },
    });

    const res = await GET(new NextRequest("https://chronicle.example/api/auth"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(requireAuthUserMock).toHaveBeenCalledWith(
      expect.any(NextRequest),
      "username email avatar_object_key auth_version",
    );
    expect(findByIdMock).not.toHaveBeenCalled();
    expect(body.data).toEqual({
      username: "reader",
      email: "reader@example.com",
      avatar_url: "/api/profile/avatar?v=abc.webp",
      loggedIn: true,
      userId: "507f1f77bcf86cd799439011",
    });
  });
});
