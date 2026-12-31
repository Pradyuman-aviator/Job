/** Outbound requests: public addresses only, no cookies, no personal data. */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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
