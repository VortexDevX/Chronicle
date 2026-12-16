import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: mocks.lookup,
}));
vi.mock("@/lib/log", () => ({ logInternalError: vi.fn() }));

import { GET } from "./route";

function requestFor(url = "https://images.example/poster.png") {
  return new NextRequest(`https://chronicle.test/api/image-proxy?url=${encodeURIComponent(url)}`);
}

describe("image proxy validation & SSRF hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects non-image and SVG upstream content", async () => {
    mocks.fetch.mockResolvedValue(
      new Response("<svg />", {
        status: 200,
        headers: { "content-type": "image/svg+xml" },
      }),
    );

    const response = await GET(requestFor());
    expect(response.status).toBe(415);
  });

  it("rejects images that advertise more than ten megabytes", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(new Uint8Array([1]), {
        status: 200,
        headers: {
          "content-type": "image/png",
          "content-length": String(10 * 1024 * 1024 + 1),
        },
      }),
    );

    const response = await GET(requestFor());
    expect(response.status).toBe(413);
  });

  it("returns a validated image with a stable content type", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(new Uint8Array([1, 2]), {
        status: 200,
        headers: { "content-type": "image/png; charset=binary" },
      }),
    );

    const response = await GET(requestFor());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("blocks DNS rebinding to private/loopback IP addresses", async () => {
    mocks.lookup.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);

    const response = await GET(requestFor("https://rebind.example/poster.png"));
    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("blocks redirects to internal metadata endpoints", async () => {
    mocks.fetch.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );

    const response = await GET(requestFor("https://images.example/redirect.png"));
    expect(response.status).toBe(400);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});
