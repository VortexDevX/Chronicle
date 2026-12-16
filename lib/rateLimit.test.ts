import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getClientIp,
  MemoryProvider,
  UPSTASH_RATE_LIMIT_LUA_SCRIPT,
  UpstashProvider,
} from "./rateLimit";

describe("rate limiting hardening", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("uses a single atomic Upstash EVAL request with 3000ms timeout signal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ result: [2, 45] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new UpstashProvider("https://redis.upstash.io/", "tok");
    const result = await provider.check("login:1.2.3.4", 5, 60_000, "fail_closed");

    expect(result).toEqual({
      allowed: true,
      remaining: 3,
      retryAfterSec: 45,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://redis.upstash.io");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toEqual([
      "EVAL",
      UPSTASH_RATE_LIMIT_LUA_SCRIPT,
      "1",
      "rl:login:1.2.3.4",
      "60",
    ]);
  });

  it("fails closed when Upstash EVAL rejects or times out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );

    const provider = new UpstashProvider("https://redis.upstash.io", "tok");
    const pending = provider.check("strict:key", 10, 60_000, "fail_closed");
    await vi.advanceTimersByTimeAsync(3_000);
    const result = await pending;

    expect(result).toEqual({ allowed: false, remaining: 0, retryAfterSec: 60 });
  });

  it("prunes expired MemoryProvider buckets and enforces max bucket cap", async () => {
    vi.useFakeTimers();
    const mem = new MemoryProvider(1_000, 1_100);

    for (let i = 0; i < 1_000; i++) {
      await mem.check(`expired-${i}`, 5, 1_000);
    }
    expect(mem.bucketCount).toBe(1_000);

    await vi.advanceTimersByTimeAsync(1_500);
    await mem.check("fresh-key", 5, 60_000);
    expect(mem.bucketCount).toBe(1);

    for (let i = 0; i < 1_200; i++) {
      await mem.check(`active-${i}`, 5, 60_000);
    }
    expect(mem.bucketCount).toBeLessThanOrEqual(1_100);
  });

  it("prefers edge-verified IP headers over spoofable client-ip", () => {
    const withVercel = new NextRequest("https://chronicle.test", {
      headers: {
        "client-ip": "1.1.1.1",
        "x-forwarded-for": "2.2.2.2",
        "cf-connecting-ip": "3.3.3.3",
        "x-real-ip": "4.4.4.4",
        "x-vercel-forwarded-for": "5.5.5.5, 6.6.6.6",
      },
    });
    expect(getClientIp(withVercel)).toBe("5.5.5.5");

    const withRealIp = new NextRequest("https://chronicle.test", {
      headers: {
        "client-ip": "1.1.1.1",
        "cf-connecting-ip": "3.3.3.3",
        "x-real-ip": "4.4.4.4",
      },
    });
    expect(getClientIp(withRealIp)).toBe("4.4.4.4");

    const withCf = new NextRequest("https://chronicle.test", {
      headers: {
        "client-ip": "1.1.1.1",
        "x-forwarded-for": "2.2.2.2, 8.8.8.8",
        "cf-connecting-ip": "3.3.3.3",
      },
    });
    expect(getClientIp(withCf)).toBe("3.3.3.3");

    const onlyXffAndClientIp = new NextRequest("https://chronicle.test", {
      headers: {
        "client-ip": "1.1.1.1",
        "x-forwarded-for": "2.2.2.2, 8.8.8.8",
      },
    });
    expect(getClientIp(onlyXffAndClientIp)).toBe("2.2.2.2");

    const spoofedOnly = new NextRequest("https://chronicle.test", {
      headers: { "client-ip": "1.1.1.1" },
    });
    expect(getClientIp(spoofedOnly)).toBe("unknown");
  });
});
