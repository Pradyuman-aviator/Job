/** Outbound requests: public addresses only, no cookies, no personal data. */
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; job-agent/1.0; personal use)",
  accept: "application/json, text/html;q=0.9, */*;q=0.5",
};

// Two lists: Node also tests IPv4 addresses against IPv6 rules in one list.
const PRIVATE_V4 = new BlockList();
const PRIVATE_V6 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  PRIVATE_V4.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 96],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  PRIVATE_V6.addSubnet(net, bits, "ipv6");

/** IPv6 forms that carry an IPv4 address inside are refused as a whole. */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 0) return true;
  return kind === 4
    ? PRIVATE_V4.check(address, "ipv4")
    : PRIVATE_V6.check(address, "ipv6");
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error("Only web links are supported");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const found = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true });
  if (
    found.length === 0 ||
    found.some((item) => isPrivateAddress(item.address))
  )
    throw new Error("This link points to a private address");
}

/** Follows redirects one at a time so each hop is checked. */
export async function publicFetch(
  raw: string,
  options: { timeoutMs?: number } = {},
): Promise<Response> {
  let url = new URL(raw);
  const signal = AbortSignal.timeout(options.timeoutMs ?? 20_000);
  for (let hop = 0; hop < 6; hop += 1) {
    await assertPublic(url);
    const response = await fetch(url, {
      headers: HEADERS,
      redirect: "manual",
      signal,
    });
    const next = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !next)
      return response;
    await response.body?.cancel();
    url = new URL(next, url);
  }
  throw new Error("Too many redirects");
}

export class NotFound extends Error {}

/** For the fixed job-board hosts this app already knows. */
export async function getJson<T>(url: string, timeoutMs = 25_000): Promise<T> {
  const response = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) throw new NotFound("Board not found (404)");
    throw new Error(`Board answered with ${response.status}`);
  }
  return (await response.json()) as T;
}
