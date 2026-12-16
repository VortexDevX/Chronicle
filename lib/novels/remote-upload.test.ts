import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireNovelUploader: vi.fn(),
  novelInit: vi.fn(),
  novelFindOne: vi.fn(),
  novelCreate: vi.fn(),
  novelUpdateOne: vi.fn(),
  chapterInit: vi.fn(),
  chapterFind: vi.fn(),
  chapterUpdateOne: vi.fn(),
  verifyObject: vi.fn(),
  createUploadUrl: vi.fn(),
  ensureNovelLibrary: vi.fn(),
}));

vi.mock("./upload", () => ({
  requireNovelUploader: mocks.requireNovelUploader,
  NovelUploadError: class NovelUploadError extends Error {
    constructor(
      message: string,
      public status = 400,
    ) {
      super(message);
    }
  },
  generateSlug: (title: string) =>
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, ""),
}));
vi.mock("./models/Novel", () => ({
  default: {
    init: mocks.novelInit,
    findOne: mocks.novelFindOne,
    create: mocks.novelCreate,
    updateOne: mocks.novelUpdateOne,
  },
}));
vi.mock("./models/Chapter", () => ({
  default: {
    init: mocks.chapterInit,
    find: mocks.chapterFind,
    updateOne: mocks.chapterUpdateOne,
  },
}));
vi.mock("./storage/r2", () => ({
  createUploadUrl: mocks.createUploadUrl,
}));
vi.mock("./storage/verify", () => ({
  hash: () => "f".repeat(64),
  verifyObject: mocks.verifyObject,
}));
vi.mock("./library", () => ({
  ensureNovelLibrary: mocks.ensureNovelLibrary,
}));

describe("remoteUpload efficiency", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.requireNovelUploader.mockResolvedValue({
      session: { userId: "507f1f77bcf86cd799439011" },
    });
    mocks.novelInit.mockResolvedValue(undefined);
    mocks.chapterInit.mockResolvedValue(undefined);
    mocks.novelCreate.mockResolvedValue({});
    mocks.chapterUpdateOne.mockResolvedValue({});
  });

  it("initializes NovelModel indexes once per process and stores canonical coverImage route", async () => {
    const { remoteUpload } = await import("./remote-upload");
    mocks.novelFindOne.mockResolvedValue(null);

    const makeReq = (title: string) =>
      new Request("https://chronicle.test/api/novels/upload/prepare", {
        method: "POST",
        body: JSON.stringify({
          title,
          author: "Author",
          description: "",
          genres: ["Fantasy"],
          status: "ongoing",
          cover: { extension: "png", size: 1024, sha256: "a".repeat(64) },
        }),
      });

    const first = await remoteUpload(makeReq("First Novel"), "prepare");
    const second = await remoteUpload(makeReq("Second Novel"), "prepare");

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(mocks.novelInit).toHaveBeenCalledTimes(1);
    expect(mocks.novelCreate).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        slug: "first-novel",
        coverImage: "/api/novels/first-novel/cover",
      }),
    );
  });

  it("verifies unverified chapters concurrently with bounded concurrency of 4", async () => {
    const { remoteUpload } = await import("./remote-upload");
    mocks.novelFindOne.mockResolvedValue({
      _id: "novel-1",
      slug: "batch-novel",
      uploadState: "uploading",
      expectedChapters: 8,
    });
    const chapters = Array.from({ length: 8 }, (_, idx) => ({
      _id: `ch-${idx + 1}`,
      number: idx + 1,
      objectKey: `novels/batch-novel/chapters/00000${idx + 1}.txt`,
      bytes: 12,
      sha256: "b".repeat(64),
      verified: false,
    }));
    mocks.chapterFind.mockReturnValue({
      sort: vi.fn().mockResolvedValue(chapters),
    });

    let active = 0;
    let maxActive = 0;
    mocks.verifyObject.mockImplementation(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active -= 1;
      return Buffer.from("Chapter text");
    });

    const res = await remoteUpload(
      new Request("https://chronicle.test/api/novels/upload/complete", {
        method: "POST",
        body: JSON.stringify({
          slug: "batch-novel",
          totalChapters: 8,
          finalize: false,
          start: 1,
          count: 8,
        }),
      }),
      "complete",
    );

    expect(res.status).toBe(200);
    expect(mocks.verifyObject).toHaveBeenCalledTimes(8);
    expect(maxActive).toBeGreaterThan(1);
    expect(maxActive).toBeLessThanOrEqual(4);
  });
});
