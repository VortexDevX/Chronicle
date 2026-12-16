import * as cheerio from "cheerio";
import {
  collectChapterNumbers,
  extractEpisodeNumberFromText,
  GENERIC_CHAPTER_SELECTORS,
  getRuleForHost,
} from "@/lib/scraper";
import {
  BROWSER_HEADERS,
  FETCH_TIMEOUT_MS,
  fetchManhuafastChapters,
  fetchTrackerUrlHtml,
  getFetchTimeoutMs,
  normalizeHost,
  type MediaTypeSupported,
  type ScrapeTrackerOptions,
} from "@/lib/trackerTransport";

export { fetchTrackerUrlHtml, type MediaTypeSupported, type ScrapeTrackerOptions };

async function scrapeManhwaTrackerUrl(
  trackerUrl: string,
  options: ScrapeTrackerOptions,
): Promise<number | null> {
  const host = new URL(trackerUrl).host;
  let resolvedUrl = trackerUrl;
  let html: string;

  if (host === "manhuafast.com" || host === "www.manhuafast.com") {
    html = await fetchManhuafastChapters(resolvedUrl, options);
  } else {
    const fetched = await fetchTrackerUrlHtml(trackerUrl, options);
    html = fetched.html;
    resolvedUrl = fetched.resolvedUrl;
  }

  const $ = cheerio.load(html);
  const preferredSelectors = getRuleForHost(host)?.selectors || GENERIC_CHAPTER_SELECTORS;
  let chapterNumbers = collectChapterNumbers($, resolvedUrl, preferredSelectors);

  if (chapterNumbers.length === 0 && preferredSelectors !== GENERIC_CHAPTER_SELECTORS) {
    chapterNumbers = collectChapterNumbers($, resolvedUrl, GENERIC_CHAPTER_SELECTORS);
  }

  if (chapterNumbers.length === 0) {
    throw new Error("No chapter numbers found in DOM");
  }
  return Math.max(...chapterNumbers);
}

async function scrapeDonghuaTrackerUrl(
  trackerUrl: string,
  options: ScrapeTrackerOptions,
): Promise<number | null> {
  const host = normalizeHost(new URL(trackerUrl).host);
  const isAnimexin = host.includes("animexin");
  const fetched = await fetchTrackerUrlHtml(trackerUrl, {
    ...options,
    headers: {
      ...BROWSER_HEADERS,
      Referer: isAnimexin ? "https://animexin.dev/" : trackerUrl,
    },
    timeoutMs: isAnimexin ? FETCH_TIMEOUT_MS : getFetchTimeoutMs(trackerUrl),
    custom403Message: isAnimexin
      ? "HTTP 403 Forbidden: animexin is Cloudflare protected."
      : undefined,
  });

  const $ = cheerio.load(fetched.html);
  const candidates: number[] = [];

  $(".epcur.epcurlast").each((_i, el) => {
    const num = extractEpisodeNumberFromText($(el).text().trim());
    if (num !== null) candidates.push(num);
  });

  const lastInepcx = $(".lastend .inepcx").last();
  if (lastInepcx.length) {
    const text = lastInepcx.find(".epcur").last().text().trim() || lastInepcx.text().trim();
    const num = extractEpisodeNumberFromText(text);
    if (num !== null) candidates.push(num);
  }

  $("span.epcur").each((_i, el) => {
    const num = extractEpisodeNumberFromText($(el).text().trim());
    if (num !== null) candidates.push(num);
  });

  const preferredSelectors = getRuleForHost(host)?.selectors || GENERIC_CHAPTER_SELECTORS;
  let numbers = collectChapterNumbers($, fetched.resolvedUrl, preferredSelectors);
  if (numbers.length === 0 && preferredSelectors !== GENERIC_CHAPTER_SELECTORS) {
    numbers = collectChapterNumbers($, fetched.resolvedUrl, GENERIC_CHAPTER_SELECTORS);
  }
  candidates.push(...numbers);

  if (candidates.length === 0) {
    const mainContainer =
      ["main", "article", ".bixbox", ".eplister", "body"]
        .map((selector) => $(selector).first())
        .find((el) => el.length > 0) ?? $.root();
    const mainText = mainContainer.text();
    const episodeMatches = mainText.matchAll(
      /(?:Episode\s+(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:\[[^\]]+\]\s*)?Episode)/gi,
    );
    for (const match of episodeMatches) {
      const raw = match[1] || match[2];
      const num = parseFloat(raw);
      if (Number.isFinite(num) && num > 0 && num < 10000) {
        candidates.push(num);
      }
    }
  }

  if (candidates.length === 0) {
    const urlEpisodeMatch = trackerUrl.match(/episode-(\d+(?:\.\d+)?)/i);
    if (urlEpisodeMatch) {
      const num = parseFloat(urlEpisodeMatch[1]);
      if (Number.isFinite(num) && num > 0 && num < 10000) {
        candidates.push(num);
      }
    }
  }

  if (candidates.length > 0) {
    return Math.max(...candidates);
  }

  throw new Error("No episode numbers found on page");
}

export async function scrapeTrackerUrl(
  trackerUrl: string,
  mediaType: MediaTypeSupported,
  options: ScrapeTrackerOptions = {},
): Promise<number | null> {
  try {
    if (mediaType === "Donghua") {
      return await scrapeDonghuaTrackerUrl(trackerUrl, options);
    }
    return await scrapeManhwaTrackerUrl(trackerUrl, options);
  } catch (error) {
    throw new Error(`Scraper failed [${mediaType}]: ${getErrorMessage(error)}`);
  }
}

export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown_error";
}

export function isTransientScrapeError(error: unknown): boolean {
  const message = getErrorMessage(error).toLowerCase();
  return (
    message.includes("fetch timeout") ||
    message.includes("scrape cancelled by caller") ||
    message.includes("fetch_retry_failed") ||
    message.includes("http 429") ||
    /http 5\d\d/.test(message)
  );
}
