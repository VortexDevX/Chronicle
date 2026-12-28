export type AndroidReleaseInfo = {
  version: string;
  versionCode: number;
  size: string;
  bytes: number;
  publishedAt: string | null;
  downloadUrl: string;
};

export const ANDROID_APK_DOWNLOAD_PATH = "/downloads/chronicle.apk";
export const GITHUB_LATEST_RELEASE_API =
  "https://api.github.com/repos/VortexDevX/Chronicle/releases/latest";

export const androidRelease: AndroidReleaseInfo = {
  version: "1.1.4",
  versionCode: 11,
  size: "729 KB",
  bytes: 746742,
  publishedAt: null,
  downloadUrl: ANDROID_APK_DOWNLOAD_PATH,
};

/** Format an APK byte size into human-readable KB or MB units. */
export function formatApkSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return androidRelease.size;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type GitHubReleaseAsset = {
  name?: unknown;
  size?: unknown;
  updated_at?: unknown;
};

type GitHubReleasePayload = {
  tag_name?: unknown;
  published_at?: unknown;
  assets?: unknown;
};

/** Parse GitHub latest release API payload into AndroidReleaseInfo, or null if malformed/missing APK. */
export function parseGitHubAndroidRelease(payload: unknown): AndroidReleaseInfo | null {
  if (!payload || typeof payload !== "object") return null;

  const { tag_name, published_at, assets } = payload as GitHubReleasePayload;
  if (typeof tag_name !== "string" || !tag_name.trim()) return null;
  if (!Array.isArray(assets)) return null;

  const normalizedAssets = assets.filter((item): item is GitHubReleaseAsset =>
    Boolean(item && typeof item === "object"),
  );
  const apkAsset =
    normalizedAssets.find(
      (asset) => typeof asset.name === "string" && asset.name.toLowerCase() === "chronicle.apk",
    ) ||
    normalizedAssets.find(
      (asset) => typeof asset.name === "string" && asset.name.toLowerCase().endsWith(".apk"),
    );

  if (
    !apkAsset ||
    typeof apkAsset.size !== "number" ||
    !Number.isFinite(apkAsset.size) ||
    apkAsset.size <= 0
  ) {
    return null;
  }

  const version = tag_name.trim().replace(/^v/i, "");
  if (!version) return null;

  const publishedAt =
    typeof published_at === "string"
      ? published_at
      : typeof apkAsset.updated_at === "string"
        ? apkAsset.updated_at
        : null;

  return {
    version,
    versionCode: androidRelease.versionCode,
    size: formatApkSize(apkAsset.size),
    bytes: apkAsset.size,
    publishedAt,
    downloadUrl: ANDROID_APK_DOWNLOAD_PATH,
  };
}
