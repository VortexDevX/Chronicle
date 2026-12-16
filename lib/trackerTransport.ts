import {
  assertSafePublicUrl,
  MAX_SAFE_FETCH_BYTES,
  readResponseTextWithLimit,
  ResponseTooLargeError,
  safeServerFetch,
  SafeServerFetchResult,
  SsrfBlockedError,
} from "@/lib/safeServerFetch";

export const FETCH_TIMEOUT_MS = 12_000;
const FETCH_RETRY_ATTEMPTS = 2;
const FETCH_RETRY_BASE_DELAY_MS = 900;
const SLOW_HOST_TIMEOUT_MS = 20_000;
const SLOW_HOSTS = new Set(["arenascan.com", "magicemperors.com"]);

export const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
  Referer: "https://www.google.com/",
};

export type MediaTypeSupported = "Manhwa" | "Donghua";

export type ScrapeTrackerOptions = {
  signal?: AbortSignal;
  retryAttempts?: number;
};

export type FetchTrackerHtmlOptions = ScrapeTrackerOptions & {
  headers?: Record<string, string>;
  timeoutMs?: number;
  custom403Message?: string;
};

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error("Scrape cancelled by caller");
  }
}

function isNonRetryableFetchError(err: unknown): boolean {
  if (err instanceof SsrfBlockedError || err instanceof ResponseTooLargeError) {
    return true;
  }
  return err instanceof Error && err.message === "Scrape cancelled by caller";
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Scrape cancelled by caller"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchOperatorEndpointWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  signal?.addEventListener("abort", abortFromCaller, { once: true });
  if (signal?.aborted) controller.abort();

  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      if (signal?.aborted) throw new Error("Scrape cancelled by caller");
      throw new Error(`Fetch timeout after ${timeoutMs}ms for ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abortFromCaller);
  }
}

function shouldRetryStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

export function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

export function getFetchTimeoutMs(url: string): number {
  try {
    const host = normalizeHost(new URL(url).host);
    return SLOW_HOSTS.has(host) ? SLOW_HOST_TIMEOUT_MS : FETCH_TIMEOUT_MS;
  } catch {
    return FETCH_TIMEOUT_MS;
  }
}

async function fetchSafeWithRetry(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
  timeoutMs = FETCH_TIMEOUT_MS,
  options: ScrapeTrackerOptions = {},
): Promise<SafeServerFetchResult> {
  let lastError: Error | null = null;
  const retryAttempts = Math.min(
    FETCH_RETRY_ATTEMPTS,
    Math.max(0, Math.floor(options.retryAttempts ?? FETCH_RETRY_ATTEMPTS)),
  );

  for (let attempt = 0; attempt <= retryAttempts; attempt++) {
    throwIfAborted(options.signal);
    try {
      const res = await safeServerFetch(url, {
        method: init.method,
        headers: init.headers,
        body: init.body,
        timeoutMs,
        maxBytes: MAX_SAFE_FETCH_BYTES,
        signal: options.signal,
      });

      if (res.ok || !shouldRetryStatus(res.status) || attempt === retryAttempts) {
        return res;
      }

      await res.cancel();
      lastError = new Error(`HTTP ${res.status}: ${res.statusText}`);
    } catch (err) {
      if (isNonRetryableFetchError(err)) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error("fetch_error");
      if (attempt === retryAttempts) break;
    }

    const jitterMs = Math.floor(Math.random() * 250);
    const delayMs = FETCH_RETRY_BASE_DELAY_MS * Math.pow(2, attempt) + jitterMs;
    await sleep(delayMs, options.signal);
  }

  throw lastError || new Error("fetch_retry_failed");
}

type ProxyResult = {
  html: string;
  resolvedUrl: string;
};

async function fetchViaVpsProxy(
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
  options: ScrapeTrackerOptions = {},
): Promise<ProxyResult | null> {
  await assertSafePublicUrl(url);

  const proxyEndpoint = process.env.CHRONICLE_SCRAPER_PROXY_URL;
  const proxyKey = process.env.CHRONICLE_SCRAPER_PROXY_KEY;

  if (!proxyEndpoint || !proxyKey) {
    return null;
  }

  try {
    const res = await fetchOperatorEndpointWithTimeout(
      proxyEndpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-chronicle-proxy-key": proxyKey,
        },
        body: JSON.stringify({
          url,
          method: init?.method || "GET",
          headers: init?.headers,
          body: init?.body,
        }),
      },
      FETCH_TIMEOUT_MS,
      options.signal,
    );

    if (res.ok) {
      const rawJson = await readResponseTextWithLimit(res, MAX_SAFE_FETCH_BYTES, options.signal);
      const data = JSON.parse(rawJson) as {
        ok?: boolean;
        status?: number;
        resolvedUrl?: string;
        body?: string;
      };
      if (data.ok && typeof data.body === "string" && data.body.length > 50) {
        return {
          html: data.body,
          resolvedUrl: data.resolvedUrl || url,
        };
      }
    } else {
      await res.body?.cancel().catch(() => {});
    }
  } catch (err) {
    if (isNonRetryableFetchError(err)) {
      throw err;
    }
  }

  return null;
}

async function fetchProxyContent(
  url: string,
  options: ScrapeTrackerOptions = {},
): Promise<ProxyResult | null> {
  await assertSafePublicUrl(url);

  const vpsResult = await fetchViaVpsProxy(url, undefined, options);
  if (vpsResult) {
    return vpsResult;
  }

  const proxyUrl = `https://r.jina.ai/${url}`;

  try {
    const res = await safeServerFetch(proxyUrl, {
      headers: {
        "x-return-format": "html",
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: MAX_SAFE_FETCH_BYTES,
      signal: options.signal,
    });
    if (res.ok) {
      const text = await res.text();
      if (text && text.length > 500 && !text.includes("window.location.hostname !==")) {
        return { html: text, resolvedUrl: url };
      }
    } else {
      await res.cancel();
    }
  } catch (err) {
    if (err instanceof Error && err.message === "Scrape cancelled by caller") {
      throw err;
    }
  }

  try {
    const mdRes = await safeServerFetch(proxyUrl, {
      headers: {
        Accept: "text/plain,*/*;q=0.8",
      },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: MAX_SAFE_FETCH_BYTES,
      signal: options.signal,
    });
    if (mdRes.ok) {
      const mdText = await mdRes.text();
      if (mdText && mdText.length > 50) {
        return { html: mdText, resolvedUrl: url };
      }
    } else {
      await mdRes.cancel();
    }
  } catch (err) {
    if (err instanceof Error && err.message === "Scrape cancelled by caller") {
      throw err;
    }
  }

  return null;
}

/** Shared HTML transport for source adapters. Keeps timeout, retry, SSRF, and abort behaviour central. */
export async function fetchTrackerUrlHtml(
  url: string,
  options: FetchTrackerHtmlOptions = {},
): Promise<{ html: string; resolvedUrl: string }> {
  const timeoutMs = options.timeoutMs ?? getFetchTimeoutMs(url);
  const headers = options.headers ?? BROWSER_HEADERS;
  const host = normalizeHost(new URL(url).host);

  try {
    const res = await fetchSafeWithRetry(url, { headers }, timeoutMs, options);
    if (res.status === 403 || res.status === 503) {
      await res.cancel();
      const proxyResult = await fetchProxyContent(url, options);
      if (proxyResult) {
        return proxyResult;
      }
      throw new Error(options.custom403Message || `HTTP 403 Forbidden on ${host}`);
    }
    if (!res.ok) {
      await res.cancel();
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return { html: await res.text(), resolvedUrl: res.resolvedUrl };
  } catch (err: unknown) {
    if (isNonRetryableFetchError(err)) {
      throw err;
    }
    const errMsg = err instanceof Error ? err.message : String(err);
    if (errMsg.includes("403") || errMsg.includes("Forbidden") || errMsg.includes("fetch_error")) {
      const proxyResult = await fetchProxyContent(url, options);
      if (proxyResult) {
        return proxyResult;
      }
      if (options.custom403Message && errMsg.includes("403")) {
        throw new Error(options.custom403Message);
      }
    }
    throw err;
  }
}

export async function fetchManhuafastChapters(
  trackerUrl: string,
  options: ScrapeTrackerOptions,
): Promise<string> {
  await assertSafePublicUrl(trackerUrl);
  const ajaxUrl = new URL("ajax/chapters/", trackerUrl).toString();
  try {
    const res = await fetchSafeWithRetry(
      ajaxUrl,
      {
        method: "POST",
        headers: BROWSER_HEADERS,
      },
      FETCH_TIMEOUT_MS,
      options,
    );
    if (!res.ok) {
      await res.cancel();
      if (res.status === 403 || res.status === 503) {
        const vpsResult = await fetchViaVpsProxy(
          ajaxUrl,
          { method: "POST", headers: BROWSER_HEADERS },
          options,
        );
        if (vpsResult) return vpsResult.html;
      }
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return await res.text();
  } catch (err) {
    if (isNonRetryableFetchError(err)) {
      throw err;
    }
    const vpsResult = await fetchViaVpsProxy(
      ajaxUrl,
      { method: "POST", headers: BROWSER_HEADERS },
      options,
    );
    if (vpsResult) return vpsResult.html;
    throw err;
  }
}
