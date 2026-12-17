// Friends, online presence, room invites and "your turn" pushes. There are no accounts: each
// install has a random device id (client localStorage) that it sends on connect. The device id is
// a secret and never leaves the server; other players see an opaque friend id and a short friend
// code instead.
//
// Hooks used by index.js (one line each):
//   registerFriends(app, io, { getRoom, ready })  socket handlers below
//   noteSeat(socket, room, player)                 a socket took a seat (attachSocket)
//   notifyTurn(room)                               the turn may have moved (armTurnTimer)
//
// Profiles persist in the analytics store under 'friends_data' (disk cache, plus PostgreSQL when
// DATABASE_URL is set). Presence, room membership and throttles are in memory only.
//
// A profile (friend code, friend list, push subscriptions) is written only once the device does
// something with friends: opens its friend list or code, sends or answers a request, or links a
// push subscription for turn alerts. presence:hello alone keeps the device in memory. lastSeen is
// kept in memory and written on a slow timer, and only for profiles that someone links to.
import crypto from 'crypto';
import webpush from 'web-push';
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';
import { socketIp } from './clientIp.js';
import { normalizeName } from './names.js';
import { settingsOf } from './gameModes.js';

const STORE_KEY = 'friends_data';
const MAX_FRIENDS = 100;
const MAX_INCOMING = 50;
const MAX_OUTGOING = 50;
const MAX_SUBS = 3;
const NAME_MAX = 24;
const CODE_LEN = 6;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const FRIEND_ID_RE = /^f_[A-Za-z0-9_-]{6,24}$/;
const ROOM_ID_RE = /^[A-Z0-9]{3,12}$/;
const PLAYER_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const MAX_PLAYERS = 4;

const REQUEST_WINDOW_MS = 10 * 60 * 1000;
const REQUEST_MAX = 10;
const INVITE_WINDOW_MS = 10 * 60 * 1000;
const INVITE_MAX = 20;
const INVITE_SAME_FRIEND_MS = 15 * 1000;
const TURN_PUSH_GAP_MS = 30 * 1000;
const MEMBERS_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TRACKED_ROOMS = 5000;
const ICON = '/icons/icon-192-v3.png';
const NEW_PROFILE_WINDOW_MS = 60 * 60 * 1000;
const NEW_PROFILE_MAX = 30;
// Friend-code lookups (hits and misses), so codes cannot be guessed by trying many.
const LOOKUP_WINDOW_MS = 10 * 60 * 1000;
const LOOKUP_MAX_DEVICE = 10;
const LOOKUP_MAX_IP = 30;
// Speed mode turns are 10 s long; a hidden player hears about them at most once a minute.
const TURN_PUSH_GAP_SPEED_MS = 60 * 1000;
// Profiles with no friends or requests that have not been seen for this long are dropped.
const IDLE_PROFILE_MS = 30 * 24 * 60 * 60 * 1000;
// lastSeen is written to the store at most this often.
const LAST_SEEN_FLUSH_MS = 10 * 60 * 1000;
// Most throttle keys kept in memory; the oldest are dropped beyond this.
const MAX_HIT_KEYS = 20000;
const MAX_META = 20000;
const PUSH_TIMEOUT_MS = 10000;
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// ---------------------------------------------------------------------------------------------
// Stored profiles: { profiles: { [deviceId]: Profile } }
// Profile: { fid, code, name, createdAt, lastSeen, friends: [fid], incoming: [{ fid, at }],
//            outgoing: [fid], subs: [PushSubscription], turnPush: bool }
// ---------------------------------------------------------------------------------------------
let indexFor = null;     // the data object the indexes were built from
const byFid = new Map(); // fid -> deviceId
const byCode = new Map(); // code -> deviceId

function getData() {
  let data = loadStoreKey(STORE_KEY);
  if (!data || typeof data !== 'object' || !data.profiles || typeof data.profiles !== 'object') {
    data = { profiles: {} };
    saveStoreKey(STORE_KEY, data);
  }
  if (indexFor !== data) {
    // Device ids are user supplied: keep them off Object.prototype ("constructor", "__proto__").
    if (Object.getPrototypeOf(data.profiles) !== null) {
      data.profiles = Object.assign(Object.create(null), data.profiles);
    }
    byFid.clear();
    byCode.clear();
    for (const [dev, p] of Object.entries(data.profiles)) {
      if (p && p.fid) byFid.set(p.fid, dev);
      if (p && p.code) byCode.set(p.code, dev);
    }
    indexFor = data;
  }
  return data;
}

function save() {
  saveStoreKey(STORE_KEY, getData());
}

function profileOf(deviceId) {
  if (typeof deviceId !== 'string' || !deviceId) return null;
  const profiles = getData().profiles;
  return hasOwn(profiles, deviceId) ? profiles[deviceId] || null : null;
}

function deviceOfFid(fid) {
  getData();
  return typeof fid === 'string' ? byFid.get(fid) || null : null;
}

function randomCode() {
  const bytes = crypto.randomBytes(CODE_LEN);
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function ensureProfile(deviceId, name) {
  const data = getData();
  let p = profileOf(deviceId);
  if (!p) {
    // What the device told us before it had a profile (presence:hello, prefs, push:device).
    const m = meta.get(deviceId) || {};
    meta.delete(deviceId);
    let code = randomCode();
    for (let i = 0; i < 20 && byCode.has(code); i++) code = randomCode();
    p = {
      fid: `f_${crypto.randomBytes(9).toString('base64url')}`,
      code,
      name: name || m.name || 'Player',
      createdAt: Date.now(),
      lastSeen: Date.now(),
      friends: [],
      incoming: [],
      outgoing: [],
      subs: m.sub ? [m.sub] : [],
      turnPush: m.turnPush === true
    };
    data.profiles[deviceId] = p;
    byFid.set(p.fid, deviceId);
    byCode.set(p.code, deviceId);
    save();
  } else if (name && name !== p.name) {
    p.name = name;
    save();
  }
  p.friends = Array.isArray(p.friends) ? p.friends : [];
  p.incoming = Array.isArray(p.incoming) ? p.incoming : [];
  p.outgoing = Array.isArray(p.outgoing) ? p.outgoing : [];
  p.subs = Array.isArray(p.subs) ? p.subs : [];
  return p;
}

function cleanName(value) {
  return normalizeName(value, NAME_MAX); // names.js: same rules as room names
}

function sameSubscription(a, b) {
  return Boolean(a && b && a.endpoint === b.endpoint && a.keys?.p256dh === b.keys?.p256dh &&
    a.keys?.auth === b.keys?.auth && (a.expirationTime ?? null) === (b.expirationTime ?? null));
}

function isValidSubscription(sub) {
  return Boolean(
    sub && typeof sub === 'object' &&
    typeof sub.endpoint === 'string' && /^https:\/\//.test(sub.endpoint) && sub.endpoint.length < 1000 &&
    sub.keys && typeof sub.keys.p256dh === 'string' && typeof sub.keys.auth === 'string' &&
    sub.keys.p256dh.length < 200 && sub.keys.auth.length < 100
  );
}

// ---------------------------------------------------------------------------------------------
// Live state
// ---------------------------------------------------------------------------------------------
let ioRef = null;
let getRoomRef = () => null;
const online = new Map();   // deviceId -> Map(socketId -> { hidden })
const members = new Map();  // roomId -> { at, seats: Map(playerId -> deviceId) }
const hits = new Map();     // `${kind}:${deviceId}` -> [timestamps]
const lastInvite = new Map(); // `${fromDev}>${toDev}` -> time
const turnPushed = new Map(); // deviceId -> { key, at }
const awayPushed = new Map(); // `${roomId}:${playerId}` -> time: pushed once while disconnected
const meta = new Map();       // deviceId -> { name, turnPush, sub } for devices with no profile yet
const seen = new Map();       // deviceId -> last time seen (memory; flushed on a timer)

// Tests can swap the push sender; production uses web-push.
let sendPush = (subscription, payload, options) => webpush.sendNotification(subscription, payload, { timeout: PUSH_TIMEOUT_MS, ...options });
export function __setPushSender(fn) { sendPush = fn; }

setInterval(() => {
  const now = Date.now();
  for (const [roomId, m] of members) if (now - m.at > MEMBERS_TTL_MS) members.delete(roomId);
  for (const [k, list] of hits) {
    const kept = list.filter(t => now - t < Math.max(REQUEST_WINDOW_MS, INVITE_WINDOW_MS, NEW_PROFILE_WINDOW_MS));
    if (kept.length) hits.set(k, kept); else hits.delete(k);
  }
  for (const [k, t] of lastInvite) if (now - t > INVITE_SAME_FRIEND_MS) lastInvite.delete(k);
  for (const [k, v] of turnPushed) if (now - v.at > 60 * 60 * 1000) turnPushed.delete(k);
  for (const [k, t] of awayPushed) if (now - t > MEMBERS_TTL_MS) awayPushed.delete(k);
  for (const dev of meta.keys()) if (!online.has(dev)) meta.delete(dev);
}, 10 * 60 * 1000).unref?.();

// lastSeen: kept in memory, written every LAST_SEEN_FLUSH_MS, and only for profiles that matter
// later (someone links to them, or they get turn pushes). One store write per flush at most.
export function flushLastSeen(now = Date.now()) {
  for (const dev of online.keys()) seen.set(dev, now);
  let changed = false;
  for (const [dev, t] of seen) {
    const p = profileOf(dev);
    if (!p) continue;
    const linked = p.friends.length + p.incoming.length + p.outgoing.length + p.subs.length;
    if (linked > 0 && (p.lastSeen || 0) < t - 60 * 1000) { p.lastSeen = t; changed = true; }
  }
  seen.clear();
  if (changed) save();
  return changed;
}
setInterval(() => {
  try { flushLastSeen(); } catch (err) { console.warn('[Friends] lastSeen flush failed:', err.message); }
}, LAST_SEEN_FLUSH_MS).unref?.();

// Daily: drop idle profiles nobody links to, so the store stays bounded.
setInterval(() => {
  try {
    const data = getData();
    const now = Date.now();
    let removed = 0;
    for (const [dev, p] of Object.entries(data.profiles)) {
      if (online.has(dev)) continue;
      const linked = (p.friends?.length || 0) + (p.incoming?.length || 0) + (p.outgoing?.length || 0);
      const last = Math.max(p.lastSeen || p.createdAt || 0, seen.get(dev) || 0);
      if (linked === 0 && now - last > IDLE_PROFILE_MS) {
        delete data.profiles[dev];
        removed++;
      }
    }
    if (removed) { indexFor = null; save(); }
  } catch (err) {
    console.warn('[Friends] profile sweep failed:', err.message);
  }
}, 24 * 60 * 60 * 1000).unref?.();

function limited(kind, deviceId, windowMs, max) {
  const key = `${kind}:${deviceId}`;
  const now = Date.now();
  const had = hits.get(key);
  const list = (had || []).filter(t => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now);
  // Bounded: a flood of new keys pushes out the oldest (Map keeps insertion order).
  if (!had && hits.size >= MAX_HIT_KEYS) hits.delete(hits.keys().next().value);
  hits.set(key, list);
  return false;
}

function setMeta(deviceId, patch) {
  if (!meta.has(deviceId) && meta.size >= MAX_META) meta.delete(meta.keys().next().value);
  meta.set(deviceId, { ...(meta.get(deviceId) || {}), ...patch });
}

function socketsOf(deviceId) {
  const map = online.get(deviceId);
  if (!map || !ioRef) return [];
  const out = [];
  for (const sid of map.keys()) {
    const s = ioRef.sockets.sockets.get(sid);
    if (s) out.push(s);
  }
  return out;
}

function emitToDevice(deviceId, event, payload) {
  for (const s of socketsOf(deviceId)) s.emit(event, payload);
}

// True when no open window of this device is in the foreground.
function deviceAway(deviceId) {
  const map = online.get(deviceId);
  if (!map || map.size === 0) return true;
  for (const v of map.values()) if (!v.hidden) return false;
  return true;
}

function statusOf(deviceId) {
  const socks = socketsOf(deviceId);
  if (socks.length === 0) return 'offline';
  let status = 'online';
  for (const s of socks) {
    const room = s.data?.roomId ? getRoomRef(s.data.roomId) : null;
    if (!room) continue;
    const inRound = room.status === 'playing' && Array.isArray(room.turnOrder) && room.turnOrder.includes(s.data.playerId);
    if (inRound) return 'in-game';
    status = 'in-room';
  }
  return status;
}

function recordMember(roomId, playerId, deviceId) {
  if (!roomId || !playerId || !deviceId) return;
  let m = members.get(roomId);
  if (!m) {
    if (members.size >= MAX_TRACKED_ROOMS) {
      // Drop the oldest entry: Map keeps insertion order.
      const first = members.keys().next().value;
      members.delete(first);
    }
    m = { at: Date.now(), seats: new Map() };
    members.set(roomId, m);
  }
  m.at = Date.now();
  m.seats.set(playerId, deviceId);
}

// Online friends hear that this device's presence changed; their open Friends screen refetches.
function announcePresence(deviceId) {
  const p = profileOf(deviceId);
  if (!p) return;
  for (const fid of p.friends) {
    const dev = deviceOfFid(fid);
    if (dev && online.has(dev)) emitToDevice(dev, 'friends:changed', { kind: 'presence' });
  }
}

async function pushToDevice(deviceId, body) {
  const p = profileOf(deviceId);
  if (!p || !p.subs.length) return { delivered: 0, failed: 0 };
  const payload = JSON.stringify({ icon: ICON, timestamp: Date.now(), ...body });
  let delivered = 0;
  let failed = 0;
  const dead = new Set();
  await Promise.allSettled(p.subs.map(async (sub) => {
    try {
      await sendPush(sub, payload, { TTL: body.kind === 'turn' ? 120 : 60 * 60, urgency: 'high', timeout: PUSH_TIMEOUT_MS });
      delivered++;
    } catch (err) {
      failed++;
      if (err && (err.statusCode === 404 || err.statusCode === 410)) dead.add(sub.endpoint);
    }
  }));
  if (dead.size) {
    p.subs = p.subs.filter(s => !dead.has(s.endpoint));
    save();
  }
  return { delivered, failed };
}

function friendView(fid) {
  const dev = deviceOfFid(fid);
  const p = dev ? profileOf(dev) : null;
  if (!p) return null;
  const last = Math.max(p.lastSeen || 0, seen.get(dev) || 0) || null;
  return { id: p.fid, name: p.name, status: statusOf(dev), lastSeen: online.has(dev) ? Date.now() : last };
}

function listFor(deviceId) {
  const me = ensureProfile(deviceId);
  const friends = me.friends.map(friendView).filter(Boolean);
  const incoming = me.incoming.map(r => {
    const dev = deviceOfFid(r.fid);
    const p = dev ? profileOf(dev) : null;
    return p ? { id: p.fid, name: p.name, at: r.at || null } : null;
  }).filter(Boolean);
  const outgoing = me.outgoing.map(fid => {
    const dev = deviceOfFid(fid);
    const p = dev ? profileOf(dev) : null;
    return p ? { id: p.fid, name: p.name } : null;
  }).filter(Boolean);
  return { success: true, code: me.code, friends, incoming, outgoing, turnPush: Boolean(me.turnPush), pushReady: me.subs.length > 0 };
}

function makeFriends(a, b) {
  const pa = profileOf(a);
  const pb = profileOf(b);
  if (!pa || !pb) return;
  if (!pa.friends.includes(pb.fid)) pa.friends.push(pb.fid);
  if (!pb.friends.includes(pa.fid)) pb.friends.push(pa.fid);
  pa.incoming = pa.incoming.filter(r => r.fid !== pb.fid);
  pb.incoming = pb.incoming.filter(r => r.fid !== pa.fid);
  pa.outgoing = pa.outgoing.filter(f => f !== pb.fid);
  pb.outgoing = pb.outgoing.filter(f => f !== pa.fid);
  save();
}

// A friend request from one device to another. A request back to someone who already asked you
// accepts theirs.
function createRequest(fromDev, toDev) {
  if (!toDev || fromDev === toDev) return { success: false, error: 'That is your own code.' };
  const me = ensureProfile(fromDev);
  const them = profileOf(toDev);
  if (!them) return { success: false, error: 'No player with that code.' };
  if (me.friends.includes(them.fid)) return { success: true, already: true, name: them.name };
  if (me.incoming.some(r => r.fid === them.fid)) {
    if (me.friends.length >= MAX_FRIENDS || them.friends.length >= MAX_FRIENDS) {
      return { success: false, error: `Friend lists hold up to ${MAX_FRIENDS} people.` };
    }
    makeFriends(fromDev, toDev);
    emitToDevice(toDev, 'friends:changed', { kind: 'accepted', name: me.name });
    return { success: true, accepted: true, name: them.name };
  }
  if (me.outgoing.includes(them.fid)) return { success: true, pending: true, name: them.name };
  if (me.friends.length >= MAX_FRIENDS) return { success: false, error: `Your friend list is full (${MAX_FRIENDS}).` };
  if (them.incoming.length >= MAX_INCOMING) return { success: false, error: 'That player has too many open requests.' };
  if (me.outgoing.length >= MAX_OUTGOING) return { success: false, error: 'You have too many requests waiting. Cancel some first.' };
  if (limited('request', fromDev, REQUEST_WINDOW_MS, REQUEST_MAX)) {
    return { success: false, error: 'Too many requests for now. Try again later.' };
  }
  them.incoming.push({ fid: me.fid, at: Date.now() });
  me.outgoing.push(them.fid);
  save();
  emitToDevice(toDev, 'friends:changed', { kind: 'request', name: me.name });
  if (deviceAway(toDev)) {
    pushToDevice(toDev, {
      kind: 'friend',
      title: 'Friend request',
      body: `${me.name} wants to add you as a friend.`,
      url: '/?friends=1',
      tag: `bingo-friend-${me.fid}`
    }).catch(() => {});
  }
  return { success: true, pending: true, name: them.name };
}

// ---------------------------------------------------------------------------------------------
// Hooks called from index.js
// ---------------------------------------------------------------------------------------------
export function noteSeat(socket, room, player) {
  try {
    const dev = socket?.data?.deviceId;
    // Back in the seat: the next time this player drops out they may get one more push.
    if (room && player) awayPushed.delete(`${room.id}:${player.id}`);
    if (dev && room && player && !player.isBot && !String(player.id).startsWith('bot')) {
      recordMember(room.id, player.id, dev);
      announcePresence(dev);
    }
  } catch (err) {
    console.warn('[Friends] noteSeat failed:', err.message);
  }
}

// Called whenever the turn clock is re-armed: a new turn, a reconnect, a disconnect. Pushes "It's
// your turn" to the current player:
//   - dropped out (no connection): once per away period; taking the seat again resets it
//   - connected with the app hidden: once per turn, at most every 30 s (60 s in Speed mode)
export function notifyTurn(room) {
  try {
    if (!room || room.status !== 'playing' || !Array.isArray(room.turnOrder) || room.turnOrder.length < 2) return;
    const playerId = room.turnOrder[room.currentTurnIndex];
    const player = room.players?.[playerId];
    if (!player || player.isBot) return;
    const dev = members.get(room.id)?.seats.get(playerId);
    if (!dev) return;
    const p = profileOf(dev);
    if (!p || !p.turnPush || !p.subs?.length) return;

    const now = Date.now();
    const key = `${room.id}:${room.currentGameIndex || 1}:${(room.calledNumbers || []).length}`;
    const disconnected = player.connected === false || !player.socketId;
    if (disconnected) {
      const awayKey = `${room.id}:${playerId}`;
      if (awayPushed.has(awayKey)) return;
      awayPushed.set(awayKey, now);
    } else {
      if (!online.get(dev)?.get(player.socketId)?.hidden) return;
      const gap = settingsOf(room).mode === 'speed' ? TURN_PUSH_GAP_SPEED_MS : TURN_PUSH_GAP_MS;
      const last = turnPushed.get(dev);
      if (last && (last.key === key || now - last.at < gap)) return;
    }
    turnPushed.set(dev, { key, at: now });
    pushToDevice(dev, {
      kind: 'turn',
      title: 'Your turn',
      body: `It's your turn in room ${room.id}.`,
      url: '/game',
      roomId: room.id,
      tag: `bingo-turn-${room.id}`
    }).catch(() => {});
  } catch (err) {
    console.warn('[Friends] notifyTurn failed:', err.message);
  }
}

// ---------------------------------------------------------------------------------------------
// Socket handlers
// ---------------------------------------------------------------------------------------------
export function registerFriends(app, io, { getRoom, ready } = {}) {
  ioRef = io;
  if (typeof getRoom === 'function') getRoomRef = getRoom;
  const whenReady = ready && typeof ready.then === 'function' ? ready : Promise.resolve();

  io.on('connection', (socket) => {
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') { cb = payload; payload = {}; }
        if (!payload || typeof payload !== 'object') payload = {};
        const reply = typeof cb === 'function' ? cb : () => {};
        whenReady.then(() => handler(payload, reply)).catch((err) => {
          console.error(`[Friends] ${event} failed:`, err);
          reply({ success: false, error: 'Something went wrong on the server. Try again.' });
        });
      });
    };
    const me = () => socket.data.deviceId || null;
    const needMe = (cb) => {
      if (me()) return false;
      cb({ success: false, error: 'Not connected yet. Try again in a moment.' });
      return true;
    };
    // This device's profile, made on its first friends action. New profiles are rate limited per
    // address (clientIp.js, the same address Express sees) so random ids cannot fill the store.
    const myProfile = (cb) => {
      const dev = me();
      const existing = profileOf(dev);
      if (existing) return ensureProfile(dev);
      if (limited('newprofile', socketIp(socket), NEW_PROFILE_WINDOW_MS, NEW_PROFILE_MAX)) {
        cb({ success: false, error: 'Too many new players from this network. Try again later.' });
        return null;
      }
      return ensureProfile(dev);
    };

    on('presence:hello', ({ deviceId, name, hidden, turnPush }, cb) => {
      if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) return cb({ success: false, error: 'Bad device id.' });
      const prev = socket.data.deviceId;
      if (prev && prev !== deviceId) {
        online.get(prev)?.delete(socket.id);
        if (online.get(prev)?.size === 0) online.delete(prev);
      }
      const wasOnline = online.has(deviceId);
      socket.data.deviceId = deviceId;
      // Presence only: an existing profile picks up a changed name or setting; a device with no
      // profile yet is remembered in memory until its first friends action.
      const p = profileOf(deviceId);
      const clean = cleanName(name);
      if (p) {
        let dirty = false;
        if (clean && clean !== p.name) { p.name = clean; dirty = true; }
        if (typeof turnPush === 'boolean' && p.turnPush !== turnPush) { p.turnPush = turnPush; dirty = true; }
        if (dirty) save();
      } else {
        setMeta(deviceId, {
          ...(clean ? { name: clean } : {}),
          ...(typeof turnPush === 'boolean' ? { turnPush } : {})
        });
      }
      seen.set(deviceId, Date.now());
      if (!online.has(deviceId)) online.set(deviceId, new Map());
      online.get(deviceId).set(socket.id, { hidden: hidden === true });
      // The seat may have been taken before hello arrived.
      const room = socket.data.roomId ? getRoomRef(socket.data.roomId) : null;
      if (room && socket.data.playerId) recordMember(room.id, socket.data.playerId, deviceId);
      if (!wasOnline || room) announcePresence(deviceId);
      cb({ success: true, code: p ? p.code : null, incoming: p ? p.incoming.length : 0 });
    });

    on('presence:visibility', ({ hidden }, cb) => {
      const dev = me();
      const entry = dev && online.get(dev)?.get(socket.id);
      if (entry) entry.hidden = hidden === true;
      // Leaving the app while it is your turn is the same as the turn arriving while away.
      if (entry && entry.hidden) {
        const room = socket.data.roomId ? getRoomRef(socket.data.roomId) : null;
        if (room) notifyTurn(room);
      }
      cb({ success: true });
    });

    on('presence:prefs', ({ turnPush }, cb) => {
      if (needMe(cb)) return;
      let p = profileOf(me());
      if (!p) {
        if (typeof turnPush === 'boolean') setMeta(me(), { turnPush });
        // Turn alerts on with a push subscription already known: that needs a stored profile.
        if (turnPush === true && meta.get(me())?.sub) {
          p = myProfile(cb);
          if (!p) return;
        } else {
          return cb({ success: true, turnPush: turnPush === true });
        }
      }
      if (typeof turnPush === 'boolean' && p.turnPush !== turnPush) { p.turnPush = turnPush; save(); }
      cb({ success: true, turnPush: Boolean(p.turnPush) });
    });

    // Associate this device with a push subscription (made by the existing /api/push flow).
    on('push:device', ({ subscription }, cb) => {
      if (needMe(cb)) return;
      if (!isValidSubscription(subscription)) return cb({ success: false, error: 'Invalid push subscription.' });
      const clean = {
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime ?? null,
        keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth }
      };
      let p = profileOf(me());
      if (!p) {
        // Kept in memory until the device needs it: turn alerts on, or a friends action.
        setMeta(me(), { sub: clean });
        if (meta.get(me())?.turnPush !== true) return cb({ success: true });
        p = myProfile(cb);
        if (!p) return;
      }
      // Sent after every hello: write only when something changed.
      if (p.subs.some(s => sameSubscription(s, clean))) return cb({ success: true });
      p.subs = [clean, ...p.subs.filter(s => s.endpoint !== clean.endpoint)].slice(0, MAX_SUBS);
      save();
      cb({ success: true });
    });

    on('push:deviceRemove', ({ endpoint }, cb) => {
      if (needMe(cb)) return;
      const p = profileOf(me());
      if (!p) {
        const m = meta.get(me());
        if (m && m.sub && m.sub.endpoint === endpoint) setMeta(me(), { sub: null });
        return cb({ success: true });
      }
      if (typeof endpoint === 'string' && p.subs.some(s => s.endpoint === endpoint)) {
        p.subs = p.subs.filter(s => s.endpoint !== endpoint);
        save();
      }
      cb({ success: true });
    });

    on('friends:list', (_, cb) => {
      if (needMe(cb)) return;
      if (!myProfile(cb)) return;
      cb(listFor(me()));
    });

    on('friends:requestByCode', ({ code }, cb) => {
      if (needMe(cb)) return;
      const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (clean.length !== CODE_LEN) return cb({ success: false, error: `Friend codes have ${CODE_LEN} letters and numbers.` });
      // Every lookup counts, found or not, per install and per address.
      if (limited('lookup', me(), LOOKUP_WINDOW_MS, LOOKUP_MAX_DEVICE) ||
          limited('lookup-ip', socketIp(socket), LOOKUP_WINDOW_MS, LOOKUP_MAX_IP)) {
        return cb({ success: false, error: 'Too many tries for now. Check the code and try again in a few minutes.' });
      }
      if (!myProfile(cb)) return;
      const target = byCode.get(clean);
      if (!target) return cb({ success: false, error: 'No player with that code.' });
      cb(createRequest(me(), target));
    });

    // Add someone you shared a multiplayer room with, by their seat id in that room. Both seats
    // must have been taken by connected devices in the same room.
    on('friends:requestFromRoom', ({ roomId, playerId }, cb) => {
      if (needMe(cb)) return;
      roomId = String(roomId || '').trim().toUpperCase();
      playerId = String(playerId || '');
      if (!ROOM_ID_RE.test(roomId) || !PLAYER_ID_RE.test(playerId) || playerId.startsWith('bot')) {
        return cb({ success: false, error: 'You can only add players from a room you played in.' });
      }
      const m = members.get(roomId);
      const target = m?.seats.get(playerId);
      const shared = m && [...m.seats.values()].includes(me());
      if (!target || !shared) return cb({ success: false, error: 'You can only add players from a room you played in. Ask for their friend code instead.' });
      if (target === me()) return cb({ success: false, error: 'That is you.' });
      if (!myProfile(cb)) return;
      // The other player may not have a stored profile yet; sharing a room is enough to make one.
      if (!profileOf(target)) ensureProfile(target, cleanName(getRoomRef(roomId)?.players?.[playerId]?.name));
      cb(createRequest(me(), target));
    });

    on('friends:respond', ({ id, accept }, cb) => {
      if (needMe(cb)) return;
      if (!FRIEND_ID_RE.test(String(id || ''))) return cb({ success: false, error: 'Request not found.' });
      const mine = myProfile(cb);
      if (!mine) return;
      const dev = deviceOfFid(id);
      const req = mine.incoming.find(r => r.fid === id);
      if (!req || !dev) {
        mine.incoming = mine.incoming.filter(r => r.fid !== id);
        save();
        return cb({ success: false, error: 'That request is no longer open.' });
      }
      const them = profileOf(dev);
      if (accept === true) {
        if (mine.friends.length >= MAX_FRIENDS || them.friends.length >= MAX_FRIENDS) {
          return cb({ success: false, error: `Friend lists hold up to ${MAX_FRIENDS} people.` });
        }
        makeFriends(me(), dev);
        emitToDevice(dev, 'friends:changed', { kind: 'accepted', name: mine.name });
        return cb({ success: true, accepted: true, name: them.name });
      }
      mine.incoming = mine.incoming.filter(r => r.fid !== id);
      them.outgoing = them.outgoing.filter(f => f !== mine.fid);
      save();
      emitToDevice(dev, 'friends:changed', { kind: 'list' });
      cb({ success: true, accepted: false });
    });

    // Remove a friend, or cancel a request you sent.
    on('friends:remove', ({ id }, cb) => {
      if (needMe(cb)) return;
      if (!FRIEND_ID_RE.test(String(id || ''))) return cb({ success: false, error: 'Not found.' });
      const mine = profileOf(me());
      if (!mine) return cb({ success: true });
      const dev = deviceOfFid(id);
      mine.friends = mine.friends.filter(f => f !== id);
      mine.outgoing = mine.outgoing.filter(f => f !== id);
      if (dev) {
        const them = profileOf(dev);
        them.friends = them.friends.filter(f => f !== mine.fid);
        them.incoming = them.incoming.filter(r => r.fid !== mine.fid);
        emitToDevice(dev, 'friends:changed', { kind: 'list' });
      }
      save();
      cb({ success: true });
    });

    // Invite a friend to the room you are in. The room must be in setup or between rounds and
    // have a free seat.
    on('friends:invite', ({ id }, cb) => {
      if (needMe(cb)) return;
      if (!FRIEND_ID_RE.test(String(id || ''))) return cb({ success: false, error: 'Friend not found.' });
      const mine = profileOf(me());
      if (!mine) return cb({ success: false, error: 'You can only invite friends.' });
      const dev = deviceOfFid(id);
      if (!dev || !mine.friends.includes(id)) return cb({ success: false, error: 'You can only invite friends.' });
      const room = socket.data.roomId ? getRoomRef(socket.data.roomId) : null;
      const seat = room?.players?.[socket.data.playerId];
      if (!room || !seat || seat.socketId !== socket.id) return cb({ success: false, error: 'Create or join a room first.' });
      if (room.status === 'playing') return cb({ success: false, error: 'Invite friends before the round starts or between rounds.' });
      if (Object.keys(room.players || {}).length >= MAX_PLAYERS) return cb({ success: false, error: 'The room is full.' });
      const pairKey = `${me()}>${dev}`;
      const last = lastInvite.get(pairKey);
      if (last && Date.now() - last < INVITE_SAME_FRIEND_MS) return cb({ success: true, throttled: true });
      if (limited('invite', me(), INVITE_WINDOW_MS, INVITE_MAX)) return cb({ success: false, error: 'Too many invites for now. Try again later.' });
      lastInvite.set(pairKey, Date.now());

      const fromName = seat.name || mine.name;
      const live = socketsOf(dev);
      for (const s of live) s.emit('friends:invite', { fromId: mine.fid, fromName, roomId: room.id, at: Date.now() });
      let pushed = false;
      if (deviceAway(dev)) {
        pushed = true;
        pushToDevice(dev, {
          kind: 'invite',
          title: 'Room invite',
          body: `${fromName} invited you to room ${room.id}.`,
          url: `/lobby?room=${encodeURIComponent(room.id)}`,
          roomId: room.id,
          tag: `bingo-invite-${room.id}`
        }).catch(() => {});
      }
      cb({ success: true, delivered: live.length > 0, pushed });
    });

    socket.on('disconnect', () => {
      const dev = socket.data.deviceId;
      if (!dev) return;
      const map = online.get(dev);
      map?.delete(socket.id);
      if (map && map.size === 0) {
        online.delete(dev);
        seen.set(dev, Date.now()); // written later by flushLastSeen, not on every disconnect
        announcePresence(dev);
      }
    });
  });
}
