import ipaddr from "ipaddr.js";

export type AddressResult =
  | { ok: true; url: string; host: string }
  | { ok: false; code: "INVALID_ADDRESS" | "ADDRESS_NOT_ALLOWED" };

/** SEC-18: true only for addresses on the public internet, IPv4 or IPv6. */
export function isPublicIp(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  // process() turns IPv4-mapped IPv6 addresses into plain IPv4 first.
  return ipaddr.process(address).range() === "unicast";
}

/** The IP address when a URL host is a literal in any notation, otherwise null. */
export function literalIp(host: string): string | null {
  const bare = host.replace(/^\[|\]$/g, "");
  return ipaddr.isValid(bare) ? ipaddr.process(bare).toString() : null;
}

/**
 * URL-01, URL-02. Checks only the form of an address. The converter's egress
 * filter is what enforces SEC-18, because only it sees the resolved address.
 */
export function normalizeAddress(input: string): AddressResult {
  const invalid = { ok: false, code: "INVALID_ADDRESS" } as const;
  const refused = { ok: false, code: "ADDRESS_NOT_ALLOWED" } as const;
  let text = input.trim();
  if (!text || text.length > 2048 || /\s/.test(text)) return invalid;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    // "example.com:8080" is a host with a port, "mailto:x" is another scheme.
    if (/^[a-z][a-z0-9+-]*:(?!\d)/i.test(text)) return invalid;
    text = `https://${text}`;
  }
  if (!URL.canParse(text)) return invalid;
  const url = new URL(text);
  if (url.protocol !== "http:" && url.protocol !== "https:") return invalid;
  // URL drops a default port, so ":80" on http has already gone.
  const portAllowed = url.port === "" || url.port === "80" || url.port === "443";
  if (url.username || url.password || !portAllowed) return refused;

  const host = url.hostname.replace(/\.$/, "");
  const ip = literalIp(host);
  if (ip) {
    if (!isPublicIp(ip)) return refused;
  } else {
    if (/(^|\.)(localhost|local|internal|home\.arpa)$/.test(host)) return refused;
    if (!host.includes(".")) return invalid;
  }
  url.hostname = host;
  url.hash = "";
  return { ok: true, url: url.href, host };
}

/** URL-05: a blocked domain also covers its subdomains. */
export function isBlockedHost(host: string, blocked: Iterable<string>): boolean {
  for (const domain of blocked) {
    if (host === domain || host.endsWith(`.${domain}`)) return true;
  }
  return false;
}

/** Two addresses are the same page when they differ only by fragment or a final slash. */
export function pageKey(address: string): string {
  const url = new URL(address);
  url.hash = "";
  return `${url.host}${url.pathname.replace(/\/+$/, "")}${url.search}`;
}
