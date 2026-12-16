import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isBlockedHostname, isPrivateOrReservedIp } from "@/lib/publicUrl";

export const MAX_SAFE_FETCH_REDIRECTS = 5;
export const MAX_SAFE_FETCH_BYTES = 5 * 1024 * 1024; // 5 MiB

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

export class ResponseTooLargeError extends Error {
  constructor(maxBytes = MAX_SAFE_FETCH_BYTES) {
    super(`Response body exceeded ${maxBytes} byte limit`);
    this.name = "ResponseTooLargeError";
  }
}

export async function assertSafePublicUrl(urlStr: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new SsrfBlockedError("Invalid outbound URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(`Unsupported protocol: ${parsed.protocol}`);
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new SsrfBlockedError(`Blocked host: ${parsed.hostname}`);
  }

  const bareHost = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new SsrfBlockedError(`Blocked IP address: ${bareHost}`);
    }
    return parsed;
  }

  const addresses = await lookup(bareHost, { all: true });
  if (!addresses || addresses.length === 0) {
    throw new SsrfBlockedError(`DNS lookup returned no addresses for ${bareHost}`);
  }

  for (const record of addresses) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new SsrfBlockedError(`Blocked resolved IP for ${bareHost}: ${record.address}`);
    }
  }

  return parsed;
}

export async function readResponseBytesWithLimit(
  res: Response,
  maxBytes = MAX_SAFE_FETCH_BYTES,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const advertisedLength = Number(res.headers.get("content-length") || 0);
  if (Number.isFinite(advertisedLength) && advertisedLength > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new ResponseTooLargeError(maxBytes);
  }

  if (!res.body) {
    return new Uint8Array(0);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error("Scrape cancelled by caller");
      }

      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new ResponseTooLargeError(maxBytes);
      }

      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined;
  } finally {
    reader.releaseLock();
  }
}

export async function readResponseTextWithLimit(
  res: Response,
  maxBytes = MAX_SAFE_FETCH_BYTES,
  signal?: AbortSignal,
): Promise<string> {
  const bytes = await readResponseBytesWithLimit(res, maxBytes, signal);
  return new TextDecoder().decode(bytes);
}

export async function readResponseBufferWithLimit(
  res: Response,
  maxBytes = MAX_SAFE_FETCH_BYTES,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const bytes = await readResponseBytesWithLimit(res, maxBytes, signal);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export type SafeServerFetchOptions = {
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
};

export type SafeServerFetchResult = {
  ok: boolean;
  status: number;
  statusText: string;
  resolvedUrl: string;
  headers: Headers;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
  cancel: () => Promise<void>;
};

export async function safeServerFetch(
  urlStr: string,
  options: SafeServerFetchOptions = {},
): Promise<SafeServerFetchResult> {
  const timeoutMs = options.timeoutMs ?? 12_000;
  const maxBytes = options.maxBytes ?? MAX_SAFE_FETCH_BYTES;
  const maxRedirects = options.maxRedirects ?? MAX_SAFE_FETCH_REDIRECTS;
  const callerSignal = options.signal;

  if (callerSignal?.aborted) {
    throw new Error("Scrape cancelled by caller");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

  const cleanupTimer = () => {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  };

  let currentUrl = urlStr;
  let currentMethod = (options.method || "GET").toUpperCase();
  let currentBody = options.body;

  try {
    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
      await assertSafePublicUrl(currentUrl);

      let res: Response;
      try {
        res = await fetch(currentUrl, {
          method: currentMethod,
          headers: options.headers,
          body: currentBody,
          cache: "no-store",
          redirect: "manual",
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          if (callerSignal?.aborted) {
            throw new Error("Scrape cancelled by caller");
          }
          throw new Error(`Fetch timeout after ${timeoutMs}ms for ${currentUrl}`);
        }
        throw err;
      }

      const isRedirect = res.status >= 300 && res.status < 400;
      const location = res.headers.get("location");

      if (isRedirect && location) {
        await res.body?.cancel().catch(() => {});

        if (redirectCount >= maxRedirects) {
          throw new SsrfBlockedError(`Too many redirects (max ${maxRedirects})`);
        }

        const nextUrl = new URL(location, currentUrl).toString();
        if (
          (res.status === 301 || res.status === 302 || res.status === 303) &&
          currentMethod === "POST"
        ) {
          currentMethod = "GET";
          currentBody = undefined;
        }
        currentUrl = nextUrl;
        continue;
      }

      let settled = false;
      const readSettled = async <T>(
        reader: (res: Response, maxBytes: number, signal?: AbortSignal) => Promise<T>,
        emptyValue: T,
      ): Promise<T> => {
        if (settled) return emptyValue;
        settled = true;
        try {
          return await reader(res, maxBytes, controller.signal);
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            if (callerSignal?.aborted) {
              throw new Error("Scrape cancelled by caller");
            }
            throw new Error(`Fetch timeout after ${timeoutMs}ms for ${currentUrl}`);
          }
          throw err;
        } finally {
          cleanupTimer();
        }
      };

      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        resolvedUrl: res.url || currentUrl,
        headers: res.headers,
        text: () => readSettled(readResponseTextWithLimit, ""),
        arrayBuffer: () => readSettled(readResponseBufferWithLimit, new ArrayBuffer(0)),
        cancel: async () => {
          if (!settled) {
            settled = true;
            await res.body?.cancel().catch(() => {});
            cleanupTimer();
          }
        },
      };
    }

    throw new SsrfBlockedError(`Too many redirects (max ${maxRedirects})`);
  } catch (err) {
    cleanupTimer();
    throw err;
  }
}
