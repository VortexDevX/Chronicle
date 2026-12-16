const MAX_PUBLIC_URL_LENGTH = 500;

function parseIpv4Octets(hostname: string): [number, number, number, number] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p))) {
    return null;
  }

  const octets = parts.map((p) => Number(p));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }

  return octets as [number, number, number, number];
}

function isPrivateOrReservedIpv4Octets([a, b]: [number, number, number, number]): boolean {
  return (
    a === 0 || // 0.0.0.0/8 ("this network")
    a === 10 || // 10.0.0.0/8 (RFC 1918)
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT)
    a === 127 || // 127.0.0.0/8 (loopback)
    (a === 169 && b === 254) || // 169.254.0.0/16 (link-local / cloud metadata)
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (RFC 1918)
    (a === 192 && b === 168) || // 192.168.0.0/16 (RFC 1918)
    a >= 224 // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
  );
}

function parseIpv6Hextets(raw: string): number[] | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .split("%")[0];
  if (!cleaned || !cleaned.includes(":")) return null;

  let working = cleaned;
  const lastColon = working.lastIndexOf(":");
  const tail = working.slice(lastColon + 1);
  if (tail.includes(".")) {
    const ipv4 = parseIpv4Octets(tail);
    if (!ipv4) return null;
    const hi = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const lo = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const out: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
      out.push(parseInt(token, 16));
    }
    return out;
  };

  if (halves.length === 1) {
    const groups = parseSide(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSide(halves[0]);
  const right = parseSide(halves[1]);
  if (!left || !right) return null;

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function isPrivateOrReservedIpv6Hextets(groups: number[]): boolean {
  const isAllZeroPrefix5 =
    groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0;

  // :: (unspecified) and ::1 (loopback)
  if (
    isAllZeroPrefix5 &&
    groups[5] === 0 &&
    groups[6] === 0 &&
    (groups[7] === 0 || groups[7] === 1)
  ) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (isAllZeroPrefix5 && groups[5] === 0xffff) {
    const ipv4: [number, number, number, number] = [
      (groups[6] >> 8) & 0xff,
      groups[6] & 0xff,
      (groups[7] >> 8) & 0xff,
      groups[7] & 0xff,
    ];
    return isPrivateOrReservedIpv4Octets(ipv4);
  }

  // fc00::/7 (unique local IPv6: fc00..fdff)
  if ((groups[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (link-local IPv6: fe80..febf)
  if ((groups[0] & 0xffc0) === 0xfe80) {
    return true;
  }

  // ff00::/8 (multicast)
  if ((groups[0] & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

/**
 * Pure-JS check usable in both browser and server bundles.
 * Rejects private, loopback, link-local, CGNAT, and reserved IPv4/IPv6 addresses.
 */
export function isPrivateOrReservedIp(ipOrHost: string): boolean {
  const bare = ipOrHost
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  const ipv4 = parseIpv4Octets(bare);
  if (ipv4) {
    return isPrivateOrReservedIpv4Octets(ipv4);
  }

  const ipv6 = parseIpv6Hextets(bare);
  if (ipv6) {
    return isPrivateOrReservedIpv6Hextets(ipv6);
  }

  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");

  if (!normalized) return true;

  return (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    isPrivateOrReservedIp(normalized)
  );
}

/**
 * Normalize user-provided URLs that may later be rendered in public/client UI.
 * Only public http(s) URLs are accepted.
 */
export function normalizePublicHttpUrl(urlStr: string): string | null {
  try {
    if (urlStr.length > MAX_PUBLIC_URL_LENGTH) return null;

    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    if (isBlockedHostname(parsed.hostname)) {
      return null;
    }

    const normalized = parsed.toString();
    if (normalized.length > MAX_PUBLIC_URL_LENGTH) {
      return null;
    }

    return normalized;
  } catch {
    return null;
  }
}
