// Security helpers shared by index.js, adminAuth.js and analyticsStore.js (docs/SCALING.md P1):
//   safeEqual(a, b)            constant-time string compare (SHA-256 digests, timingSafeEqual)
//   adminTokenFrom(req)        admin token from the x-admin-token header or the admin cookie, never the URL
//   createOriginPolicy(env)    which browser origins may open sockets / call the API
//   createCsp(indexHtml)       the Content-Security-Policy header for the app
import crypto from 'crypto';

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  // Equal-length digests, so neither the compare nor the length check leaks the secret's length.
  const da = crypto.createHash('sha256').update(a, 'utf8').digest();
  const db = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(da, db) && a.length === b.length;
}

export const ADMIN_COOKIE = 'khelo_admin';

function cookieValue(header, name) {
  if (typeof header !== 'string' || !header) return '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return ''; }
    }
  }
  return '';
}

// Tokens in query strings end up in proxy logs and browser history, so they are not accepted.
export function adminTokenFrom(req) {
  const h = req?.headers?.['x-admin-token'];
  if (typeof h === 'string' && h) return h;
  return cookieValue(req?.headers?.cookie, ADMIN_COOKIE) || '';
}

// Allowed origins: the page's own host, ALLOWED_ORIGINS (comma separated), and in development any
// localhost / 127.0.0.1 port (the Vite dev server proxies to the API from another port).
export function createOriginPolicy({ allowed = process.env.ALLOWED_ORIGINS || '', dev = process.env.NODE_ENV !== 'production' } = {}) {
  const list = new Set(String(allowed).split(',').map(s => s.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean));
  const isLocal = (o) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(o);
  function listed(origin) {
    if (!origin) return false;
    const o = String(origin).toLowerCase();
    return list.has(o) || (dev && isLocal(o));
  }
  // host: the Host header of the request (same-origin check); forwardedHost for proxies.
  function allowed_(origin, host) {
    if (!origin) return true; // not a browser cross-site request (native clients, same-origin GET)
    if (listed(origin)) return true;
    try {
      const u = new URL(origin);
      return !!host && u.host.toLowerCase() === String(host).toLowerCase();
    } catch { return false; }
  }
  return {
    listed,
    allowed: allowed_,
    // For cors(): reflect listed origins only; same-origin requests need no CORS headers.
    corsOrigin: (origin, cb) => cb(null, listed(origin)),
    // engine.io allowRequest wrapper: refuse cross-site handshakes before the guard runs.
    wrapAllowRequest: (inner) => (req, cb) => {
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (!allowed_(req.headers.origin, host)) return cb('Origin not allowed', false);
      return inner ? inner(req, cb) : cb(null, true);
    }
  };
}

// Hashes of the inline <script> blocks in the built index.html, so script-src needs no 'unsafe-inline'.
export function inlineScriptHashes(html) {
  const out = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const attrs = m[1] || '';
    if (/\ssrc\s*=/.test(attrs) || /application\/ld\+json/i.test(attrs)) continue;
    // The HTML parser turns CRLF into LF before the browser hashes the script (Windows builds).
    const text = m[2].replace(/\r\n?/g, '\n');
    out.push(`'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`);
  }
  return out;
}

export function createCsp(indexHtml = '', { extraConnect = process.env.CSP_CONNECT_EXTRA || '' } = {}) {
  const hashes = inlineScriptHashes(indexHtml).join(' ');
  const fonts = 'https://fonts.googleapis.com https://fonts.gstatic.com';
  return (host) => {
    const h = /^[a-z0-9.\-:\[\]]{1,255}$/i.test(String(host || '')) ? host : '';
    const wsSelf = h ? ` wss://${h} ws://${h}` : '';
    return [
      "default-src 'self'",
      `script-src 'self' 'report-sample'${hashes ? ' ' + hashes : ''}`,
      // React sets style attributes; the Google font stylesheet is the only outside CSS.
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "media-src 'self' data: blob:",
      // The service worker refetches the font files, so they are listed here too.
      `connect-src 'self'${wsSelf} ${fonts}${extraConnect ? ' ' + extraConnect : ''}`,
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "frame-src 'self'",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'"
    ].join('; ');
  };
}

// ---- secrets: never in source --------------------------------------------------------------
// ADMIN_PASSWORD, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY come from the environment (docs/SCALING.md).
// In production a missing secret disables its feature with a clear log line; in development a
// throwaway value is made at runtime and never written to disk.
const isProd = (env) => env.NODE_ENV === 'production';

// -> { keys: { publicKey, privateKey } | null, source: 'env' | 'ephemeral' | 'disabled' }
export function resolveVapidKeys({ env = process.env, generate, log = console } = {}) {
  const pub = String(env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(env.VAPID_PRIVATE_KEY || '').trim();
  if (pub && priv) return { keys: { publicKey: pub, privateKey: priv }, source: 'env' };
  if (isProd(env)) {
    log.warn?.('[security] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set: push notifications are off.');
    return { keys: null, source: 'disabled' };
  }
  const keys = typeof generate === 'function' ? generate() : null;
  if (!keys) return { keys: null, source: 'disabled' };
  log.info?.('[security] Development: using throwaway VAPID keys for this run (set VAPID_* to keep subscriptions).');
  return { keys, source: 'ephemeral' };
}

// -> { password: string | null, source: 'env' | 'stored' | 'ephemeral' | 'disabled' }
// A password changed from the admin page is stored as a salted hash and keeps working.
export function resolveAdminPassword({ env = process.env, hasStoredHash = false, log = console } = {}) {
  if (env.ADMIN_PASSWORD) return { password: env.ADMIN_PASSWORD, source: 'env' };
  if (hasStoredHash) return { password: null, source: 'stored' };
  if (isProd(env)) {
    log.warn?.('[security] ADMIN_PASSWORD is not set: admin sign-in is off until it is.');
    return { password: null, source: 'disabled' };
  }
  const password = crypto.randomBytes(12).toString('base64url');
  log.info?.(`[security] Development: admin password for this run is ${password} (set ADMIN_PASSWORD to choose one).`);
  return { password, source: 'ephemeral' };
}
