import { stat } from "node:fs/promises";
import path from "node:path";
import {
  ANDROID_APK_DOWNLOAD_PATH,
  GITHUB_LATEST_RELEASE_API,
  androidRelease,
  formatApkSize,
  parseGitHubAndroidRelease,
  type AndroidReleaseInfo,
} from "@/lib/androidReleaseMeta";

export {
  ANDROID_APK_DOWNLOAD_PATH,
  GITHUB_LATEST_RELEASE_API,
  androidRelease,
  formatApkSize,
  parseGitHubAndroidRelease,
  type AndroidReleaseInfo,
};

const GITHUB_RELEASE_TIMEOUT_MS = 3_000;

/**
 * Resolve Android release metadata from a local public APK when present,
 * otherwise fetch from GitHub Releases with caching and static fallback.
 */
export async function getAndroidRelease({
  fresh = false,
}: { fresh?: boolean } = {}): Promise<AndroidReleaseInfo> {
  try {
    const localApkPath = path.join(process.cwd(), "public", "downloads", "chronicle.apk");
    const fileStat = await stat(localApkPath);
    if (fileStat.isFile() && fileStat.size > 0) {
      return {
        ...androidRelease,
        bytes: fileStat.size,
        size: formatApkSize(fileStat.size),
        publishedAt: fileStat.mtime.toISOString(),
        downloadUrl: ANDROID_APK_DOWNLOAD_PATH,
      };
    }
  } catch {
    // Local APK absent; resolve from GitHub Releases.
  }

  try {
    const cacheOptions = fresh ? { cache: "no-store" as const } : { next: { revalidate: 3600 } };
    const response = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Chronicle-Web",
      },
      signal: AbortSignal.timeout(GITHUB_RELEASE_TIMEOUT_MS),
      ...cacheOptions,
    });

    if (!response.ok) {
      return androidRelease;
    }

    const payload: unknown = await response.json();
    return parseGitHubAndroidRelease(payload) ?? androidRelease;
  } catch {
    return androidRelease;
  }
}
