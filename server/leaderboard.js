// Weekly friends leaderboard and the invite reward. Both are recorded on the server when a
// multiplayer round finishes (index.js finishRound calls recordRound), so nothing a client reports
// is trusted: a round counts only if the server played it.
//
// Hooks used by index.js (one line each):
//   registerLeaderboard(io, { ready })   socket handlers below
//   recordRound(room, winners, draw, reason)   a multiplayer round just finished
//
// Socket events (the device is the one presence:hello named, socket.data.deviceId):
//   leaderboard:week {} -> { success, week, rows: [{ rank, name, wins, played, me }] }
//       this ISO week (India time) for you and your accepted friends only.
//   progress:sync {} -> { success, inviteReward, friends }
//       whether this device has earned the invite theme, and how many friends it has.
//   reward:invite (server -> inviter) { theme: 'invite' }
//       someone who joined your room finished a round with you.
//
// Storage: analytics store key 'leaderboard_data' = { weeks: { 'YYYY-Www': { [deviceId]: { n, w, p } } },
// invite: { [deviceId]: at } }. Only the current and previous week are kept; the invite list is
// capped. Writes are batched: at most one saveStoreKey per WRITE_GAP_MS.
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';

const STORE_KEY = 'leaderboard_data';
const FRIENDS_KEY = 'friends_data'; // friends.js profiles, read only
const WRITE_GAP_MS = 60 * 1000;
const MAX_DEVICES_PER_WEEK = 50000;
const MAX_INVITE_REWARDS = 50000;
const QUERY_GAP_MS = 3000;
const NAME_MAX = 24;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

let ioRef = null;
let writeTimer = null;

// ---------------------------------------------------------------------------------------------
// Week keys: ISO 8601 week of the day in India (Asia/Kolkata, UTC+5:30, no daylight saving).
// ---------------------------------------------------------------------------------------------
export function weekKey(date = new Date()) {
  const ist = new Date(date.getTime() + 330 * 60000);
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const day = d.getUTCDay() || 7; // Monday 1 ... Sunday 7
  d.setUTCDate(d.getUTCDate() + 4 - day); // the Thursday of this week decides the year
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function previousWeekKey(date = new Date()) {
  return weekKey(new Date(date.getTime() - 7 * 86400000));
}

// ---------------------------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------------------------
function getData() {
  let data = loadStoreKey(STORE_KEY);
  if (!data || typeof data !== 'object' || !data.weeks || typeof data.weeks !== 'object') {
    data = { weeks: {}, invite: {} };
    saveStoreKey(STORE_KEY, data);
  }
  if (!data.invite || typeof data.invite !== 'object') data.invite = {};
  // Device ids are user supplied: keep them off Object.prototype.
  if (Object.getPrototypeOf(data.invite) !== null) data.invite = Object.assign(Object.create(null), data.invite);
  for (const k of Object.keys(data.weeks)) {
    const w = data.weeks[k];
    if (!w || typeof w !== 'object') { delete data.weeks[k]; continue; }
    if (Object.getPrototypeOf(w) !== null) data.weeks[k] = Object.assign(Object.create(null), w);
  }
  return data;
}

// Keep only this week and last week.
function prune(data, now = new Date()) {
  const keep = new Set([weekKey(now), previousWeekKey(now)]);
  for (const k of Object.keys(data.weeks)) if (!keep.has(k)) delete data.weeks[k];
}

// Batched write: the first change starts a timer, later changes ride along.
function scheduleSave() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    try { saveStoreKey(STORE_KEY, getData()); } catch (err) { console.warn('[Leaderboard] save failed:', err.message); }
  }, WRITE_GAP_MS);
  if (typeof writeTimer.unref === 'function') writeTimer.unref();
}

// Recovery (trust.js): this week's rows and the invite reward move to the new device id. Rows the
// new device already had are added to the moved ones.
export function moveLeaderboardDevice(fromDev, toDev) {
  if (!fromDev || !toDev || fromDev === toDev) return;
  const data = getData();
  for (const week of Object.values(data.weeks)) {
    const from = hasOwn(week, fromDev) ? week[fromDev] : null;
    if (!from) continue;
    const to = hasOwn(week, toDev) ? week[toDev] : null;
    week[toDev] = to ? { ...from, w: (from.w || 0) + (to.w || 0), p: (from.p || 0) + (to.p || 0), d: (from.d || 0) + (to.d || 0) } : from;
    delete week[fromDev];
  }
  if (hasOwn(data.invite, fromDev)) { data.invite[toDev] = data.invite[fromDev]; delete data.invite[fromDev]; }
  scheduleSave();
}

// Write now (tests, shutdown).
export function flushLeaderboard() {
  if (writeTimer) { clearTimeout(writeTimer); writeTimer = null; }
  saveStoreKey(STORE_KEY, getData());
}

// ---------------------------------------------------------------------------------------------
// Friends, read only from friends.js's stored profiles. fid -> deviceId index rebuilt when a
// lookup misses (friends.js mutates its data in place).
// ---------------------------------------------------------------------------------------------
let fidIndexFor = null;
let fidIndexSize = -1;
const fidIndex = new Map();

function friendProfiles() {
  const data = loadStoreKey(FRIENDS_KEY);
  return data && data.profiles && typeof data.profiles === 'object' ? data.profiles : null;
}

function rebuildFidIndex(profiles) {
  fidIndex.clear();
  for (const [dev, p] of Object.entries(profiles)) if (p && p.fid) fidIndex.set(p.fid, dev);
  fidIndexFor = profiles;
  fidIndexSize = fidIndex.size;
}

function deviceOfFid(profiles, fid) {
  if (fidIndexFor !== profiles || fidIndexSize < 0) rebuildFidIndex(profiles);
  let dev = fidIndex.get(fid);
  if (!dev) { rebuildFidIndex(profiles); dev = fidIndex.get(fid); }
  return dev || null;
}

// Accepted friends' device ids for a device (never the device itself).
export function getFriendDeviceIds(deviceId) {
  const profiles = friendProfiles();
  if (!profiles || !hasOwn(profiles, deviceId)) return [];
  const me = profiles[deviceId];
  const fids = Array.isArray(me?.friends) ? me.friends : [];
  const out = [];
  for (const fid of fids) {
    const dev = deviceOfFid(profiles, fid);
    if (dev && dev !== deviceId) out.push(dev);
  }
  return out;
}

function profileName(deviceId) {
  const profiles = friendProfiles();
  const p = profiles && hasOwn(profiles, deviceId) ? profiles[deviceId] : null;
  return p && typeof p.name === 'string' ? p.name : null;
}

// ---------------------------------------------------------------------------------------------
// Recording (index.js finishRound)
// ---------------------------------------------------------------------------------------------
function seatDevice(p) {
  if (!p || p.isBot || String(p.id || '').startsWith('bot')) return null;
  const dev = p.deviceId;
  return typeof dev === 'string' && DEVICE_ID_RE.test(dev) ? dev : null;
}

function emitToDevice(deviceId, event, payload) {
  if (!ioRef) return;
  for (const s of ioRef.sockets.sockets.values()) {
    if (s.data?.deviceId === deviceId) s.emit(event, payload);
  }
}

/**
 * A multiplayer round finished. Counts wins/draws/played for each device in the round, and gives
 * the host the invite reward the first time someone else finishes a round in their room. Rounds
 * that ended because others left, and rounds without two different devices, are not counted.
 * Never throws.
 */
export function recordRound(room, winners = [], draw = false, reason = 'bingo', now = new Date()) {
  try {
    if (!room || !room.players) return;
    if (reason !== 'bingo' && reason !== 'draw') return;
    const seats = (room.turnOrder || []).map(id => room.players[id]).filter(Boolean);
    const devices = new Map(); // deviceId -> seat (one seat per device counts)
    for (const p of seats) {
      const dev = seatDevice(p);
      if (dev && !devices.has(dev)) devices.set(dev, p);
    }
    if (devices.size < 2) return;
    const winnerIds = new Set((winners || []).map(w => w && w.id));
    const data = getData();
    prune(data, now);
    const wk = weekKey(now);
    if (!data.weeks[wk]) data.weeks[wk] = Object.create(null);
    const week = data.weeks[wk];
    for (const [dev, p] of devices) {
      let e = week[dev];
      if (!e) {
        if (Object.keys(week).length >= MAX_DEVICES_PER_WEEK) continue;
        e = { n: '', w: 0, p: 0, d: 0 };
        week[dev] = e;
      }
      e.n = String(p.name || e.n || 'Player').slice(0, NAME_MAX);
      e.p += 1;
      if (winnerIds.has(p.id)) {
        if (draw) e.d = (e.d || 0) + 1;
        else e.w += 1;
      }
    }

    // Invite reward: the host of a room people joined by code or link (not a quick match room).
    if (!room.quickMatch) {
      const host = room.players[room.creatorId];
      const hostDev = seatDevice(host);
      if (hostDev && devices.has(hostDev) && !hasOwn(data.invite, hostDev)) {
        const keys = Object.keys(data.invite);
        if (keys.length >= MAX_INVITE_REWARDS) delete data.invite[keys[0]];
        data.invite[hostDev] = now.getTime();
        emitToDevice(hostDev, 'reward:invite', { theme: 'invite' });
      }
    }
    scheduleSave();
  } catch (err) {
    console.warn('[Leaderboard] recordRound skipped:', err.message);
  }
}

// Rows for a device: itself plus accepted friends, most wins first.
export function weekRows(deviceId, now = new Date()) {
  const data = getData();
  const week = data.weeks[weekKey(now)] || Object.create(null);
  const ids = [deviceId, ...getFriendDeviceIds(deviceId)];
  const seen = new Set();
  const rows = [];
  for (const dev of ids) {
    if (seen.has(dev)) continue;
    seen.add(dev);
    const e = hasOwn(week, dev) ? week[dev] : null;
    const me = dev === deviceId;
    // Friends with no rounds this week are left out; you always see yourself.
    if (!e && !me) continue;
    rows.push({
      name: String(profileName(dev) || e?.n || (me ? 'You' : 'Player')).slice(0, NAME_MAX),
      wins: e ? e.w : 0,
      played: e ? e.p : 0,
      me
    });
  }
  rows.sort((a, b) => b.wins - a.wins || a.played - b.played || a.name.localeCompare(b.name));
  let rank = 0;
  let prev = null;
  rows.forEach((r, i) => {
    if (!prev || r.wins !== prev.wins || r.played !== prev.played) rank = i + 1;
    r.rank = rank;
    prev = r;
  });
  return rows;
}

export function hasInviteReward(deviceId) {
  return hasOwn(getData().invite, deviceId);
}

// ---------------------------------------------------------------------------------------------
// Socket handlers
// ---------------------------------------------------------------------------------------------
export function registerLeaderboard(io, { ready } = {}) {
  ioRef = io;
  const whenReady = ready && typeof ready.then === 'function' ? ready : Promise.resolve();
  io.on('connection', (socket) => {
    const last = { week: 0, sync: 0 };
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') cb = payload;
        const reply = typeof cb === 'function' ? cb : () => {};
        whenReady.then(() => handler(reply)).catch((err) => {
          console.error(`[Leaderboard] ${event} failed:`, err);
          reply({ success: false, error: 'Something went wrong on the server. Try again.' });
        });
      });
    };
    const device = (reply) => {
      const dev = socket.data?.deviceId;
      if (typeof dev !== 'string' || !DEVICE_ID_RE.test(dev)) {
        reply({ success: false, error: 'Not connected yet. Try again in a moment.' });
        return null;
      }
      return dev;
    };
    const throttled = (kind, reply) => {
      const now = Date.now();
      if (now - last[kind] < QUERY_GAP_MS) {
        reply({ success: false, error: 'Slow down a little.', throttled: true });
        return true;
      }
      last[kind] = now;
      return false;
    };

    on('leaderboard:week', (reply) => {
      const dev = device(reply);
      if (!dev || throttled('week', reply)) return;
      reply({ success: true, week: weekKey(), rows: weekRows(dev) });
    });

    on('progress:sync', (reply) => {
      const dev = device(reply);
      if (!dev || throttled('sync', reply)) return;
      reply({ success: true, inviteReward: hasInviteReward(dev), friends: getFriendDeviceIds(dev).length });
    });
  });
}
