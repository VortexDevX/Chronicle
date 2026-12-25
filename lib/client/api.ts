import { clearMediaListCache } from "./mediaListCache";
import { clearRouteDataCache } from "./routeDataCache";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "REQUEST_FAILED", status = 500) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

type ApiEnvelope<T> = {
  ok?: boolean;
  data?: T;
  code?: string;
  message?: string;
  error?: { code?: string; message?: string };
};

export async function apiRequest<T>(input: RequestInfo | URL, init: RequestInit = {}): Promise<T> {
  const response = await fetch(input, init);
  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message || payload?.message || "Request failed",
      payload?.error?.code || payload?.code || "REQUEST_FAILED",
      response.status,
    );
  }

  if (typeof window !== "undefined" && init.method && init.method !== "GET") {
    const target = String(input);
    if (target.startsWith("/api/shelves")) {
      clearRouteDataCache();
      window.dispatchEvent(new Event("chronicle-shelves-changed"));
    }
    if (
      target.startsWith("/api/media") ||
      target.startsWith("/api/novels/") ||
      target.startsWith("/api/bookmarks")
    ) {
      clearMediaListCache();
      clearRouteDataCache();
    }
  }
  return (payload?.data ?? payload) as T;
}

export function getErrorMessage(error: unknown, fallback = "Something went wrong") {
  return error instanceof Error && error.message ? error.message : fallback;
}
