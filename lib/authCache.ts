export const AUTH_USER_CACHE_TTL_MS = 15_000;
const AUTH_USER_CACHE_MAX_ENTRIES = 500;

const CACHEABLE_FIELDS = new Set([
  "_id",
  "auth_version",
  "is_admin",
  "username",
  "email",
  "avatar_object_key",
]);

type CachedAuthUser = {
  user: Record<string, unknown>;
  fields: Set<string>;
  expiresAt: number;
};

declare global {
  var __chronicleAuthUserCache: Map<string, CachedAuthUser> | undefined;
}

function getStore(): Map<string, CachedAuthUser> {
  if (!globalThis.__chronicleAuthUserCache) {
    globalThis.__chronicleAuthUserCache = new Map();
  }
  return globalThis.__chronicleAuthUserCache;
}

export function canCacheAuthFields(fields: string[]): boolean {
  return fields.every((field) => CACHEABLE_FIELDS.has(field));
}

export function getCachedAuthUser<T extends Record<string, unknown>>(
  userId: string,
  requiredFields: string[],
  now = Date.now(),
): (T & { _id: unknown; auth_version?: number }) | null {
  const store = getStore();
  const entry = store.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    store.delete(userId);
    return null;
  }
  if (!requiredFields.every((field) => entry.fields.has(field))) {
    return null;
  }
  store.delete(userId);
  store.set(userId, entry);
  return entry.user as T & { _id: unknown; auth_version?: number };
}

export function setCachedAuthUser(
  userId: string,
  user: Record<string, unknown>,
  fields: string[],
  now = Date.now(),
): void {
  if (!canCacheAuthFields(fields)) return;
  const store = getStore();
  const existing = store.get(userId);
  const mergedFields = new Set(fields);
  const mergedUser = { ...user };
  if (existing && existing.expiresAt > now) {
    for (const field of existing.fields) {
      if (!mergedFields.has(field)) {
        mergedFields.add(field);
        mergedUser[field] = existing.user[field];
      }
    }
  }
  if (store.has(userId)) {
    store.delete(userId);
  }
  while (store.size >= AUTH_USER_CACHE_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
  store.set(userId, {
    user: mergedUser,
    fields: mergedFields,
    expiresAt: now + AUTH_USER_CACHE_TTL_MS,
  });
}

export function invalidateAuthUserCache(userId: string): void {
  getStore().delete(userId);
}

export function clearAuthUserCache(): void {
  getStore().clear();
}
