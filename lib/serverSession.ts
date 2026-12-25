import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAuthToken } from "@/lib/auth";
import { getCachedAuthUser, setCachedAuthUser } from "@/lib/authCache";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";

const SESSION_FIELDS = ["_id", "username", "avatar_object_key", "auth_version"];

export type ServerSessionInfo = {
  userId: string;
  username: string;
  avatarUrl: string | null;
};

export async function getServerSession(admin = false): Promise<ServerSessionInfo> {
  const claims = verifyAuthToken((await cookies()).get("auth_token")?.value);
  if (!claims) redirect("/login");
  let user = admin
    ? null
    : getCachedAuthUser<{
        username?: string;
        avatar_object_key?: string | null;
        is_admin?: boolean;
      }>(claims.userId, SESSION_FIELDS);
  if (!user) {
    await connectDB();
    const selectFields = admin
      ? "username avatar_object_key auth_version is_admin"
      : "username avatar_object_key auth_version";
    const doc = await User.findById(claims.userId).select(selectFields).lean();
    if (doc) {
      user = doc as {
        _id: unknown;
        auth_version?: number;
        username?: string;
        avatar_object_key?: string | null;
        is_admin?: boolean;
      };
      if (!admin) {
        setCachedAuthUser(claims.userId, user, SESSION_FIELDS);
      }
    }
  }
  if (!user || (user.auth_version || 0) !== claims.authVersion) redirect("/login");
  if (admin && !user.is_admin) redirect("/novels");
  const avatarKey = user.avatar_object_key as string | null | undefined;
  const avatarVersion = avatarKey ? avatarKey.split("/").pop() : "";
  return {
    userId: String(user._id),
    username: String(user.username || ""),
    avatarUrl: avatarVersion ? `/api/profile/avatar?v=${encodeURIComponent(avatarVersion)}` : null,
  };
}

export async function requireServerSession(admin = false) {
  const session = await getServerSession(admin);
  return session.userId;
}
