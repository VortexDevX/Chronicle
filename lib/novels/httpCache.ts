import { createHash } from "node:crypto";

export function formatStrongEtag(digestOrSeed: string, isDigest = false): string {
  const digest = isDigest ? digestOrSeed : createHash("sha256").update(digestOrSeed).digest("hex");
  return `"${digest}"`;
}

export function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  const trimmed = header.trim();
  if (!trimmed) return false;
  if (trimmed === "*") return true;
  const target = etag.replace(/^W\//i, "");
  return trimmed
    .split(",")
    .map((part) => part.trim().replace(/^W\//i, ""))
    .some((candidate) => candidate === target);
}
