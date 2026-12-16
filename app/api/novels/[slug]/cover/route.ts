import { NextRequest, NextResponse } from "next/server";
import { novelApi } from "@/lib/novels/api";
import { formatStrongEtag, matchesIfNoneMatch } from "@/lib/novels/httpCache";
import Novel from "@/lib/novels/models/Novel";
import { getObject } from "@/lib/novels/storage/r2";
import { imageType } from "@/lib/novels/storage/verify";
import { NovelUploadError } from "@/lib/novels/upload";

const COVER_CACHE_CONTROL = "private, max-age=86400, stale-while-revalidate=604800";

export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  return novelApi(req, async () => {
    const { slug } = await ctx.params;
    const novel = (await Novel.findOne({ slug, uploadState: "ready" })
      .select("coverObjectKey coverSha256")
      .lean()) as { coverObjectKey?: string; coverSha256?: string } | null;
    if (!novel?.coverObjectKey) {
      throw new NovelUploadError("Cover not found", 404);
    }

    const etag = novel.coverSha256
      ? formatStrongEtag(novel.coverSha256, true)
      : formatStrongEtag(novel.coverObjectKey);

    if (matchesIfNoneMatch(req.headers.get("if-none-match"), etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": COVER_CACHE_CONTROL,
        },
      });
    }

    const body = await getObject(novel.coverObjectKey);
    return new NextResponse(new Uint8Array(body), {
      headers: {
        "Content-Type": imageType(body) || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        ETag: etag,
        "Cache-Control": COVER_CACHE_CONTROL,
      },
    });
  });
}
