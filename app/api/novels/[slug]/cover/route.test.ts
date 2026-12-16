import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuthUser: vi.fn(),
  novelFindOne: vi.fn(),
  getObject: vi.fn(),
  imageType: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({
  requireAuthUser: mocks.requireAuthUser,
}));
vi.mock("@/lib/novels/models/Novel", () => ({
  default: {
    findOne: mocks.novelFindOne,
  },
}));
vi.mock("@/lib/novels/storage/r2", () => ({
  getObject: mocks.getObject,
}));
vi.mock("@/lib/novels/storage/verify", () => ({
  imageType: mocks.imageType,
}));

import { GET } from "./route";

describe("GET /api/novels/[slug]/cover", () => {
  const userId = "507f1f77bcf86cd799439011";
  const sha256 = "a".repeat(64);
  const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuthUser.mockResolvedValue({ userId, user: { _id: userId } });
    mocks.imageType.mockReturnValue("image/png");
    mocks.getObject.mockResolvedValue(pngBytes);
    const select = vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        coverObjectKey: "novels/test-novel/cover.png",
        coverSha256: sha256,
      }),
    });
    mocks.novelFindOne.mockReturnValue({ select });
  });

  it("returns 304 Not Modified without calling R2 getObject when If-None-Match matches", async () => {
    const req = new NextRequest("https://chronicle.test/api/novels/test-novel/cover", {
      headers: { "if-none-match": `"${sha256}"` },
    });
    const res = await GET(req, { params: Promise.resolve({ slug: "test-novel" }) });

    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe(`"${sha256}"`);
    expect(res.headers.get("cache-control")).toBe(
      "private, max-age=86400, stale-while-revalidate=604800",
    );
    expect(mocks.getObject).not.toHaveBeenCalled();
  });

  it("returns 200 with ETag, cache headers, and nosniff when cache misses", async () => {
    const req = new NextRequest("https://chronicle.test/api/novels/test-novel/cover");
    const res = await GET(req, { params: Promise.resolve({ slug: "test-novel" }) });

    expect(res.status).toBe(200);
    expect(mocks.getObject).toHaveBeenCalledWith("novels/test-novel/cover.png");
    expect(res.headers.get("etag")).toBe(`"${sha256}"`);
    expect(res.headers.get("cache-control")).toBe(
      "private, max-age=86400, stale-while-revalidate=604800",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-type")).toBe("image/png");
  });

  it("computes fallback ETag from coverObjectKey when coverSha256 is absent", async () => {
    mocks.novelFindOne.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          coverObjectKey: "novels/test-novel/cover.png",
        }),
      }),
    });

    const first = await GET(new NextRequest("https://chronicle.test/api/novels/test-novel/cover"), {
      params: Promise.resolve({ slug: "test-novel" }),
    });
    const etag = first.headers.get("etag");
    expect(etag).toMatch(/^"[a-f0-9]{64}"$/);

    mocks.getObject.mockClear();
    const second = await GET(
      new NextRequest("https://chronicle.test/api/novels/test-novel/cover", {
        headers: { "if-none-match": etag! },
      }),
      { params: Promise.resolve({ slug: "test-novel" }) },
    );
    expect(second.status).toBe(304);
    expect(mocks.getObject).not.toHaveBeenCalled();
  });
});
