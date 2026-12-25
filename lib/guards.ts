import { NextRequest, NextResponse } from "next/server";
import { getAuthTokenClaims } from "@/lib/auth";
import { canCacheAuthFields, getCachedAuthUser, setCachedAuthUser } from "@/lib/authCache";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";
import { jsonError } from "@/lib/http";
import { logSecurityEvent } from "@/lib/log";
import { checkRateLimit, checkRateLimitStrict, getClientIp } from "@/lib/rateLimit";

type RateLimitGuardOptions = {
  key: string;
  limit: number;
  windowMs: number;
  strict?: boolean;
  route: string;
  method: string;
  operation?: string;
  message?: string;
  userId?: string | null;
};

function buildSafeUserSelect(selectFields?: string): string {
  const fields = new Set<string>(["_id", "auth_version"]);
  if (selectFields) {
    for (const token of selectFields.split(/\s+/)) {
      const trimmed = token.trim();
      if (!trimmed || trimmed === "password_hash" || trimmed === "+password_hash") {
        continue;
      }
      if (trimmed.startsWith("-")) continue;
      fields.add(trimmed);
    }
  }
  return Array.from(fields).join(" ");
}

export async function requireAuthUser<T extends Record<string, unknown> = Record<string, unknown>>(
  req: NextRequest,
  selectFields?: string,
): Promise<{
  userId: string | null;
  user?: T & { _id: unknown; auth_version?: number };
  errorResponse?: NextResponse;
}> {
  const claims = getAuthTokenClaims(req);
  if (!claims) {
    return { userId: null, errorResponse: jsonError("UNAUTHORIZED", "Unauthorized", 401) };
  }

  const selectArg = buildSafeUserSelect(selectFields);
  const selectedFields = selectArg.split(/\s+/);
  const cacheable = canCacheAuthFields(selectedFields);

  let user = cacheable ? getCachedAuthUser<T>(claims.userId, selectedFields) : null;

  if (!user) {
    await connectDB();
    user = (await User.findById(claims.userId).select(selectArg).lean()) as
      (T & { _id: unknown; auth_version?: number }) | null;
    if (user && cacheable) {
      setCachedAuthUser(claims.userId, user, selectedFields);
    }
  }
  if (!user) {
    return { userId: null, errorResponse: jsonError("UNAUTHORIZED", "Unauthorized", 401) };
  }

  const authVersion =
    typeof user.auth_version === "number" && user.auth_version >= 0 ? user.auth_version : 0;

  if (authVersion !== claims.authVersion) {
    return { userId: null, errorResponse: jsonError("UNAUTHORIZED", "Session expired", 401) };
  }

  return { userId: claims.userId, user };
}

export async function requireAuthUserId(
  req: NextRequest,
): Promise<{ userId: string | null; errorResponse?: NextResponse }> {
  const { userId, errorResponse } = await requireAuthUser(req);
  return errorResponse ? { userId: null, errorResponse } : { userId };
}

export async function enforceRateLimit(
  req: NextRequest,
  options: RateLimitGuardOptions,
): Promise<{ allowed: boolean; errorResponse?: NextResponse }> {
  const ip = getClientIp(req);
  const check = options.strict ? checkRateLimitStrict : checkRateLimit;
  const result = await check(options.key, options.limit, options.windowMs);

  if (result.allowed) return { allowed: true };

  logSecurityEvent("rate_limit_block", {
    route: options.route,
    method: options.method,
    op: options.operation,
    ip,
    user_id: options.userId,
    retry_after_sec: result.retryAfterSec,
  });

  return {
    allowed: false,
    errorResponse: jsonError(
      "RATE_LIMITED",
      options.message || `Too many requests. Retry in ${result.retryAfterSec}s`,
      429,
    ),
  };
}
