import crypto from "node:crypto";
import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { URL } from "node:url";

const PORT = process.env.PORT || 5050;
const PROXY_KEY = process.env.CHRONICLE_PROXY_KEY;
const MAX_REQUEST_BODY_BYTES = 64 * 1024; // 64 KiB
const MAX_RESPONSE_BODY_BYTES = 5 * 1024 * 1024; // 5 MiB
const MAX_REDIRECTS = 5;

if (!PROXY_KEY) {
  console.error("Missing CHRONICLE_PROXY_KEY environment variable.");
  process.exit(1);
}

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
  Referer: "https://www.google.com/",
};

function timingSafeMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" || !provided || !expected) {
    return false;
  }
  const providedDigest = crypto.createHash("sha256").update(provided).digest();
  const expectedDigest = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function parseIpv4Octets(hostname) {
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const octets = parts.map((p) => Number(p));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return octets;
}

function isPrivateOrReservedIpv4Octets([a, b]) {
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function parseIpv6Hextets(raw) {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .split("%")[0];
  if (!cleaned || !cleaned.includes(":")) return null;

  let working = cleaned;
  const lastColon = working.lastIndexOf(":");
  const tail = working.slice(lastColon + 1);
  if (tail.includes(".")) {
    const ipv4 = parseIpv4Octets(tail);
    if (!ipv4) return null;
    const hi = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const lo = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) return null;

  const parseSide = (side) => {
    if (!side) return [];
    const tokens = side.split(":");
    const out = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
      out.push(parseInt(token, 16));
    }
    return out;
  };

  if (halves.length === 1) {
    const groups = parseSide(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSide(halves[0]);
  const right = parseSide(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array(missing).fill(0), ...right];
}

function isPrivateOrReservedIp(ipOrHost) {
  const bare = ipOrHost
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  const ipv4 = parseIpv4Octets(bare);
  if (ipv4) return isPrivateOrReservedIpv4Octets(ipv4);

  const ipv6 = parseIpv6Hextets(bare);
  if (!ipv6) return false;

  const prefix5Zero =
    ipv6[0] === 0 && ipv6[1] === 0 && ipv6[2] === 0 && ipv6[3] === 0 && ipv6[4] === 0;
  if (prefix5Zero && ipv6[5] === 0 && ipv6[6] === 0 && (ipv6[7] === 0 || ipv6[7] === 1)) {
    return true;
  }
  if (prefix5Zero && ipv6[5] === 0xffff) {
    return isPrivateOrReservedIpv4Octets([
      (ipv6[6] >> 8) & 0xff,
      ipv6[6] & 0xff,
      (ipv6[7] >> 8) & 0xff,
      ipv6[7] & 0xff,
    ]);
  }
  if ((ipv6[0] & 0xfe00) === 0xfc00) return true;
  if ((ipv6[0] & 0xffc0) === 0xfe80) return true;
  if ((ipv6[0] & 0xff00) === 0xff00) return true;
  return false;
}

function isBlockedHostname(hostname) {
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!normalized) return true;
  return (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    isPrivateOrReservedIp(normalized)
  );
}

class SsrfError extends Error {}

async function assertSafeTargetUrl(urlStr) {
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new SsrfError("invalid_url");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfError("unsupported_protocol");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new SsrfError(`blocked_host:${parsed.hostname}`);
  }
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new SsrfError(`blocked_ip:${bareHost}`);
    }
    return parsed;
  }
  const addresses = await dns.lookup(bareHost, { all: true });
  if (!addresses || addresses.length === 0) {
    throw new SsrfError(`dns_no_addresses:${bareHost}`);
  }
  for (const record of addresses) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new SsrfError(`blocked_resolved_ip:${record.address}`);
    }
  }
  return parsed;
}

async function readResponseTextBounded(fetchRes, maxBytes, signal) {
  const advertised = Number(fetchRes.headers.get("content-length") || 0);
  if (Number.isFinite(advertised) && advertised > maxBytes) {
    await fetchRes.body?.cancel().catch(() => {});
    throw new Error("response_too_large");
  }
  if (!fetchRes.body) return "";

  const reader = fetchRes.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";

  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error("upstream_timeout");
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("response_too_large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

async function readJsonBodyBounded(req, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error("payload_too_large");
      err.code = "PAYLOAD_TOO_LARGE";
      throw err;
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

const server = http.createServer(async (req, res) => {
  const host = req.headers.host || "localhost";
  const reqUrl = new URL(req.url, "http://" + host);

  // Health check
  if (req.method === "GET" && (reqUrl.pathname === "/health" || reqUrl.pathname === "/")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", uptime: Math.round(process.uptime()) }));
    return;
  }

  // Auth check (timing-safe)
  const rawAuthHeader = req.headers["x-chronicle-proxy-key"];
  const authHeader = Array.isArray(rawAuthHeader) ? "" : rawAuthHeader;
  if (!timingSafeMatch(authHeader, PROXY_KEY)) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "unauthorized" }));
    return;
  }

  if (reqUrl.pathname === "/scrape") {
    let targetUrl = "";
    let method = "GET";
    let customHeaders = {};
    let reqBody = undefined;

    if (req.method === "GET") {
      targetUrl = reqUrl.searchParams.get("url") || "";
    } else if (req.method === "POST") {
      try {
        const parsed = await readJsonBodyBounded(req, MAX_REQUEST_BODY_BYTES);
        targetUrl = typeof parsed?.url === "string" ? parsed.url : "";
        method = typeof parsed?.method === "string" ? parsed.method.toUpperCase() : "GET";
        customHeaders = parsed?.headers && typeof parsed.headers === "object" ? parsed.headers : {};
        reqBody = parsed?.body;
      } catch (err) {
        if (err && err.code === "PAYLOAD_TOO_LARGE") {
          res.writeHead(413, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "payload_too_large" }));
          return;
        }
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_json_body" }));
        return;
      }
    } else {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }

    if (!targetUrl || (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://"))) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "missing_or_invalid_url" }));
      return;
    }

    try {
      await assertSafeTargetUrl(targetUrl);
    } catch (ssrfErr) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "blocked_or_invalid_url",
          message: ssrfErr instanceof Error ? ssrfErr.message : String(ssrfErr),
        }),
      );
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);

    try {
      const mergedHeaders = {
        ...DEFAULT_HEADERS,
        ...customHeaders,
      };

      let currentUrl = targetUrl;
      let currentMethod = method;
      let currentBody = reqBody;
      let fetchRes = null;

      for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
        await assertSafeTargetUrl(currentUrl);
        fetchRes = await fetch(currentUrl, {
          method: currentMethod,
          headers: mergedHeaders,
          body: currentBody,
          redirect: "manual",
          signal: controller.signal,
        });

        const isRedirect = fetchRes.status >= 300 && fetchRes.status < 400;
        const location = fetchRes.headers.get("location");
        if (isRedirect && location) {
          await fetchRes.body?.cancel().catch(() => {});
          if (redirects >= MAX_REDIRECTS) {
            throw new SsrfError("too_many_redirects");
          }
          currentUrl = new URL(location, currentUrl).toString();
          if (
            (fetchRes.status === 301 || fetchRes.status === 302 || fetchRes.status === 303) &&
            currentMethod === "POST"
          ) {
            currentMethod = "GET";
            currentBody = undefined;
          }
          continue;
        }
        break;
      }

      if (!fetchRes) {
        throw new Error("no_upstream_response");
      }

      const text = await readResponseTextBounded(
        fetchRes,
        MAX_RESPONSE_BODY_BYTES,
        controller.signal,
      );

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: fetchRes.ok,
          status: fetchRes.status,
          statusText: fetchRes.statusText,
          resolvedUrl: fetchRes.url || currentUrl,
          body: text,
        }),
      );
    } catch (fetchErr) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "upstream_fetch_failed",
          message: fetchErr instanceof Error ? fetchErr.message : String(fetchErr),
        }),
      );
    } finally {
      clearTimeout(timeout);
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not_found" }));
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("Chronicle Scraper Proxy listening on 127.0.0.1:" + PORT);
});
