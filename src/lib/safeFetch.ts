import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// Fetch for user-supplied URLs. Refuses anything that resolves to a private,
// loopback or link-local address (SSRF), and re-checks every redirect hop.
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  // Global unicast is 2000::/3. Everything else (loopback, ULA, link-local,
  // IPv4-mapped) is refused, as are the 6to4/NAT-style ranges that embed IPv4.
  if (family === 6) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2002|2001:0{0,4}):/i.test(ip);
  return false;
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Blocked URL");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || !addresses.every(isPublicAddress)) throw new Error("Blocked URL");
}

export async function fetchPublicUrl(input: URL, init: RequestInit = {}, maxRedirects = 4): Promise<Response> {
  let url = input;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertPublic(url);
    const res = await fetch(url, { ...init, redirect: "manual" });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) return res;
    url = new URL(location, url);
  }
  throw new Error("Too many redirects");
}
