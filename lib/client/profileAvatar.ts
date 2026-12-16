import { apiRequest } from "./api";

let cached: string | null | undefined = undefined;
let pending: Promise<string | null> | null = null;
let generation = 0;

export function clearProfileAvatarCache(): void {
  cached = undefined;
  pending = null;
  generation += 1;
}

export function setCachedProfileAvatar(url: string | null): void {
  cached = url;
  pending = null;
  generation += 1;
}

export function loadProfileAvatar(): Promise<string | null> {
  if (cached !== undefined) return Promise.resolve(cached);
  if (pending) return pending;

  const started = generation;
  const request = apiRequest<{ avatar_url?: string | null }>("/api/profile", {
    cache: "no-store",
  })
    .then((data) => {
      const url = data.avatar_url || null;
      if (started === generation) {
        cached = url;
      }
      return url;
    })
    .finally(() => {
      if (pending === request) pending = null;
    });

  pending = request;
  return request;
}
