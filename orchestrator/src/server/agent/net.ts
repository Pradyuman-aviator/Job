/** Outbound requests: public addresses only, no cookies, no personal data. */
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; job-agent/1.0; personal use)",
  accept: "application/json, text/html;q=0.9, */*;q=0.5",
};

export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168)
    );
  }
  return (
    ip === "::" ||
    ip === "::1" ||
    /^f[cd]/.test(ip) ||
    /^fe[89ab]/.test(ip) ||
    ip.startsWith("::ffff")
  );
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

/** For the fixed job-board hosts this app already knows. */
export async function getJson<T>(url: string, timeoutMs = 25_000): Promise<T> {
  const response = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      response.status === 404
        ? "Board not found (404)"
        : `Board answered with ${response.status}`,
    );
  }
  return (await response.json()) as T;
}
