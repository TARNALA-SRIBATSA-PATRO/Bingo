// One way to find the client's address, for HTTP requests and sockets alike.
//
// Express is set to 'trust proxy' = TRUST_PROXY_HOPS (index.js), so req.ip is the address that
// many hops in from the right of [X-Forwarded-For..., socket address]: the address our own proxy
// saw, not the left-most X-Forwarded-For value, which the client can set. Sockets get the same
// rule here, so a spoofed header cannot get around a per-address limit on either side.
//
// TRUST_PROXY_HOPS (env): number of proxies in front of the server that append to
// X-Forwarded-For. Default 1 (Render). Use 0 when the server is reached directly.

export function trustProxyHops() {
  const n = Number.parseInt(process.env.TRUST_PROXY_HOPS, 10);
  return Number.isNaN(n) || n < 0 ? 1 : n;
}

// Same result as Express's req.ip with a numeric 'trust proxy': walk in from the socket address
// through the forwarded list, right to left, at most `hops` steps.
export function addressFrom(remoteAddress, forwardedFor, hops = trustProxyHops()) {
  const forwarded = String(forwardedFor || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const chain = [remoteAddress || 'unknown', ...forwarded.reverse()];
  return String(chain[Math.min(hops, chain.length - 1)] || 'unknown').slice(0, 64);
}

export function requestIp(req) {
  if (req?.ip) return String(req.ip).slice(0, 64);
  return addressFrom(req?.socket?.remoteAddress, req?.headers?.['x-forwarded-for']);
}

export function socketIp(socket) {
  const hs = socket?.handshake || {};
  const fwd = hs.headers?.['x-forwarded-for'];
  return addressFrom(hs.address, Array.isArray(fwd) ? fwd.join(',') : fwd);
}
