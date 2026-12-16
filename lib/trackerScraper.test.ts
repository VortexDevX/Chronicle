import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dnsMocks = vi.hoisted(() => ({
  lookup: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: dnsMocks.lookup,
  default: { lookup: dnsMocks.lookup },
}));

import { scrapeTrackerUrl } from "@/lib/trackerScraper";

describe("scheduled tracker scraping controls", () => {
  beforeEach(() => {
    dnsMocks.lookup.mockReset();
    dnsMocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("can skip same-run retries so later trackers get a turn", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      scrapeTrackerUrl("https://tracker.example/series", "Manhwa", {
        retryAttempts: 0,
      }),
    ).rejects.toThrow("network down");

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("honors an already-aborted cron deadline", async () => {
    const fetchMock = vi.fn();
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      scrapeTrackerUrl("https://tracker.example/series", "Manhwa", {
        signal: controller.signal,
        retryAttempts: 0,
      }),
    ).rejects.toThrow("Scrape cancelled by caller");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("scrapes episode numbers for Donghua", async () => {
    const html = `
      <html>
        <body>
          <div class="lastend">
            <div class="inepcx"><span class="epcur">Episode 137</span></div>
          </div>
        </body>
      </html>
    `;
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const latest = await scrapeTrackerUrl("https://animexin.dev/btth", "Donghua", {
      retryAttempts: 0,
    });
    expect(latest).toBe(137);
  });

  it("does not run broad regex scan when structured Donghua selectors found episodes", async () => {
    const html = `
      <html>
        <body>
          <main>
            <div class="lastend">
              <div class="inepcx"><span class="epcur">Episode 120</span></div>
            </div>
          </main>
          <aside>Popular: Long Running Show Episode 4500</aside>
        </body>
      </html>
    `;
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const latest = await scrapeTrackerUrl("https://animexin.dev/btth", "Donghua", {
      retryAttempts: 0,
    });
    expect(latest).toBe(120);
  });

  it("falls back to stripped main container text for Donghua only when structured selectors match nothing", async () => {
    const html = `
      <html>
        <body>
          <main>Latest Release: Episode 84 [Sub]</main>
          <aside>Sidebar Ad Episode 999</aside>
        </body>
      </html>
    `;
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const latest = await scrapeTrackerUrl("https://animexin.dev/btth", "Donghua", {
      retryAttempts: 0,
    });
    expect(latest).toBe(84);
  });

  it("falls back to proxy reader when direct fetch returns 403", async () => {
    const html = `
      <html>
        <body>
          <div class="lastend">
            <div class="inepcx"><span class="epcur">Episode 164</span></div>
          </div>
        </body>
      </html>
    `;
    const fetchMock = vi.fn().mockImplementation((input: string | URL) => {
      const urlStr = String(input);
      if (urlStr.includes("r.jina.ai")) {
        return Promise.resolve(
          new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
        );
      }
      return Promise.resolve(new Response("Forbidden", { status: 403, statusText: "Forbidden" }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const latest = await scrapeTrackerUrl("https://animexin.dev/btth", "Donghua", {
      retryAttempts: 0,
    });
    expect(latest).toBe(164);
  });

  it("handles animexin 403 when fallback also fails with actionable error message", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response("Forbidden", { status: 403, statusText: "Forbidden" })),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      scrapeTrackerUrl("https://animexin.dev/series/test", "Donghua", {
        retryAttempts: 0,
      }),
    ).rejects.toThrow("animexin is Cloudflare protected");
  });

  it("uses VPS micro-proxy when direct fetch returns 403", async () => {
    vi.stubEnv("CHRONICLE_SCRAPER_PROXY_URL", "http://80.225.237.162/chronicle-proxy/scrape");
    vi.stubEnv("CHRONICLE_SCRAPER_PROXY_KEY", "mock-proxy-key");

    const html = `
      <html>
        <body>
          <div class="lastend">
            <div class="inepcx"><span class="epcur">Episode 188</span></div>
          </div>
        </body>
      </html>
    `;
    const fetchMock = vi.fn().mockImplementation((input: string | URL) => {
      const urlStr = String(input);
      if (urlStr.includes("chronicle-proxy")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              status: 200,
              resolvedUrl: "https://animexin.dev/btth",
              body: html,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(new Response("Forbidden", { status: 403, statusText: "Forbidden" }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const latest = await scrapeTrackerUrl("https://animexin.dev/btth", "Donghua", {
      retryAttempts: 0,
    });
    expect(latest).toBe(188);
  });

  it("falls back from VPS micro-proxy failure to Jina reader without calling VPS twice", async () => {
    vi.stubEnv("CHRONICLE_SCRAPER_PROXY_URL", "http://80.225.237.162/chronicle-proxy/scrape");
    vi.stubEnv("CHRONICLE_SCRAPER_PROXY_KEY", "mock-proxy-key");

    const html = `
      <html>
        <body>
          <div class="lastend">
            <div class="inepcx"><span class="epcur">Episode 190</span></div>
          </div>
        </body>
      </html>
    `;
    let vpsCalls = 0;
    const fetchMock = vi.fn().mockImplementation((input: string | URL) => {
      const urlStr = String(input);
      if (urlStr.includes("chronicle-proxy")) {
        vpsCalls += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ error: "network_err" }), { status: 502 }),
        );
      }
      if (urlStr.includes("r.jina.ai")) {
        return Promise.resolve(
          new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
        );
      }
      return Promise.resolve(new Response("Forbidden", { status: 403, statusText: "Forbidden" }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const latest = await scrapeTrackerUrl("https://animexin.dev/btth", "Donghua", {
      retryAttempts: 0,
    });
    expect(latest).toBe(190);
    expect(vpsCalls).toBe(1);
  });

  it("rejects SSRF targets and private DNS resolutions before contacting origin or proxies", async () => {
    vi.stubEnv("CHRONICLE_SCRAPER_PROXY_URL", "http://80.225.237.162/chronicle-proxy/scrape");
    vi.stubEnv("CHRONICLE_SCRAPER_PROXY_KEY", "mock-proxy-key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      scrapeTrackerUrl("http://127.0.0.1/internal", "Manhwa", { retryAttempts: 2 }),
    ).rejects.toThrow(/Blocked/i);

    dnsMocks.lookup.mockResolvedValueOnce([{ address: "10.0.0.12", family: 4 }]);
    await expect(
      scrapeTrackerUrl("https://rebind.example/series", "Manhwa", { retryAttempts: 2 }),
    ).rejects.toThrow(/Blocked resolved IP/i);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
