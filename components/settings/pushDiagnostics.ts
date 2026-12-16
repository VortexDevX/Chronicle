import { apiRequest } from "@/lib/client/api";

type ChronicleNativeBridge = {
  requestNotificationPermission?: () => void;
  syncPushRegistration?: () => void;
};

type PushDeviceStatus = {
  registered: boolean;
  deviceCount: number;
  currentRegistration?: { registered: boolean; lastSeenAt: string | null };
};

type PushTestResult = {
  sent: number;
  failed: number;
  devices: number;
};

export function getChronicleNativeBridge(): ChronicleNativeBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as typeof window & { ChronicleNative?: ChronicleNativeBridge }).ChronicleNative;
}

/** Persist push enablement, wait for fresh Android registration sync if running natively, and trigger a test push. */
export async function runAndroidPushTest(): Promise<PushTestResult> {
  await apiRequest("/api/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ push_notifications_enabled: true }),
  });

  const nativeBridge = getChronicleNativeBridge();
  const beforeSync = await apiRequest<PushDeviceStatus>("/api/push/devices", {
    cache: "no-store",
  });
  const previousSeen = beforeSync.currentRegistration?.lastSeenAt;
  nativeBridge?.requestNotificationPermission?.();
  nativeBridge?.syncPushRegistration?.();

  let status: PushDeviceStatus | null = null;
  let registrationReady = false;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    status = await apiRequest<PushDeviceStatus>("/api/push/devices", {
      cache: "no-store",
    });
    registrationReady = nativeBridge
      ? Boolean(
          status.currentRegistration?.registered &&
          status.currentRegistration.lastSeenAt &&
          (!previousSeen ||
            Date.parse(status.currentRegistration.lastSeenAt) > Date.parse(previousSeen)),
        )
      : status.registered;
    if (registrationReady) break;
    if (!nativeBridge) break;
    await new Promise((resolve) => window.setTimeout(resolve, 750));
    if (attempt === 3 || attempt === 7) nativeBridge.syncPushRegistration?.();
  }

  if (!registrationReady) {
    throw new Error(
      status?.registered
        ? "This Android device is still syncing. Keep the app open, then try again."
        : "No Android device is registered yet. Allow notifications, then try again.",
    );
  }

  return apiRequest<PushTestResult>("/api/push/test", { method: "POST" });
}
