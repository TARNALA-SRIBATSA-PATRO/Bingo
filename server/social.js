// Social layer on top of friends.js and gameRooms.js: recent players, head-to-head records with
// friends, and watching a friend's game room (read only).
//
// Hooks (one line each):
//   index.js      registerSocial(io, { ready, khelo })        sockets below; khelo = registerGameRooms()
//   index.js      recordGameRoom(room)                         a Khel Mandi game finished (onFinished)
//   index.js      recordBingoRound(room, winners, draw, reason) a Bingo round finished (finishRound)
//   gameRooms.js  social: roomHooks (frame / closed / count)    spectator frames; khelo.peek/touch/maxOf back
//
// Socket events (client -> server, all answer through the ack):
//   social:recent  {}                 -> { success, recent: [{ id, name, gameId, at, friend }] }
//   social:addRecent { id }           -> friends.js request answer (id from social:recent)
//   social:h2h     { friendId }       -> { success, games: [{ gameId, wins, losses, draws, last }], total }
//   g:watch        { code }           -> { success, gameId } | { success:false, code }; frames follow
//   g:unwatch      {}                 -> { success }
// Server -> client:
//   g:watchFrame   frame   the room as a spectator sees it: view(state, null), never a seat's view
//   g:watchClosed  { code, reason }
//
// Privacy: a watcher must be a friend of someone seated (who is not appearing offline), and
// nobody seated may have blocked them, or be blocked by them. Recent players and records never
// show a blocked player. Device ids never leave the server: recent players get an opaque id that
// only works for the device it was given to. Chat is never sent to watchers and is not stored.
//
// Stored under 'social_data' (analyticsStore EXTRA_DB_KEYS, backupStore FIELD_TO_KEY):
//   { recent: { [dev]: [{ dev, name, gameId, at }] },              newest first, RECENT_MAX each
//     h2h: { ['devA|devB' sorted]: { at, g: { [gameId]: [aWins, bWins, draws, lastAt] } } } }
import crypto from 'crypto';
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';
import {
  setGameRoomResolver, deviceOfFriendId, areFriends, isInvisible, requestFriendByDevice
} from './friends.js';
import { eitherBlocked } from './trust.js';

const STORE_KEY = 'social_data';
const RECENT_MAX = 20;
const H2H_MAX_PAIRS = 50000;
const H2H_KEEP_MS = 365 * 24 * 60 * 60 * 1000;
const RECENT_KEEP_MS = 60 * 24 * 60 * 60 * 1000;
export const MAX_WATCHERS = 10;
const WATCH_WINDOW_MS = 10 * 1000;
const WATCH_BURST = 5;
const CALL_WINDOW_MS = 60 * 1000;
const CALL_MAX = 40;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const FRIEND_ID_RE = /^f_[A-Za-z0-9_-]{6,24}$/;
const CODE_RE = /^[A-Z0-9]{4,8}$/;
const RECENT_ID_RE = /^r_[A-Za-z0-9_-]{10,24}$/;
const SECRET = crypto.randomBytes(32);

const watchRoom = (code) => `gwatch:${code}`;
const okDev = (d) => typeof d === 'string' && DEVICE_ID_RE.test(d);

// ---- store ------------------------------------------------------------------------------------
function getData() {
  let d = loadStoreKey(STORE_KEY);
  if (!d || typeof d !== 'object') d = {};
  if (!d.recent || typeof d.recent !== 'object') d.recent = {};
  if (!d.h2h || typeof d.h2h !== 'object') d.h2h = {};
  return d;
}
let saveTimer = null;
let pending = null;
function save(data) {
  pending = data;
  if (saveTimer) return;
  // Results arrive in bursts (a room of four): one write for all of them.
  saveTimer = setTimeout(() => { saveTimer = null; const d = pending; pending = null; saveStoreKey(STORE_KEY, d); }, 500);
  saveTimer.unref?.();
}
export function flushSocial() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  if (pending) saveStoreKey(STORE_KEY, pending);
  pending = null;
}

function prune(data, now) {
  for (const [dev, list] of Object.entries(data.recent)) {
    const kept = Array.isArray(list) ? list.filter(e => e && now - (e.at || 0) < RECENT_KEEP_MS) : [];
    if (kept.length) data.recent[dev] = kept; else delete data.recent[dev];
  }
  const pairs = Object.entries(data.h2h);
  for (const [k, v] of pairs) if (!v || now - (v.at || 0) > H2H_KEEP_MS) delete data.h2h[k];
  const left = Object.entries(data.h2h);
  if (left.length > H2H_MAX_PAIRS) {
    left.sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
    for (const [k] of left.slice(0, left.length - H2H_MAX_PAIRS)) delete data.h2h[k];
  }
}

// ---- results ----------------------------------------------------------------------------------
// seats: [{ dev, name, won }] for the humans who finished the game together (bots never count).
export function recordResult(gameId, seats, draw, now = Date.now()) {
  try {
    const list = [];
    const seen = new Set();
    for (const s of seats || []) {
      if (!s || !okDev(s.dev) || seen.has(s.dev)) continue;
      seen.add(s.dev);
      list.push({ dev: s.dev, name: String(s.name || '').slice(0, 24), won: Boolean(s.won) });
    }
    if (list.length < 2 || typeof gameId !== 'string') return false;
    const data = getData();
    if (Math.random() < 0.02) prune(data, now);
    for (const me of list) {
      const prev = Array.isArray(data.recent[me.dev]) ? data.recent[me.dev] : [];
      const others = list.filter(o => o.dev !== me.dev);
      const fresh = others.map(o => ({ dev: o.dev, name: o.name, gameId, at: now }));
      const kept = prev.filter(e => e && !others.some(o => o.dev === e.dev));
      data.recent[me.dev] = [...fresh, ...kept].slice(0, RECENT_MAX);
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = list[i].dev < list[j].dev ? [list[i], list[j]] : [list[j], list[i]];
        const key = `${a.dev}|${b.dev}`;
        const rec = data.h2h[key] || (data.h2h[key] = { at: now, g: {} });
        rec.at = now;
        const row = Array.isArray(rec.g[gameId]) ? rec.g[gameId] : (rec.g[gameId] = [0, 0, 0, 0]);
        if (draw || a.won === b.won) row[2] += 1; // a draw, or both won / both lost (teams, free-for-all)
        else if (a.won) row[0] += 1;
        else row[1] += 1;
        row[3] = now;
      }
    }
    save(data);
    return true;
  } catch (err) {
    console.warn('[social] record failed:', err?.message || err);
    return false;
  }
}

// A Khel Mandi room just finished (gameRooms.js onFinished).
export function recordGameRoom(room) {
  const r = room?.result;
  if (!r || r.reason === 'error' || !Array.isArray(room.players)) return false;
  const winners = new Set(r.winners || []);
  const seats = room.players
    .filter(p => !p.isBot && !p.left)
    .map(p => ({ dev: p.deviceId || p.pushDev, name: p.name, won: winners.has(p.id) }));
  return recordResult(room.gameId, seats, Boolean(r.draw));
}

// A Bingo round just finished (index.js finishRound). Only played-out rounds count.
export function recordBingoRound(room, winners = [], draw = false, reason = 'bingo') {
  if (!room || !room.players || (reason !== 'bingo' && reason !== 'draw')) return false;
  const won = new Set((winners || []).map(w => w && w.id));
  const seats = (room.turnOrder || []).map(id => room.players[id]).filter(p => p && !p.isBot && !String(p.id).startsWith('bot'))
    .map(p => ({ dev: p.deviceId, name: p.name, won: won.has(p.id) }));
  return recordResult('bingo', seats, Boolean(draw));
}

function recentId(owner, other) {
  return 'r_' + crypto.createHmac('sha256', SECRET).update(`${owner}|${other}`).digest('base64url').slice(0, 16);
}

export function recentFor(dev) {
  const data = getData();
  const list = Array.isArray(data.recent[dev]) ? data.recent[dev] : [];
  const out = [];
  for (const e of list) {
    if (!e || !okDev(e.dev) || eitherBlocked(dev, e.dev)) continue;
    out.push({ id: recentId(dev, e.dev), name: e.name, gameId: e.gameId, at: e.at, friend: areFriends(dev, e.dev) });
  }
  return out;
}

export function h2hFor(dev, otherDev) {
  if (!okDev(dev) || !okDev(otherDev) || eitherBlocked(dev, otherDev)) return [];
  const data = getData();
  const flip = dev > otherDev;
  const rec = data.h2h[flip ? `${otherDev}|${dev}` : `${dev}|${otherDev}`];
  if (!rec) return [];
  return Object.entries(rec.g || {}).map(([gameId, row]) => ({
    gameId,
    wins: flip ? row[1] : row[0],
    losses: flip ? row[0] : row[1],
    draws: row[2],
    last: row[3] || rec.at
  })).sort((a, b) => b.last - a.last);
}

// ---- watching ---------------------------------------------------------------------------------
// gameRooms.js calls these through the `social` option.
let ioRef = null;
const watchersBy = new Map(); // code -> Set(socketId)

export const roomHooks = {
  count(code) { return watchersBy.get(code)?.size || 0; },
  // make(): the spectator frame, built only when someone is watching.
  frame(room, make) {
    const set = watchersBy.get(room.code);
    if (!ioRef || !set || set.size === 0) return;
    let f = null;
    try { f = make(); } catch (err) { console.warn('[social] spectator frame failed:', err?.message || err); }
    if (f) ioRef.to(watchRoom(room.code)).emit('g:watchFrame', f);
  },
  closed(code, reason) {
    const set = watchersBy.get(code);
    if (!ioRef || !set) return;
    ioRef.to(watchRoom(code)).emit('g:watchClosed', { code, reason });
    for (const sid of set) {
      const s = ioRef.sockets.sockets.get(sid);
      if (s) { s.leave(watchRoom(code)); if (s.data.watching === code) s.data.watching = null; }
    }
    watchersBy.delete(code);
  }
};

function seatDevice(p) {
  if (!p || p.isBot || p.left) return null;
  const d = p.deviceId || p.pushDev;
  return okDev(d) ? d : null;
}

// Why this device may not watch the room, or null.
export function watchRefusal(room, dev) {
  if (!room || room.status === 'closed') return 'no-room';
  if (!okDev(dev)) return 'not-friend';
  const devs = room.players.map(seatDevice).filter(Boolean);
  if (devs.includes(dev)) return 'seated';
  if (devs.some(d => eitherBlocked(dev, d))) return 'not-friend'; // same answer: a block is not given away
  if (!devs.some(d => areFriends(dev, d) && !isInvisible(d))) return 'not-friend';
  return null;
}

export function registerSocial(io, { ready, khelo } = {}) {
  ioRef = io;
  const whenReady = ready && typeof ready.then === 'function' ? ready : Promise.resolve();
  const peek = (code) => (khelo && typeof khelo.peek === 'function' ? khelo.peek(code) : null);
  // friends.js reads where a friend is (which game, which room, can you join or watch).
  setGameRoomResolver((code) => {
    const room = peek(code);
    if (!room || room.status === 'closed') return null;
    const seated = room.players.filter(p => !p.left).length;
    return { gameId: room.gameId, code: room.code, status: room.status, seated, max: khelo.maxOf ? khelo.maxOf(room) : null };
  });

  const stopWatching = (socket) => {
    const code = socket.data.watching;
    if (!code) return;
    socket.data.watching = null;
    socket.leave(watchRoom(code));
    const set = watchersBy.get(code);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) watchersBy.delete(code);
    }
    const room = peek(code);
    if (room && khelo.touch) khelo.touch(room); // players see the watcher count go down
  };

  io.on('connection', (socket) => {
    const hits = [];
    const calls = [];
    const limited = (list, windowMs, max) => {
      const now = Date.now();
      while (list.length && now - list[0] > windowMs) list.shift();
      if (list.length >= max) return true;
      list.push(now);
      return false;
    };
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') { cb = payload; payload = {}; }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = {};
        const reply = typeof cb === 'function' ? cb : () => {};
        if (limited(calls, CALL_WINDOW_MS, CALL_MAX)) return reply({ success: false, code: 'slow-down', error: 'Too many requests. Try again in a minute.' });
        whenReady.then(() => handler(payload, reply)).catch((err) => {
          console.error(`[social] ${event} failed:`, err);
          reply({ success: false, code: 'server', error: 'Something went wrong on the server. Try again.' });
        });
      });
    };
    const me = () => (okDev(socket.data.deviceId) ? socket.data.deviceId : null);

    on('social:recent', (_p, cb) => {
      if (!me()) return cb({ success: false, code: 'offline', error: 'Not connected yet. Try again in a moment.' });
      cb({ success: true, recent: recentFor(me()) });
    });

    on('social:addRecent', ({ id }, cb) => {
      if (!me()) return cb({ success: false, code: 'offline', error: 'Not connected yet. Try again in a moment.' });
      if (typeof id !== 'string' || !RECENT_ID_RE.test(id)) return cb({ success: false, error: 'Player not found.' });
      const list = getData().recent[me()] || [];
      const hit = list.find(e => e && okDev(e.dev) && recentId(me(), e.dev) === id);
      if (!hit) return cb({ success: false, error: 'Player not found.' });
      cb(requestFriendByDevice(me(), hit.dev, hit.name, socket));
    });

    on('social:h2h', ({ friendId }, cb) => {
      if (!me()) return cb({ success: false, code: 'offline', error: 'Not connected yet. Try again in a moment.' });
      if (typeof friendId !== 'string' || !FRIEND_ID_RE.test(friendId)) return cb({ success: false, error: 'Friend not found.' });
      const dev = deviceOfFriendId(friendId);
      if (!dev || !areFriends(me(), dev)) return cb({ success: false, error: 'Friend not found.' });
      const games = h2hFor(me(), dev);
      const total = games.reduce((s, g) => ({ wins: s.wins + g.wins, losses: s.losses + g.losses, draws: s.draws + g.draws }), { wins: 0, losses: 0, draws: 0 });
      cb({ success: true, games, total });
    });

    on('g:watch', ({ code }, cb) => {
      code = String(code || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) return cb({ success: false, code: 'bad-code', error: 'Room code must be 4-8 letters or digits.' });
      if (limited(hits, WATCH_WINDOW_MS, WATCH_BURST)) return cb({ success: false, code: 'slow-down', error: 'Wait a moment and try again.' });
      const room = peek(code);
      const why = watchRefusal(room, me());
      if (why === 'no-room') return cb({ success: false, code: 'no-room', error: 'Room not found.' });
      if (why === 'seated') return cb({ success: false, code: 'seated', error: 'You have a seat in this room.' });
      if (why) return cb({ success: false, code: 'not-friend', error: 'You can watch rooms your friends are playing in.' });
      if (socket.data.watching !== code) {
        const set = watchersBy.get(code) || new Set();
        if (set.size >= MAX_WATCHERS) return cb({ success: false, code: 'watch-full', error: 'Too many people are watching this room.' });
        stopWatching(socket);
        set.add(socket.id);
        watchersBy.set(code, set);
        socket.data.watching = code;
        socket.join(watchRoom(code));
      }
      // The first frame (and the new watcher count for the players) comes with the next broadcast.
      cb({ success: true, gameId: room.gameId });
      khelo.touch(room);
    });

    on('g:unwatch', (_p, cb) => {
      stopWatching(socket);
      cb({ success: true });
    });

    socket.on('disconnect', () => stopWatching(socket));
  });

  // A watcher whose friend left, or who was blocked meanwhile, stops getting frames.
  const recheck = setInterval(() => {
    for (const [code, set] of watchersBy) {
      const room = peek(code);
      for (const sid of [...set]) {
        const s = io.sockets.sockets.get(sid);
        if (!s) { set.delete(sid); continue; }
        if (watchRefusal(room, s.data.deviceId)) {
          s.emit('g:watchClosed', { code, reason: room ? 'not-allowed' : 'closed' });
          stopWatching(s);
        }
      }
      if (set.size === 0) watchersBy.delete(code);
    }
  }, 15 * 1000);
  recheck.unref?.();
}
