// Trust and safety for every room (Bingo in index.js, the other games in gameRooms.js):
//   - recovery codes: move an identity (friends profile, weekly board, blocks, synced progress) to
//     a new device without accounts, passwords or personal data
//   - block: hides a player's chat and reactions, stops their friend requests and invites, and
//     quick match avoids seating the two together (best effort)
//   - report: goes to the admin dashboard with counts per player and the reported player's recent
//     chat lines (kept in memory for a short time, never sent to other players)
//   - admin actions on a reported player: mute chat (every room), rename, dismiss
//
// There are no accounts: the device id (client localStorage, sent in presence:hello) is the
// identity and a secret. Other players never see it; the admin sees an opaque key.
//
// Socket events (client -> server, every one answers through its ack). deviceId in the payload is
// optional; without it the device named in presence:hello is used.
//   recovery:status  {}                    -> { success, hasCode, at, syncedAt, moved }
//   recovery:create  { snapshot }          -> { success, code }   shown once; replaces an old code
//   recovery:sync    { snapshot }          -> { success }         only when a code exists
//   recovery:redeem  { code }              -> { success, snapshot, name }
//   trust:block      { kind, room, playerId, block } -> { success, blocked }
//   trust:blockedHere { kind, room }       -> { success, ids }    seats in that room you blocked
//   trust:blockList  {}                    -> { success, list: [{ id, name, at }] }
//   trust:unblock    { id }                -> { success }
//   trust:report     { kind, room, playerId, reason, note } -> { success, duplicate? }
// kind is 'bingo' (room id) or 'game' (game room code).
// Server -> client: identity:moved {} (this device's identity moved to another device),
//   identity:renamed { name } (the admin renamed this player).
//
// Admin (requireAdminAuth):
//   GET  /api/admin/trust/reports            players with open reports, newest first
//   POST /api/admin/trust/action { key, action: 'mute'|'unmute'|'rename'|'dismiss', hours?, name? }
//
// Storage: analytics store key 'trust_data' (see emptyData). Recovery codes are stored only as an
// HMAC-SHA256 with a server pepper (env RECOVERY_PEPPER).
import crypto from 'crypto';
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';
import { requireAdminAuth } from './adminAuth.js';
import { socketIp } from './clientIp.js';
import { normalizeName } from './names.js';
import { maskAbuse } from './moderation.js';
import { bumpCounter } from './adminCounters.js';
import {
  setTrustHooks, moveFriendsProfile, unfriendDevices, socketIdsOfDevice, notifyDevice,
  bingoSeatDevice, bingoRoomSeats, profileName
} from './friends.js';
import { moveLeaderboardDevice } from './leaderboard.js';

const STORE_KEY = 'trust_data';
const DEV_PEPPER = 'khelo-dev-recovery-pepper';
const PEPPER = process.env.RECOVERY_PEPPER || DEV_PEPPER;
if (!process.env.RECOVERY_PEPPER && process.env.NODE_ENV === 'production') {
  console.warn('[Trust] RECOVERY_PEPPER is not set; using the development pepper.');
}
// 32 symbols without I, O, 0 and 1: 16 of them carry 80 bits.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 16;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const ROOM_RE = /^[A-Z0-9]{3,12}$/;
const PLAYER_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SNAPSHOT_MAX = 64 * 1024;
const SNAPSHOT_KEYS_MAX = 40;
const MAX_BLOCKS = 200;
const MAX_REPORTS = 2000;
const REPORT_KEEP_MS = 30 * 24 * 3600 * 1000;
const EVIDENCE_KEEP_MS = 7 * 24 * 3600 * 1000;
const MOVED_KEEP_MS = 365 * 24 * 3600 * 1000;
const CHAT_KEEP_MS = 30 * 60 * 1000;
const CHAT_LINES = 40;
const MAX_CHAT_ROOMS = 5000;
const NOTE_MAX = 200;
export const REPORT_REASONS = ['abusive-chat', 'cheating', 'bad-name', 'other'];
const HOUR = 3600 * 1000;
// Rate limits: [windowMs, max]
const LIMITS = {
  redeemDev: [HOUR, 5],
  redeemIp: [HOUR, 10],
  create: [24 * HOUR, 6],
  sync: [HOUR, 30],
  report: [10 * 60 * 1000, 5],
  reportDay: [24 * HOUR, 20],
  reportIp: [24 * HOUR, 60],
  block: [10 * 60 * 1000, 30]
};
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------------------------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------------------------
// rec:      { [codeHash]: { dev, at } }
// devs:     { [dev]: { hash, at, snap, snapAt } }       the code and synced progress of a device
// moved:    { [oldDev]: at }                             identities that moved away from a device
// blocks:   { [dev]: [{ dev, name, at }] }               who this device blocked
// reports:  [{ id, at, by, dev, name, reason, note, kind, room, gameId, lines, dismissed }]
// sanction: { [dev]: { muteUntil, rename } }
function emptyData() {
  return { rec: {}, devs: {}, moved: {}, blocks: {}, reports: [], sanction: {} };
}
let indexFor = null;
const blockers = new Map(); // dev -> Set(devs that blocked it)

function nullProto(o) {
  return Object.assign(Object.create(null), o && typeof o === 'object' ? o : {});
}

function getData() {
  let data = loadStoreKey(STORE_KEY);
  if (!data || typeof data !== 'object') {
    data = emptyData();
    saveStoreKey(STORE_KEY, data);
  }
  if (indexFor !== data) {
    for (const k of ['rec', 'devs', 'moved', 'blocks', 'sanction']) {
      if (!data[k] || typeof data[k] !== 'object' || Object.getPrototypeOf(data[k]) !== null) data[k] = nullProto(data[k]);
    }
    if (!Array.isArray(data.reports)) data.reports = [];
    rebuildBlockers(data);
    indexFor = data;
  }
  return data;
}
function rebuildBlockers(data) {
  blockers.clear();
  for (const [by, list] of Object.entries(data.blocks)) {
    for (const b of Array.isArray(list) ? list : []) {
      if (!blockers.has(b.dev)) blockers.set(b.dev, new Set());
      blockers.get(b.dev).add(by);
    }
  }
}
function save() { saveStoreKey(STORE_KEY, getData()); }

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------
const hits = new Map();
function limited(kind, key) {
  const [windowMs, max] = LIMITS[kind];
  const k = `${kind}:${key}`;
  const now = Date.now();
  const list = (hits.get(k) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { hits.set(k, list); bumpCounter(`limit-trust-${kind}`); return true; }
  list.push(now);
  if (!hits.has(k) && hits.size > 20000) hits.delete(hits.keys().next().value);
  hits.set(k, list);
  return false;
}
export function __resetTrustLimits() { hits.clear(); }

export function hashCode(code) {
  return crypto.createHmac('sha256', PEPPER).update(`recovery:${code}`).digest('hex');
}
// Opaque per-device key shown to the admin and used for unblocking (never the device id).
function keyOf(dev) {
  return 'k_' + crypto.createHmac('sha256', PEPPER).update(`key:${dev}`).digest('base64url').slice(0, 16);
}
export function newRecoveryCode() {
  const bytes = crypto.randomBytes(CODE_LEN);
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET[bytes[i] % 32]; // 256 % 32 == 0: uniform
  return out.match(/.{4}/g).join('-');
}
// Upper case, with spaces and dashes dropped. Codes never hold I, O, 0 or 1.
export function normalizeCode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s-]+/g, '');
  if (clean.length !== CODE_LEN) return null;
  for (const ch of clean) if (!CODE_ALPHABET.includes(ch)) return null;
  return clean.match(/.{4}/g).join('-');
}

function cleanSnapshot(snap) {
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return null;
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(snap)) {
    if (!/^[A-Za-z0-9_]{1,48}$/.test(k) || typeof v !== 'string') continue;
    if (++n > SNAPSHOT_KEYS_MAX) break;
    out[k] = v;
  }
  if (JSON.stringify(out).length > SNAPSHOT_MAX) return null;
  return out;
}

function devFrom(socket, payload) {
  const d = payload && typeof payload.deviceId === 'string' ? payload.deviceId : null;
  if (d && DEVICE_ID_RE.test(d)) return d;
  const s = socket?.data?.deviceId;
  return typeof s === 'string' && DEVICE_ID_RE.test(s) ? s : null;
}

function cleanText(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// ---------------------------------------------------------------------------------------------
// Checks used by the room engines (cheap, in memory)
// ---------------------------------------------------------------------------------------------
// True when `viewerDev` blocked `fromDev`.
export function isBlockedBy(viewerDev, fromDev) {
  if (!viewerDev || !fromDev || viewerDev === fromDev) return false;
  getData();
  return Boolean(blockers.get(fromDev)?.has(viewerDev));
}
// Either blocked the other (quick match keeps them apart).
export function eitherBlocked(a, b) {
  return isBlockedBy(a, b) || isBlockedBy(b, a);
}
// Socket ids that must not receive chat from this device (their device blocked it).
export function hiddenSocketIds(fromDev) {
  if (!fromDev) return [];
  getData();
  const set = blockers.get(fromDev);
  if (!set || set.size === 0) return [];
  const out = [];
  for (const dev of set) out.push(...socketIdsOfDevice(dev));
  return out;
}
export function chatMuted(dev) {
  if (!dev) return false;
  const s = getData().sanction[dev];
  return Boolean(s && s.muteUntil && s.muteUntil > Date.now());
}
export function forcedName(dev) {
  if (!dev) return null;
  const s = getData().sanction[dev];
  return s && s.rename ? s.rename : null;
}

// Recent chat lines per room, kept in memory for evidence (index.js and gameRooms.js call this).
const chatLog = new Map(); // `${kind}:${room}` -> [{ dev, name, text, at }]
export function noteChatLine(kind, room, dev, name, text) {
  if (!room || !dev || !text) return;
  const key = `${kind}:${room}`;
  let list = chatLog.get(key);
  if (!list) {
    if (chatLog.size >= MAX_CHAT_ROOMS) chatLog.delete(chatLog.keys().next().value);
    list = [];
    chatLog.set(key, list);
  }
  const now = Date.now();
  list.push({ dev, name: String(name || '').slice(0, 24), text: String(text).slice(0, 300), at: now });
  while (list.length > CHAT_LINES || (list.length && now - list[0].at > CHAT_KEEP_MS)) list.shift();
}

// gameRooms.js tells us how to find a seat: (code, playerId) -> { dev, name, isBot, gameId, devs }
let gameSeatResolver = () => null;
export function setGameSeatResolver(fn) {
  if (typeof fn === 'function') gameSeatResolver = fn;
}
let bingoRoomGetter = () => null;

// A seat in a room the asking device also sits in, or null.
function resolveSeat(kind, room, playerId, meDev) {
  room = String(room || '').trim().toUpperCase();
  playerId = String(playerId || '');
  if (!ROOM_RE.test(room) || !PLAYER_RE.test(playerId)) return null;
  if (kind === 'game') {
    const s = gameSeatResolver(room, playerId);
    if (!s || !Array.isArray(s.devs) || !s.devs.includes(meDev)) return null;
    return { dev: s.dev || null, name: s.name || '', isBot: Boolean(s.isBot), gameId: s.gameId || null, room };
  }
  if (playerId.startsWith('bot')) return { dev: null, name: '', isBot: true, gameId: 'bingo', room };
  const seats = bingoRoomSeats(room);
  if (![...seats.values()].includes(meDev)) return null;
  const dev = bingoSeatDevice(room, playerId);
  const live = bingoRoomGetter(room)?.players?.[playerId];
  if (!dev && !live) return null;
  return { dev, name: live?.name || profileName(dev) || '', isBot: Boolean(live?.isBot), gameId: 'bingo', room };
}

// ---------------------------------------------------------------------------------------------
// Recovery
// ---------------------------------------------------------------------------------------------
function status(dev) {
  const data = getData();
  const d = data.devs[dev];
  return { success: true, hasCode: Boolean(d && d.hash), at: d?.at || null, syncedAt: d?.snapAt || null, moved: hasOwn(data.moved, dev) };
}

export function createCode(dev, snapshot) {
  const data = getData();
  const old = data.devs[dev];
  if (old && old.hash) delete data.rec[old.hash];
  let code = newRecoveryCode();
  let hash = hashCode(code);
  while (data.rec[hash]) { code = newRecoveryCode(); hash = hashCode(code); }
  const now = Date.now();
  data.rec[hash] = { dev, at: now };
  const snap = cleanSnapshot(snapshot);
  data.devs[dev] = { hash, at: now, snap: snap || old?.snap || null, snapAt: snap ? now : old?.snapAt || null };
  delete data.moved[dev];
  save();
  return code;
}

// Moves everything this server keeps for `fromDev` to `toDev`.
function moveIdentity(fromDev, toDev, hash) {
  const data = getData();
  const now = Date.now();
  // The new device's own code (if any) stops working: its identity is replaced.
  const mineBefore = data.devs[toDev];
  if (mineBefore && mineBefore.hash && mineBefore.hash !== hash) delete data.rec[mineBefore.hash];
  data.devs[toDev] = { ...data.devs[fromDev], at: data.devs[fromDev]?.at || now };
  delete data.devs[fromDev];
  data.rec[hash] = { dev: toDev, at: data.rec[hash]?.at || now };
  // Blocks made by the old device, and blocks of it by others.
  if (data.blocks[fromDev]) { data.blocks[toDev] = data.blocks[fromDev]; delete data.blocks[fromDev]; }
  for (const list of Object.values(data.blocks)) for (const b of list) if (b.dev === fromDev) b.dev = toDev;
  // A mute or rename follows the player.
  if (data.sanction[fromDev]) {
    const a = data.sanction[fromDev];
    const b = data.sanction[toDev] || {};
    data.sanction[toDev] = { muteUntil: Math.max(a.muteUntil || 0, b.muteUntil || 0) || null, rename: a.rename || b.rename || null };
    delete data.sanction[fromDev];
  }
  for (const r of data.reports) if (r.dev === fromDev) r.dev = toDev;
  data.moved[fromDev] = now;
  delete data.moved[toDev];
  rebuildBlockers(data);
  save();
  try { moveFriendsProfile(fromDev, toDev); } catch (err) { console.warn('[Trust] friends move failed:', err.message); }
  try { moveLeaderboardDevice(fromDev, toDev); } catch (err) { console.warn('[Trust] board move failed:', err.message); }
  notifyDevice(fromDev, 'identity:moved', {});
}

export function redeemCode(dev, input) {
  const code = normalizeCode(input);
  if (!code) return { success: false, code: 'bad-code', error: 'Recovery codes have 16 letters and numbers.' };
  const data = getData();
  const hash = hashCode(code);
  const rec = data.rec[hash];
  if (!rec) return { success: false, code: 'not-found', error: 'That code did not work. Check it and try again.' };
  const from = rec.dev;
  const snap = data.devs[from]?.snap || null;
  const name = forcedName(from) || profileName(from) || null;
  if (from !== dev) moveIdentity(from, dev, hash);
  return { success: true, snapshot: snap, name, same: from === dev };
}

// ---------------------------------------------------------------------------------------------
// Block and report
// ---------------------------------------------------------------------------------------------
function setBlock(me, target, name, on) {
  const data = getData();
  let list = Array.isArray(data.blocks[me]) ? data.blocks[me] : [];
  list = list.filter(b => b.dev !== target);
  if (on) {
    list.unshift({ dev: target, name: String(name || '').slice(0, 24), at: Date.now() });
    list = list.slice(0, MAX_BLOCKS);
  }
  if (list.length) data.blocks[me] = list; else delete data.blocks[me];
  rebuildBlockers(data);
  save();
  if (on) { try { unfriendDevices(me, target); } catch {} }
}

function fileReport(me, seat, reason, note, kind) {
  const data = getData();
  const now = Date.now();
  // One open report per reporter and player a day; more only adds noise.
  const dup = data.reports.find(r => r.by === keyOf(me) && r.dev === seat.dev && !r.dismissed && now - r.at < 24 * HOUR);
  if (dup) return { success: true, duplicate: true };
  const lines = (chatLog.get(`${kind}:${seat.room}`) || [])
    .filter(l => l.dev === seat.dev && now - l.at < CHAT_KEEP_MS)
    .slice(-10)
    .map(l => ({ name: l.name, text: l.text, at: l.at }));
  data.reports.unshift({
    id: crypto.randomBytes(6).toString('base64url'),
    at: now,
    by: keyOf(me),
    dev: seat.dev,
    name: seat.name,
    reason,
    note: note ? maskAbuse(note).text : '',
    kind,
    room: seat.room,
    gameId: seat.gameId,
    lines,
    dismissed: false
  });
  if (data.reports.length > MAX_REPORTS) data.reports.length = MAX_REPORTS;
  save();
  bumpCounter('trust-report');
  return { success: true };
}

// Old reports and old evidence go away; moved markers expire after a year.
export function pruneTrust(now = Date.now()) {
  const data = getData();
  const before = data.reports.length;
  data.reports = data.reports.filter(r => now - r.at < REPORT_KEEP_MS);
  let changed = data.reports.length !== before;
  for (const r of data.reports) {
    if (r.lines?.length && now - r.at > EVIDENCE_KEEP_MS) { r.lines = []; changed = true; }
  }
  for (const [dev, at] of Object.entries(data.moved)) if (now - at > MOVED_KEEP_MS) { delete data.moved[dev]; changed = true; }
  for (const [dev, s] of Object.entries(data.sanction)) {
    if (!s.rename && (!s.muteUntil || s.muteUntil < now)) { delete data.sanction[dev]; changed = true; }
  }
  if (changed) save();
}

// Open reports grouped by player, for the admin.
export function reportSummary() {
  const data = getData();
  const groups = new Map();
  for (const r of data.reports) {
    if (r.dismissed || !r.dev) continue;
    const key = keyOf(r.dev);
    let g = groups.get(key);
    if (!g) {
      const s = data.sanction[r.dev] || {};
      g = {
        key, name: r.name, names: [], count: 0, reporters: new Set(), reasons: {}, lastAt: 0, games: [],
        notes: [], lines: [], mutedUntil: s.muteUntil && s.muteUntil > Date.now() ? s.muteUntil : null, renamed: s.rename || null
      };
      groups.set(key, g);
    }
    g.count++;
    g.reporters.add(r.by);
    g.reasons[r.reason] = (g.reasons[r.reason] || 0) + 1;
    if (r.at > g.lastAt) { g.lastAt = r.at; g.name = r.name || g.name; }
    if (r.name && !g.names.includes(r.name) && g.names.length < 5) g.names.push(r.name);
    if (r.gameId && !g.games.includes(r.gameId) && g.games.length < 5) g.games.push(r.gameId);
    if (r.note && g.notes.length < 5) g.notes.push({ reason: r.reason, text: r.note, at: r.at });
    for (const l of r.lines || []) if (g.lines.length < 12 && !g.lines.some(x => x.at === l.at && x.text === l.text)) g.lines.push(l);
  }
  const players = [...groups.values()]
    .map(g => ({ ...g, reporters: g.reporters.size, lines: g.lines.sort((a, b) => a.at - b.at) }))
    .sort((a, b) => b.reporters - a.reporters || b.lastAt - a.lastAt);
  return { players, open: players.reduce((a, g) => a + g.count, 0) };
}

function devOfKey(key) {
  const data = getData();
  for (const r of data.reports) if (r.dev && keyOf(r.dev) === key) return r.dev;
  return null;
}

export function adminAction({ key, action, hours, name }) {
  const dev = typeof key === 'string' ? devOfKey(key) : null;
  if (!dev) return { success: false, error: 'Player not found.' };
  const data = getData();
  const s = data.sanction[dev] || {};
  if (action === 'mute') {
    const h = [1, 24, 72, 168, 720].includes(Number(hours)) ? Number(hours) : 24;
    s.muteUntil = Date.now() + h * HOUR;
  } else if (action === 'unmute') {
    s.muteUntil = null;
  } else if (action === 'rename') {
    const clean = normalizeName(name, 20);
    s.rename = clean && !maskAbuse(clean).text.includes('*') ? clean : `Player ${crypto.randomInt(1000, 9999)}`;
    notifyDevice(dev, 'identity:renamed', { name: s.rename });
  } else if (action === 'dismiss') {
    for (const r of data.reports) if (r.dev === dev) r.dismissed = true;
  } else {
    return { success: false, error: 'Unknown action.' };
  }
  if (s.muteUntil || s.rename) data.sanction[dev] = s; else delete data.sanction[dev];
  save();
  return { success: true, mutedUntil: s.muteUntil || null, renamed: s.rename || null };
}

// ---------------------------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------------------------
setTrustHooks({ blocked: isBlockedBy, forcedName });

export function registerTrust(app, io, { ready, getBingoRoom } = {}) {
  if (typeof getBingoRoom === 'function') bingoRoomGetter = getBingoRoom;
  const whenReady = ready && typeof ready.then === 'function' ? ready : Promise.resolve();

  app.get('/api/admin/trust/reports', requireAdminAuth, (req, res) => {
    whenReady.then(() => res.json({ success: true, ...reportSummary() })).catch(() => res.status(500).json({ success: false }));
  });
  app.post('/api/admin/trust/action', requireAdminAuth, (req, res) => {
    whenReady.then(() => {
      const out = adminAction(req.body || {});
      res.status(out.success ? 200 : 400).json(out);
    }).catch(() => res.status(500).json({ success: false }));
  });

  io.on('connection', (socket) => {
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') { cb = payload; payload = {}; }
        if (!payload || typeof payload !== 'object') payload = {};
        const reply = typeof cb === 'function' ? cb : () => {};
        whenReady.then(() => {
          const dev = devFrom(socket, payload);
          if (!dev) return reply({ success: false, code: 'no-device', error: 'Not connected yet. Try again in a moment.' });
          return handler(dev, payload, reply);
        }).catch((err) => {
          console.error(`[Trust] ${event} failed:`, err);
          reply({ success: false, code: 'server', error: 'Something went wrong on the server. Try again.' });
        });
      });
    };

    on('recovery:status', (dev, _p, cb) => cb(status(dev)));

    on('recovery:create', (dev, { snapshot }, cb) => {
      if (limited('create', dev)) return cb({ success: false, code: 'limit', error: 'Too many new codes today. Try again tomorrow.' });
      cb({ success: true, code: createCode(dev, snapshot) });
    });

    on('recovery:sync', (dev, { snapshot }, cb) => {
      const data = getData();
      const d = data.devs[dev];
      if (!d || !d.hash) return cb({ success: false, code: 'no-code' });
      if (limited('sync', dev)) return cb({ success: false, code: 'limit' });
      const snap = cleanSnapshot(snapshot);
      if (!snap) return cb({ success: false, code: 'too-big' });
      d.snap = snap;
      d.snapAt = Date.now();
      save();
      cb({ success: true, syncedAt: d.snapAt });
    });

    on('recovery:redeem', (dev, { code }, cb) => {
      // Every try counts, right or wrong, per install and per network.
      if (limited('redeemDev', dev) || limited('redeemIp', socketIp(socket))) {
        return cb({ success: false, code: 'limit', error: 'Too many tries. Wait an hour and try again.' });
      }
      cb(redeemCode(dev, code));
    });

    on('trust:block', (dev, { kind, room, playerId, block }, cb) => {
      if (limited('block', dev)) return cb({ success: false, code: 'limit', error: 'Too many changes. Try again in a few minutes.' });
      const seat = resolveSeat(kind === 'game' ? 'game' : 'bingo', room, playerId, dev);
      if (!seat) return cb({ success: false, code: 'not-found', error: 'That player is not in your room.' });
      const want = block !== false;
      // Bots (also the ones shown as players) cannot be told apart from people: say yes.
      if (seat.isBot || !seat.dev) return cb({ success: true, blocked: want });
      if (seat.dev === dev) return cb({ success: false, code: 'self', error: 'That is you.' });
      setBlock(dev, seat.dev, seat.name, want);
      cb({ success: true, blocked: want });
    });

    on('trust:blockedHere', (dev, { kind, room }, cb) => {
      const data = getData();
      const mine = new Set((data.blocks[dev] || []).map(b => b.dev));
      if (!mine.size) return cb({ success: true, ids: [] });
      room = String(room || '').trim().toUpperCase();
      if (!ROOM_RE.test(room)) return cb({ success: true, ids: [] });
      const ids = [];
      if (kind === 'game') {
        const s = gameSeatResolver(room, null);
        if (s && Array.isArray(s.devs) && s.devs.includes(dev)) {
          for (const [pid, d] of s.seats || []) if (mine.has(d)) ids.push(pid);
        }
      } else {
        const seats = bingoRoomSeats(room);
        if ([...seats.values()].includes(dev)) for (const [pid, d] of seats) if (mine.has(d)) ids.push(pid);
      }
      cb({ success: true, ids });
    });

    on('trust:blockList', (dev, _p, cb) => {
      const list = (getData().blocks[dev] || []).map(b => ({ id: keyOf(b.dev), name: b.name, at: b.at }));
      cb({ success: true, list });
    });

    on('trust:unblock', (dev, { id }, cb) => {
      const hit = (getData().blocks[dev] || []).find(b => keyOf(b.dev) === id);
      if (hit) setBlock(dev, hit.dev, hit.name, false);
      cb({ success: true });
    });

    on('trust:report', (dev, { kind, room, playerId, reason, note }, cb) => {
      kind = kind === 'game' ? 'game' : 'bingo';
      if (!REPORT_REASONS.includes(reason)) return cb({ success: false, code: 'bad-reason', error: 'Pick a reason.' });
      if (limited('report', dev) || limited('reportDay', dev) || limited('reportIp', socketIp(socket))) {
        return cb({ success: false, code: 'limit', error: 'Too many reports for now. Try again later.' });
      }
      const seat = resolveSeat(kind, room, playerId, dev);
      if (!seat) return cb({ success: false, code: 'not-found', error: 'That player is not in your room.' });
      if (seat.dev === dev) return cb({ success: false, code: 'self', error: 'That is you.' });
      if (seat.isBot || !seat.dev) return cb({ success: true });
      cb(fileReport(dev, seat, reason, cleanText(note, NOTE_MAX), kind));
    });
  });

  const sweep = setInterval(() => { try { pruneTrust(); } catch (err) { console.warn('[Trust] prune failed:', err.message); } }, 6 * HOUR);
  sweep.unref?.();
}
