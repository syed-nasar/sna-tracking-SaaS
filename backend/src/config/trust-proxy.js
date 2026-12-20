// AWS-PUB-03: opt-in trusted reverse-proxy boundary for Express (`trust proxy`).
// Off unless TRUST_PROXY names the proxies in front of the API. Only explicit addresses, subnets (/8 or narrower
// for IPv4, /16 or narrower for IPv6) and Express's loopback, linklocal and uniquelocal names are accepted.
// `true`, hop counts and catch-all subnets are refused: they would let any client choose its own IP through
// X-Forwarded-For and so escape per-client rate limits. Invalid configuration stops startup.
const net = require("net");

const NAMED = new Set(["loopback", "linklocal", "uniquelocal"]);

function parseTrustProxy(value) {
  const text = value == null ? "" : String(value).trim();
  if (!text || text.toLowerCase() === "false") return false;
  const entries = text.split(",").map(entry => entry.trim()).filter(Boolean);
  if (!entries.length) return false;
  for (const entry of entries) {
    if (NAMED.has(entry)) continue;
    const [address, bits, extra] = entry.split("/");
    const family = net.isIP(address);
    const valid = family && extra === undefined && (bits === undefined ||
      (/^\d{1,3}$/.test(bits) && Number(bits) >= (family === 4 ? 8 : 16) && Number(bits) <= (family === 4 ? 32 : 128)));
    if (!valid) {
      throw new Error(`TRUST_PROXY entry "${entry}" is not a proxy address, a bounded subnet, or loopback, linklocal or uniquelocal.`);
    }
  }
  return entries;
}

module.exports = { parseTrustProxy };
