import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fsMocks = vi.hoisted(() => ({
  stat: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  stat: fsMocks.stat,
  default: { stat: fsMocks.stat },
}));

import {
  ANDROID_APK_DOWNLOAD_PATH,
  GITHUB_LATEST_RELEASE_API,
  androidRelease,
  formatApkSize,
  getAndroidRelease,
  parseGitHubAndroidRelease,
} from "@/lib/androidRelease";

describe("androidRelease", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const missingErr = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    fsMocks.stat.mockRejectedValue(missingErr);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats APK byte sizes cleanly", () => {
    expect(formatApkSize(755_757)).toBe("738 KB");
    expect(formatApkSize(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(formatApkSize(0)).toBe(androidRelease.size);
  });

  it("parses valid GitHub release metadata with chronicle.apk asset", () => {
    const parsed = parseGitHubAndroidRelease({
      tag_name: "v1.2.3",
      published_at: "2026-11-01T10:00:00Z",
      assets: [
        {
          name: "chronicle.apk.sha256",
          size: 80,
          updated_at: "2026-11-01T10:00:00Z",
        },
        {
          name: "chronicle.apk",
          size: 1_572_864,
          updated_at: "2026-11-01T10:00:05Z",
        },
      ],
    });

    expect(parsed).toEqual({
      version: "1.2.3",
      versionCode: androidRelease.versionCode,
      size: "1.5 MB",
      bytes: 1_572_864,
      publishedAt: "2026-11-01T10:00:00Z",
      downloadUrl: ANDROID_APK_DOWNLOAD_PATH,
    });
  });

  it("uses local APK metadata when public/downloads/chronicle.apk exists", async () => {
    const mtime = new Date("2026-10-01T00:00:00.000Z");
    fsMocks.stat.mockResolvedValue({
      isFile: () => true,
      size: 755_757,
      mtime,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const release = await getAndroidRelease();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(release).toMatchObject({
      version: androidRelease.version,
      size: "738 KB",
      bytes: 755_757,
      publishedAt: "2026-10-01T00:00:00.000Z",
      downloadUrl: ANDROID_APK_DOWNLOAD_PATH,
    });
  });

  it("fetches GitHub latest release when local APK is absent", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          tag_name: "v1.4.0",
          published_at: "2026-12-01T12:00:00Z",
          assets: [{ name: "chronicle.apk", size: 819_200 }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const release = await getAndroidRelease();

    expect(fetchMock).toHaveBeenCalledWith(
      GITHUB_LATEST_RELEASE_API,
      expect.objectContaining({
        next: { revalidate: 3600 },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(release.version).toBe("1.4.0");
    expect(release.size).toBe("800 KB");
    expect(release.bytes).toBe(819_200);
    expect(release.downloadUrl).toBe(ANDROID_APK_DOWNLOAD_PATH);
  });

  it("can fetch fresh release metadata for the settings panel", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          tag_name: "v1.1.4",
          assets: [{ name: "chronicle.apk", size: 746_742 }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const release = await getAndroidRelease({ fresh: true });

    expect(fetchMock).toHaveBeenCalledWith(
      GITHUB_LATEST_RELEASE_API,
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(release.version).toBe("1.1.4");
  });

  it("falls back gracefully to static metadata when GitHub API fails or rate-limits", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("rate limited", { status: 403 })),
    );

    const rateLimited = await getAndroidRelease();
    expect(rateLimited).toEqual(androidRelease);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network offline")));

    const offline = await getAndroidRelease();
    expect(offline).toEqual(androidRelease);
  });
});
