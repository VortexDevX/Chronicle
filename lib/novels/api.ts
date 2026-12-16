import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuthUser } from "@/lib/guards";
import { jsonError, jsonOk } from "@/lib/http";
import { NovelUploadError } from "./upload";

export async function novelApi<TUser extends Record<string, unknown> = Record<string, unknown>>(
  req: NextRequest,
  action: (userId: string, user?: TUser) => Promise<unknown>,
  options?: { select?: string },
) {
  try {
    const { userId, user, errorResponse } = await requireAuthUser<TUser>(req, options?.select);
    if (!userId) return errorResponse!;
    const result = await action(userId, user);
    const response = result instanceof NextResponse ? result : jsonOk(result);
    if (!response.headers.has("Cache-Control")) {
      response.headers.set("Cache-Control", "private, no-store");
    }
    return response;
  } catch (error) {
    if (error instanceof ZodError || error instanceof SyntaxError)
      return jsonError("INVALID_INPUT", "Invalid request", 400);
    if (error instanceof NovelUploadError)
      return jsonError("NOVEL_ERROR", error.message, error.status);
    return jsonError("NOVEL_UNAVAILABLE", "Unable to load or save novel data. Please retry.", 500);
  }
}
