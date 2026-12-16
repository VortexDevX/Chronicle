import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dnsMocks = vi.hoisted(() => ({
  lookup: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: dnsMocks.lookup,
  default: { lookup: dnsMocks.lookup },
}));

import { isBlockedHostname, normalizePublicHttpUrl } from "./publicUrl";
import { MAX_SAFE_FETCH_BYTES, safeServerFetch } from "./safeServerFetch";

describe("SSRF URL & server fetch hardening", () => {
  beforeEach(() => {
    dnsMocks.lookup.mockReset();
    dnsMocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    "http://0.0.0.0/admin",
    "http://10.0.0.1/internal",
    "http://100.64.0.1/cgnat",
    "http://127.0.0.1:8080/health",
    "http://169.254.169.254/latest/meta-data/",
    "http://172.16.5.4/private",
    "http://192.168.1.1/router",
    "http://[::]/",
    "http://[::1]/",
    "http://[fc00::1]/",
    "http://[fd12:3456::1]/",
    "http://[fe80::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:10.0.0.5]/",
    "http://localhost/api",
    "http://sub.localhost/api",
    "http://printer.local/",
    "http://metadata.google.internal/computeMetadata/v1/",
  ])("blocks internal or loopback URL: %s", (url) => {
    expect(normalizePublicHttpUrl(url)).toBeNull();
  });

  it("blocks bracketed and unbracketed private IPs directly in isBlockedHostname", () => {
    expect(isBlockedHostname("[::ffff:7f00:1]")).toBe(true);
    expect(isBlockedHostname("::ffff:192.168.1.10")).toBe(true);
    expect(isBlockedHostname("[fe80::1]")).toBe(true);
    expect(isBlockedHostname("100.127.255.254")).toBe(true);
    expect(isBlockedHostname("2606:4700:4700::1111")).toBe(false);
    expect(normalizePublicHttpUrl("https://[2606:4700:4700::1111]/dns-query")).toBe(
      "https://[2606:4700:4700::1111]/dns-query",
    );
  });

  it("rejects domains when any DNS record resolves to private/CGNAT IP", async () => {
    dnsMocks.lookup.mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
      { address: "100.64.10.2", family: 4 },
    ]);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(safeServerFetch("https://split-dns.example/test")).rejects.toThrow(
      /Blocked resolved IP/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates redirects manually and blocks SSRF redirect hops or >5 redirects", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(safeServerFetch("https://public.example/redirect")).rejects.toThrow(
      /Blocked host/i,
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect((fetchMock.mock.calls[0][1] as RequestInit).redirect).toBe("manual");

    const loopMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { location: "https://public.example/next" },
        }),
      ),
    );
    vi.stubGlobal("fetch", loopMock);

    await expect(safeServerFetch("https://public.example/loop")).rejects.toThrow(
      /Too many redirects/i,
    );
    expect(loopMock).toHaveBeenCalledTimes(6);
  });

  it("aborts and rejects response streams exceeding 5 MiB", async () => {
    const chunk = new Uint8Array(1024 * 1024); // 1 MiB
    const oversizedStream = new ReadableStream({
      start(controller) {
        for (let i = 0; i < 6; i++) controller.enqueue(chunk);
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(oversizedStream, { status: 200 })),
    );

    const res = await safeServerFetch("https://public.example/huge");
    await expect(res.text()).rejects.toThrow(new RegExp(`${MAX_SAFE_FETCH_BYTES}`));
  });
});
