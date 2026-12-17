// Client error report for the admin dashboard. Browser errors arrive through
// POST /api/analytics/event (event: 'client_error'); each one is counted here, grouped by message
// and source (the top stack frame with the build hash removed), and read back by
// GET /api/admin/client-errors?range=24h|7d.
//
// Storage is bounded: at most MAX_GROUPS groups and MAX_OCCURRENCES occurrences (time, group,
// version, path), nothing older than seven days, and at most HOURLY_CAP new occurrences an hour
// across all clients. It lives in the analytics store (disk cache, plus PostgreSQL when set).
import crypto from 'crypto';
import { saveStoreKey, loadStoreKey, storeReady } from './analyticsStore.js';

const STORE_KEY = 'client_errors';
const MAX_GROUPS = 300;
const MAX_OCCURRENCES = 3000;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const HOURLY_CAP = 600;
const RANGES = { '24h': 24 * 60 * 60 * 1000, '7d': KEEP_MS };

let state = null; // { groups: { [key]: group }, occ: [[at, key, version, path], ...] } oldest first
let hourStart = 0;
let hourCount = 0;

// Per address: at most IP_MAX reports in IP_WINDOW_MS, so one client cannot use up the hourly cap.
const IP_WINDOW_MS = 10 * 60 * 1000;
const IP_MAX = 30;
const IP_KEYS_MAX = 10000;
const ipHits = new Map(); // ip -> [timestamps]

export function clientErrorAllowed(ip, now = Date.now()) {
  const key = String(ip || 'unknown');
  const had = ipHits.get(key);
  const list = (had || []).filter(t => now - t < IP_WINDOW_MS);
  if (list.length >= IP_MAX) { ipHits.set(key, list); return false; }
  list.push(now);
  if (!had && ipHits.size >= IP_KEYS_MAX) ipHits.delete(ipHits.keys().next().value);
  ipHits.set(key, list);
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, list] of ipHits) if (!list.some(t => now - t < IP_WINDOW_MS)) ipHits.delete(k);
}, IP_WINDOW_MS).unref?.();

function clip(v, n) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
}

function load() {
  if (state) return state;
  const saved = loadStoreKey(STORE_KEY);
  state = {
    groups: Object.assign(Object.create(null), saved && typeof saved.groups === 'object' && saved.groups ? saved.groups : {}),
    occ: saved && Array.isArray(saved.occ) ? saved.occ.filter(o => Array.isArray(o) && typeof o[0] === 'number') : []
  };
  return state;
}

// The store loads PostgreSQL asynchronously; read it once that is done so nothing is overwritten.
// Anything recorded before then is merged into what was loaded.
Promise.resolve(storeReady).then(() => {
  const early = state;
  state = null;
  const s = load();
  if (early && early.occ.length) {
    Object.assign(s.groups, early.groups);
    s.occ = [...s.occ, ...early.occ].sort((a, b) => a[0] - b[0]);
    prune(s, Date.now());
    saveStoreKey(STORE_KEY, s);
  }
}).catch(() => {});

// Top stack frame, without query strings, line and column, and with Vite's content hash removed,
// so the same error groups together across deploys. Handles Chrome ("at fn (url:1:2)") and
// Firefox/Safari ("fn@url:1:2") formats.
export function sourceOf(stack) {
  const lines = String(stack || '').split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    let fn = '';
    let loc = '';
    let m = line.match(/^at\s+(?:(.*?)\s+\()?(.*?)\)?$/);
    if (m && line.startsWith('at ')) { fn = m[1] || ''; loc = m[2] || ''; }
    else if ((m = line.match(/^(.*?)@(.+)$/))) { fn = m[1] || ''; loc = m[2] || ''; }
    else continue;
    loc = loc.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*?(?=:\d|$)/, '').replace(/(:\d+)+$/, '');
    loc = loc.replace(/-[A-Za-z0-9_-]{6,}(\.m?js)$/, '$1');
    const name = fn.replace(/^async\s+/, '').trim();
    return clip(`${name || 'anonymous'} @ ${loc || 'unknown'}`, 160);
  }
  return '';
}

function groupKey(kind, message, source) {
  return crypto.createHash('sha1').update(`${kind}\n${message}\n${source}`).digest('hex').slice(0, 16);
}

function prune(s, now) {
  const cutoff = now - KEEP_MS;
  let drop = 0;
  while (drop < s.occ.length && s.occ[drop][0] < cutoff) drop++;
  if (s.occ.length - drop > MAX_OCCURRENCES) drop = s.occ.length - MAX_OCCURRENCES;
  if (drop > 0) s.occ.splice(0, drop);
  const live = new Set(s.occ.map(o => o[1]));
  for (const key of Object.keys(s.groups)) {
    if (!live.has(key)) delete s.groups[key];
  }
}

// Called for every client_error report. Never throws.
export function recordClientError(body = {}, now = Date.now()) {
  try {
    if (now - hourStart > 60 * 60 * 1000) { hourStart = now; hourCount = 0; }
    if (hourCount >= HOURLY_CAP) return false;
    hourCount++;

    const s = load();
    const kind = clip(body.kind || 'error', 40);
    const message = clip(body.message || 'Client error', 200);
    const stack = String(body.stack == null ? '' : body.stack).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 600);
    const source = sourceOf(stack);
    const key = groupKey(kind, message, source);
    let group = s.groups[key];
    if (!group) {
      if (Object.keys(s.groups).length >= MAX_GROUPS) {
        // Make room by dropping the group seen least recently, with its occurrences.
        let oldest = null;
        for (const [k, g] of Object.entries(s.groups)) if (!oldest || g.lastSeen < s.groups[oldest].lastSeen) oldest = k;
        if (oldest) {
          delete s.groups[oldest];
          s.occ = s.occ.filter(o => o[1] !== oldest);
        }
      }
      group = s.groups[key] = { kind, message, source, stack, firstSeen: now, lastSeen: now };
    }
    group.lastSeen = now;
    if (stack) group.stack = stack;
    s.occ.push([now, key, clip(body.version, 20) || 'unknown', clip(body.path, 80) || '/']);
    prune(s, now);
    saveStoreKey(STORE_KEY, s);
    return true;
  } catch (err) {
    console.warn('[ClientErrors] Could not record:', err.message);
    return false;
  }
}

function topCounts(map, limit) {
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([name, count]) => ({ name, count }));
}

export function getClientErrorReport({ range = '24h', limit = 50 } = {}, now = Date.now()) {
  const span = RANGES[range] ? range : '24h';
  const since = now - RANGES[span];
  const s = load();
  const per = new Map();
  // Version and path come from clients: count them in prototype-free objects.
  const versions = Object.create(null);
  let total = 0;
  for (const [at, key, version, path] of s.occ) {
    if (at < since) continue;
    const g = s.groups[key];
    if (!g) continue;
    total++;
    versions[version] = (versions[version] || 0) + 1;
    let row = per.get(key);
    if (!row) {
      row = { key, kind: g.kind, message: g.message, source: g.source, stack: g.stack, count: 0, firstSeen: at, lastSeen: at, versions: Object.create(null), paths: Object.create(null) };
      per.set(key, row);
    }
    row.count++;
    row.lastSeen = Math.max(row.lastSeen, at);
    row.firstSeen = Math.min(row.firstSeen, at);
    row.versions[version] = (row.versions[version] || 0) + 1;
    row.paths[path] = (row.paths[path] || 0) + 1;
  }
  const groups = [...per.values()]
    .sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen)
    .slice(0, Math.max(1, Math.min(200, Number(limit) || 50)))
    .map(r => ({ ...r, versions: topCounts(r.versions, 8), paths: topCounts(r.paths, 8) }));
  return { range: span, since, total, groupCount: per.size, versions: topCounts(versions, 10), groups };
}

export function registerClientErrors(app, { requireAdminAuth }) {
  app.get('/api/admin/client-errors', requireAdminAuth, (req, res) => {
    res.json({ success: true, ...getClientErrorReport({ range: req.query.range, limit: req.query.limit }) });
  });
}
