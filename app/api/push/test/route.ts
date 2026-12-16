import { NextRequest } from "next/server";
import { enforceRateLimit, requireAuthUser } from "@/lib/guards";
import { jsonError, jsonOk } from "@/lib/http";
import { logInfo, logInternalError } from "@/lib/log";
import { PushDevice } from "@/lib/models";
import { isAndroidPushConfigured, sendAndroidPush } from "@/lib/push";

export async function POST(req: NextRequest) {
  try {
    const { userId, user, errorResponse } = await requireAuthUser<{
      push_notifications_enabled?: boolean;
    }>(req, "push_notifications_enabled");
    if (!userId && errorResponse) return errorResponse;

    const guard = await enforceRateLimit(req, {
      key: `push:test:${userId}`,
      limit: 5,
      windowMs: 10 * 60 * 1000,
      route: "push/test",
      method: "POST",
      userId,
      message: "Too many test notifications. Try again in a few minutes.",
    });
    if (!guard.allowed && guard.errorResponse) return guard.errorResponse;

    if (!isAndroidPushConfigured()) {
      return jsonError("PUSH_NOT_CONFIGURED", "Android push is not configured on the server", 503);
    }

    if (!user?.push_notifications_enabled) {
      return jsonError("PUSH_DISABLED", "Turn on Android push notifications first", 409);
    }

    const devices = await PushDevice.find({
      user_id: userId,
      platform: "android",
    })
      .select("token")
      .sort({ last_seen_at: -1 })
      .limit(20)
      .lean();
    const tokens = devices.map((device) => String(device.token || "")).filter(Boolean);

    if (tokens.length === 0) {
      return jsonError(
        "NO_PUSH_DEVICE",
        "No Android device is registered. Open Chronicle on Android and try again.",
        409,
      );
    }

    const result = await sendAndroidPush(tokens, {
      title: "Chronicle test notification",
      body: "Push is connected and ready for release alerts.",
      path: "/updates",
    });

    if (result.invalidTokens.length > 0) {
      await PushDevice.deleteMany({
        user_id: userId,
        token: { $in: result.invalidTokens },
      });
    }

    logInfo("android_push_test_complete", {
      user_id: userId,
      devices: tokens.length,
      sent: result.sent,
      failed: result.failed,
      invalidated: result.invalidTokens.length,
      failure_codes: result.failureCodes?.join(","),
    });

    if (result.sent === 0) {
      if (result.invalidTokens.length === tokens.length) {
        return jsonError(
          "PUSH_REGISTRATION_EXPIRED",
          "Android registration expired. Reopen the app and try again.",
          409,
        );
      }
      if (result.failureCodes?.includes("TIMEOUT")) {
        return jsonError(
          "PUSH_TEST_TIMEOUT",
          "The push service timed out. Try again shortly.",
          504,
        );
      }
      if (
        result.failureCodes?.some((code) =>
          ["AUTHENTICATION_FAILED", "PERMISSION_DENIED", "SENDER_ID_MISMATCH"].includes(code),
        )
      ) {
        return jsonError(
          "PUSH_SERVICE_CONFIGURATION",
          "Push service configuration needs attention. Please contact support.",
          503,
        );
      }
      if (
        result.failureCodes?.some((code) =>
          ["NETWORK_ERROR", "UNAVAILABLE", "QUOTA_EXCEEDED"].includes(code),
        )
      ) {
        return jsonError(
          "PUSH_SERVICE_UNAVAILABLE",
          "The push service is temporarily unavailable. Try again shortly.",
          503,
        );
      }
      return jsonError("PUSH_TEST_FAILED", "Firebase could not deliver the test notification", 502);
    }

    return jsonOk({
      sent: result.sent,
      failed: result.failed,
      devices: tokens.length,
    });
  } catch (err) {
    logInternalError("android_push_test_error", err, { route: "push/test" });
    return jsonError("PUSH_TEST_INTERNAL_ERROR", "Could not send the test notification", 500);
  }
}
