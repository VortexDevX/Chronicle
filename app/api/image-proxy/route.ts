import { NextRequest, NextResponse } from "next/server";
import { logInternalError } from "@/lib/log";
import { normalizePublicHttpUrl } from "@/lib/publicUrl";
import { ResponseTooLargeError, safeServerFetch, SsrfBlockedError } from "@/lib/safeServerFetch";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");

  const safeUrl = url ? normalizePublicHttpUrl(url) : null;

  if (!safeUrl) {
    return new NextResponse("Missing url", { status: 400 });
  }

  try {
    const imageHost = new URL(safeUrl).hostname;
    const isMyAnimeListHost =
      imageHost === "myanimelist.net" || imageHost.endsWith(".myanimelist.net");
    const referer = isMyAnimeListHost ? "https://myanimelist.net/" : "https://mangadex.org/";
    const res = await safeServerFetch(safeUrl, {
      timeoutMs: 8_000,
      maxBytes: MAX_IMAGE_BYTES,
      headers: {
        "User-Agent": "Chronicle/1.0",
        Referer: referer,
      },
    });

    if (!res.ok) {
      await res.cancel();
      return new NextResponse("Failed to fetch image", { status: res.status });
    }

    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      await res.cancel();
      return new NextResponse("Unsupported image type", { status: 415 });
    }
    const advertisedLength = Number(res.headers.get("content-length") || 0);
    if (Number.isFinite(advertisedLength) && advertisedLength > MAX_IMAGE_BYTES) {
      await res.cancel();
      return new NextResponse("Image too large", { status: 413 });
    }
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      return new NextResponse("Image too large", { status: 413 });
    }

    return new NextResponse(arrayBuffer, {
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400",
      },
    });
  } catch (err) {
    if (err instanceof SsrfBlockedError) {
      return new NextResponse("Blocked url", { status: 400 });
    }
    if (err instanceof ResponseTooLargeError) {
      return new NextResponse("Image too large", { status: 413 });
    }
    logInternalError("image_proxy_error", err, { route: "image-proxy" });
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
