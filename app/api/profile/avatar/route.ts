import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { novelApi } from "@/lib/novels/api";
import { formatStrongEtag, matchesIfNoneMatch } from "@/lib/novels/httpCache";
import { User } from "@/lib/models";
import { AvatarUpload } from "@/lib/novels/models/AvatarUpload";
import { createUploadUrl, deleteObject, getObject } from "@/lib/novels/storage/r2";
import { imageType, verifyObject } from "@/lib/novels/storage/verify";
import { NovelUploadError } from "@/lib/novels/upload";
import { enforceRateLimit } from "@/lib/guards";
import { invalidateAuthUserCache } from "@/lib/authCache";
import { logInternalError } from "@/lib/log";

const AVATAR_IMMUTABLE_CACHE_CONTROL = "private, max-age=86400, immutable";

async function deletePreviousAvatarObject(
  key: string | null | undefined,
  userId: string,
  method: "PUT" | "DELETE",
): Promise<void> {
  if (!key) return;
  try {
    await deleteObject(key);
  } catch (err) {
    logInternalError("avatar_orphan_cleanup_error", err, {
      route: "profile/avatar",
      method,
      user_id: userId,
    });
  }
}

export async function GET(req: NextRequest) {
  return novelApi<{ avatar_object_key?: string | null }>(
    req,
    async (_userId, user) => {
      if (!user?.avatar_object_key) {
        throw new NovelUploadError("Avatar not found", 404);
      }

      const version = req.nextUrl.searchParams.get("v")?.trim();
      if (version) {
        const etag = formatStrongEtag(user.avatar_object_key);
        if (matchesIfNoneMatch(req.headers.get("if-none-match"), etag)) {
          return new NextResponse(null, {
            status: 304,
            headers: {
              ETag: etag,
              "Cache-Control": AVATAR_IMMUTABLE_CACHE_CONTROL,
            },
          });
        }

        const body = await getObject(user.avatar_object_key);
        return new NextResponse(new Uint8Array(body), {
          headers: {
            "Content-Type": imageType(body) || "application/octet-stream",
            "X-Content-Type-Options": "nosniff",
            ETag: etag,
            "Cache-Control": AVATAR_IMMUTABLE_CACHE_CONTROL,
          },
        });
      }

      const body = await getObject(user.avatar_object_key);
      return new NextResponse(new Uint8Array(body), {
        headers: {
          "Content-Type": imageType(body) || "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    },
    { select: "avatar_object_key" },
  );
}

export async function POST(req: NextRequest) {
  return novelApi(req, async (userId) => {
    const rate = await enforceRateLimit(req, {
      key: `avatar:${userId}`,
      limit: 20,
      windowMs: 3600000,
      route: "avatar",
      method: "POST",
    });
    if (!rate.allowed) return rate.errorResponse!;
    const data = z
      .object({
        extension: z.enum(["jpg", "jpeg", "png", "webp"]),
        size: z
          .number()
          .int()
          .positive()
          .max(3 * 1024 * 1024),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .parse(await req.json());
    const key = `chronicle/avatars/${userId}/${randomUUID()}.${data.extension}`;
    const type = ["jpg", "jpeg"].includes(data.extension)
      ? "image/jpeg"
      : `image/${data.extension}`;
    const upload = await AvatarUpload.create({
      user_id: userId,
      key,
      bytes: data.size,
      sha256: data.sha256,
      contentType: type,
      expiresAt: new Date(Date.now() + 3600000),
    });
    return { id: upload._id, url: await createUploadUrl(key, type), type };
  });
}

export async function PUT(req: NextRequest) {
  return novelApi<{ avatar_object_key?: string | null }>(
    req,
    async (userId, currentUser) => {
      const { id } = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }).parse(await req.json());
      const upload = await AvatarUpload.findOne({
        _id: id,
        user_id: userId,
        expiresAt: { $gt: new Date() },
      });
      if (!upload) {
        throw new NovelUploadError("Upload expired; choose the image again", 404);
      }
      await verifyObject(upload.key, upload.bytes, upload.sha256, upload.contentType);
      const previousKey = currentUser?.avatar_object_key;
      await User.updateOne({ _id: userId }, { $set: { avatar_object_key: upload.key } });
      invalidateAuthUserCache(userId);
      await AvatarUpload.deleteOne({ _id: upload._id });
      if (previousKey && previousKey !== upload.key) {
        await deletePreviousAvatarObject(previousKey, userId, "PUT");
      }
      return { avatar_url: `/api/profile/avatar?v=${id}` };
    },
    { select: "avatar_object_key" },
  );
}

export async function DELETE(req: NextRequest) {
  return novelApi<{ avatar_object_key?: string | null }>(
    req,
    async (userId, currentUser) => {
      const existingKey = currentUser?.avatar_object_key;
      await User.updateOne({ _id: userId }, { $set: { avatar_object_key: null } });
      invalidateAuthUserCache(userId);
      await deletePreviousAvatarObject(existingKey, userId, "DELETE");
      return { avatar_url: null };
    },
    { select: "avatar_object_key" },
  );
}
