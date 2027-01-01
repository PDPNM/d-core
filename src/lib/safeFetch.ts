/**
 * Reads a public web page for Research mode. The address comes from a search engine, so it is
 * untrusted: only public http(s) hosts on normal ports, checked again after every redirect and
 * at connect time (so a DNS answer can't be swapped to an internal address).
 */
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(ip, bits, "ipv4");

// IPv6: only ordinary global unicast (2000::/3) is allowed, minus tunnel and example ranges.
const global6 = new net.BlockList();
global6.addSubnet("2000::", 3, "ipv6");
for (const [ip, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const)
  blocked.addSubnet(ip, bits, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return global6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

export function checkUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.port || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (net.isIP(host) && !isPublicAddress(host)) return null;
  if (!net.isIP(host) && (!host.includes(".") || /\.(local|internal|localhost)\.?$/i.test(host))) return null;
  return url;
}

const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true }, (err, list) => {
    if (err) return callback(err, "", 4);
    if (!list.length || list.some((a) => !isPublicAddress(a.address)))
      return callback(new Error("Blocked address"), "", 4);
    if ((options as { all?: boolean }).all)
      return (callback as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

function once(url: URL, ms: number): Promise<{ location?: string; body: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.get(
      url,
      { lookup: safeLookup, headers: { "User-Agent": "Leander-Research/1.0", Accept: "text/html,text/plain" } },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy();
          return finish({ location: res.headers.location, body: "" });
        }
        if (status !== 200 || !/^text\/(html|plain)/i.test(res.headers["content-type"] || "")) {
          res.destroy();
          return finish({ body: "" });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () => finish({ body: Buffer.concat(chunks).toString("utf8") });
        res.on("data", (c: Buffer) => {
          chunks.push(c);
          size += c.length;
          if (size > 400_000) {
            done();
            res.destroy();
          }
        });
        res.on("end", done);
        res.on("error", reject);
      }
    );
    // One overall deadline, so a slow-drip server can't hold the request open.
    const timer = setTimeout(() => req.destroy(new Error("Timed out")), ms);
    const finish = (v: { location?: string; body: string }) => {
      clearTimeout(timer);
      resolve(v);
    };
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|nav|header|footer|svg|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export async function readPage(raw: string, maxChars = 3500, ms = 4500): Promise<string> {
  let url = checkUrl(raw);
  try {
    for (let hop = 0; url && hop < 4; hop++) {
      const res = await once(url, ms);
      if (!res.location) return htmlToText(res.body).slice(0, maxChars);
      url = checkUrl(new URL(res.location, url).toString());
    }
  } catch {
    // unreadable page: the search snippet is still used
  }
  return "";
}
