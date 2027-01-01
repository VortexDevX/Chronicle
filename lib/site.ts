const FALLBACK_SITE_URL = "https://chroniclex.vercel.app";

function normalizeSiteUrl(value: string | undefined) {
  if (!value) return FALLBACK_SITE_URL;

  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return FALLBACK_SITE_URL;
    }

    return `${url.protocol}//${url.host}`;
  } catch {
    return FALLBACK_SITE_URL;
  }
}

export const siteConfig = {
  name: "Chronicle X",
  shortName: "Chronicle",
  url: normalizeSiteUrl(process.env.NEXT_PUBLIC_APP_URL),
  description:
    "Hosted personal media tracking platform with automatic manhwa and donghua release tracking, push and Telegram alerts, manual anime and light novel tracking, shelves, stats, and a built-in novel reading room.",
  creator: "VortexDevX",
  creatorUrl: "https://github.com/VortexDevX",
  updatedAt: "2027-01-01",
} as const;

export function absoluteUrl(path = "/") {
  return new URL(path, `${siteConfig.url}/`).toString();
}
