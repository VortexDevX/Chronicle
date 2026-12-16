/**
 * Rate limiter with provider abstraction.
 *
 * Providers:
 *  - MemoryProvider  — per-instance with expiry pruning + bounded size
 *  - UpstashProvider — distributed via atomic Upstash Redis Lua EVAL
 *
 * Auto-selects based on env vars. Falls back to memory if Upstash is not configured.
 */

import { NextRequest } from "next/server";
import { logInfo, logInternalError } from "@/lib/log";

// ── Types ──────────────────────────────────────────────────────────

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
};

type RateLimitMode = "fail_open" | "fail_closed";

interface RateLimiterProvider {
  check(
    key: string,
    limit: number,
    windowMs: number,
    mode: RateLimitMode,
  ): Promise<RateLimitResult>;
}

// ── Memory Provider ────────────────────────────────────────────────

type Bucket = { count: number; resetAt: number };

const DEFAULT_MEMORY_PRUNE_THRESHOLD = 1_000;
const DEFAULT_MEMORY_MAX_BUCKETS = 10_000;

export class MemoryProvider implements RateLimiterProvider {
  private buckets = new Map<string, Bucket>();
  private readonly pruneThreshold: number;
  private readonly maxBuckets: number;

  constructor(
    pruneThreshold = DEFAULT_MEMORY_PRUNE_THRESHOLD,
    maxBuckets = DEFAULT_MEMORY_MAX_BUCKETS,
  ) {
    this.pruneThreshold = pruneThreshold;
    this.maxBuckets = maxBuckets;
  }

  get bucketCount(): number {
    return this.buckets.size;
  }

  private pruneExpired(now: number): void {
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(k);
      }
    }
  }

  async check(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    if (this.buckets.size >= this.pruneThreshold) {
      this.pruneExpired(now);
    }

    const existing = this.buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      if (!existing && this.buckets.size >= this.maxBuckets) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        retryAfterSec: Math.ceil(windowMs / 1000),
      };
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    this.buckets.set(key, existing);
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
}

// ── Upstash Provider ───────────────────────────────────────────────

const UPSTASH_TIMEOUT_MS = 3_000;

export const UPSTASH_RATE_LIMIT_LUA_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {count, ttl}
`.trim();

export class UpstashProvider implements RateLimiterProvider {
  private url: string;
  private token: string;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/$/, "");
    this.token = token;
  }

  private async redis(command: string[]): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTASH_TIMEOUT_MS);

    try {
      const res = await fetch(`${this.url}`, {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Upstash error: ${res.status}`);
      const json = (await res.json()) as { result?: unknown };
      return json.result;
    } finally {
      clearTimeout(timer);
    }
  }

  async check(
    key: string,
    limit: number,
    windowMs: number,
    mode: RateLimitMode,
  ): Promise<RateLimitResult> {
    try {
      const redisKey = `rl:${key}`;
      const windowSec = Math.max(1, Math.ceil(windowMs / 1000));

      const raw = await this.redis([
        "EVAL",
        UPSTASH_RATE_LIMIT_LUA_SCRIPT,
        "1",
        redisKey,
        String(windowSec),
      ]);

      if (!Array.isArray(raw) || raw.length < 2) {
        throw new Error("Unexpected Upstash EVAL response");
      }

      const count = Number(raw[0]);
      const ttl = Number(raw[1]);
      if (!Number.isFinite(count) || !Number.isFinite(ttl)) {
        throw new Error("Non-numeric Upstash EVAL response");
      }

      const retryAfterSec = Math.max(1, ttl > 0 ? Math.ceil(ttl) : windowSec);

      if (count > limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec,
        };
      }

      return {
        allowed: true,
        remaining: Math.max(0, limit - count),
        retryAfterSec,
      };
    } catch (err) {
      if (mode === "fail_closed") {
        logInternalError("rate_limit_upstash_error", err, { mode: "fail_closed" });
        return { allowed: false, remaining: 0, retryAfterSec: 60 };
      }

      // Fall through to allow on Redis failure (explicit fail-open mode)
      logInternalError("rate_limit_upstash_error", err, { mode: "fail_open" });
      return { allowed: true, remaining: limit, retryAfterSec: 0 };
    }
  }
}

// ── Provider Singleton ─────────────────────────────────────────────

let provider: RateLimiterProvider | null = null;

function getProvider(): RateLimiterProvider {
  if (provider) return provider;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    provider = new UpstashProvider(url, token);
    logInfo("rate_limit_provider_selected", { provider: "upstash" });
  } else {
    provider = new MemoryProvider();
    logInfo("rate_limit_provider_selected", { provider: "memory" });
  }

  return provider;
}

export function resetRateLimitProviderForTests(): void {
  provider = null;
}

// ── Public API ─────────────────────────────────────────────────────

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  return getProvider().check(key, limit, windowMs, "fail_open");
}

export async function checkRateLimitStrict(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  return getProvider().check(key, limit, windowMs, "fail_closed");
}

function firstForwardedValue(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const first = headerValue.split(",")[0]?.trim();
  return first || null;
}

export function getClientIp(req: NextRequest): string {
  return (
    firstForwardedValue(req.headers.get("x-vercel-forwarded-for")) ||
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("cf-connecting-ip")?.trim() ||
    firstForwardedValue(req.headers.get("x-forwarded-for")) ||
    "unknown"
  );
}

export function isLocalhostDevelopmentRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV !== "development") return false;

  const hostname = req.nextUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}
