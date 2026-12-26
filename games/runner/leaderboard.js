// Weekly distance leaderboard for the runner games. Only multiplayer/server rooms feed it: the
// distance is the server's own replayed state (rules.js, runs[id].sim.z), never a client number.
//
//   createRunnerLeaderboard({ load, save, filterName, friendsOf?, now? })
//     load()      the stored object (or undefined)       save(data)   persist it
//     filterName  name filter (server/names.js)          friendsOf    deviceId -> [deviceId]
//
// Socket event: runner:board { game, scope: 'all'|'friends' }
//   -> { success, week, rows: [{ rank, name, m, me }], mine: { rank, m } | null }
//
// Stored: { weeks: { 'YYYY-Www': { [gameId]: { [deviceId]: { m, n, at } } } } }, current and previous
// week only. Device ids never leave the server.
import { metres } from './engine.js';

export const RUNNER_GAMES = ['galirunner', 'pahadidash'];
export const TOP_N = 50;
export const MAX_ENTRIES_PER_WEEK = 50000; // device + game pairs
export const SAVE_GAP_MS = 60 * 1000;
export const NAME_MAX = 20;
export const QUERY_WINDOW_MS = 10 * 1000;
export const QUERY_MAX_PER_WINDOW = 6;
const MAX_Z = 1e9; // mm (1000 km): anything beyond is a corrupt state
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const DAY_MS = 86400000;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isDevice = (v) => typeof v === 'string' && DEVICE_ID_RE.test(v);

// ISO 8601 week (Monday start) of the day in India (UTC+5:30, no daylight saving).
export function weekKey(now = Date.now()) {
  const d = new Date(Number(now) + 330 * 60000);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // Thursday decides the year
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function createRunnerLeaderboard({
  load, save, now = Date.now, filterName, friendsOf = () => [],
  maxEntries = MAX_ENTRIES_PER_WEEK,
} = {}) {
  let data = null;
  let timer = null;
  const counts = new WeakMap(); // week object -> number of entries
  const sorted = new WeakMap(); // game table -> [[deviceId, entry]] best first

  // Device ids are user supplied: every table has no prototype.
  const bare = (o) => (Object.getPrototypeOf(o) === null ? o : Object.assign(Object.create(null), o));

  function clean(stored) {
    stored.weeks = bare(isObj(stored.weeks) ? stored.weeks : {});
    for (const wk of Object.keys(stored.weeks)) {
      if (!isObj(stored.weeks[wk])) { delete stored.weeks[wk]; continue; }
      const week = (stored.weeks[wk] = bare(stored.weeks[wk]));
      for (const game of Object.keys(week)) {
        if (!RUNNER_GAMES.includes(game) || !isObj(week[game])) { delete week[game]; continue; }
        const table = (week[game] = bare(week[game]));
        for (const dev of Object.keys(table)) {
          const e = table[dev];
          if (!isObj(e) || !Number.isFinite(e.m)) delete table[dev];
        }
      }
    }
    return stored;
  }

  function getData() {
    const stored = load();
    if (isObj(stored) && stored !== data) data = clean(stored);
    if (!data) data = clean({});
    return data;
  }

  function prune(d, t) {
    const keep = [weekKey(t), weekKey(t - 7 * DAY_MS)];
    for (const k of Object.keys(d.weeks)) if (!keep.includes(k)) delete d.weeks[k];
  }

  function entryCount(week) {
    let n = counts.get(week);
    if (n === undefined) {
      n = Object.values(week).reduce((a, table) => a + Object.keys(table).length, 0);
      counts.set(week, n);
    }
    return n;
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    try { save(getData()); } catch (err) { console.warn('[RunnerBoard] save failed:', err?.message); }
  }

  function scheduleSave() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; flush(); }, SAVE_GAP_MS);
    timer.unref?.();
  }

  function cleanName(value) {
    let name = '';
    try { name = filterName ? filterName(value) : value; } catch { name = ''; }
    name = typeof name === 'string' ? Array.from(name).slice(0, NAME_MAX).join('').trim() : '';
    return name || 'Player';
  }

  // A finished room. Never throws. Returns how many bests were written.
  function recordRoom(room) {
    try {
      if (!room || !RUNNER_GAMES.includes(room.gameId) || !Array.isArray(room.players)) return 0;
      const state = room.state;
      if (!state || state.over !== true || !isObj(state.runs) || !Array.isArray(state.players)) return 0;
      const t = now();
      const d = getData();
      prune(d, t);
      const wk = weekKey(t);
      let changed = 0;
      for (const p of room.players) {
        if (!p || p.isBot) continue;
        const dev = p.pushDev || p.deviceId;
        if (!isDevice(dev) || !state.players.includes(p.id) || !own(state.runs, p.id)) continue;
        const z = state.runs[p.id]?.sim?.z;
        if (!Number.isFinite(z) || z < 0 || z > MAX_Z) continue;
        const m = metres(z);
        if (!(m > 0)) continue;
        const week = d.weeks[wk] || (d.weeks[wk] = Object.create(null));
        const table = week[room.gameId] || (week[room.gameId] = Object.create(null));
        const e = table[dev];
        if (e && e.m >= m) continue;
        if (!e) {
          const n = entryCount(week);
          if (n >= maxEntries) continue;
          counts.set(week, n + 1);
        }
        table[dev] = { m, n: cleanName(p.name), at: t };
        sorted.delete(table);
        changed += 1;
      }
      if (changed) scheduleSave();
      return changed;
    } catch (err) {
      console.warn('[RunnerBoard] record skipped:', err?.message);
      return 0;
    }
  }

  const order = (a, b) => b[1].m - a[1].m || a[1].at - b[1].at;

  function top({ game, week, scope = 'all', deviceId, friendIds } = {}) {
    const wk = typeof week === 'string' ? week : weekKey(now());
    const out = { week: wk, rows: [], mine: null };
    if (!RUNNER_GAMES.includes(game)) return out;
    const d = getData();
    const table = own(d.weeks, wk) ? d.weeks[wk][game] : null;
    if (!table) return out;
    let list;
    if (scope === 'friends') {
      const ids = new Set([deviceId, ...(Array.isArray(friendIds) ? friendIds : [])].filter(isDevice));
      list = [...ids].filter((id) => table[id]).map((id) => [id, table[id]]).sort(order);
    } else {
      list = sorted.get(table);
      if (!list) { list = Object.entries(table).sort(order); sorted.set(table, list); }
    }
    let rank = 0;
    let prev = null;
    for (let i = 0; i < list.length; i++) {
      const [dev, e] = list[i];
      if (e.m !== prev) { rank = i + 1; prev = e.m; } // equal distance, equal rank
      const me = dev === deviceId;
      if (i < TOP_N) out.rows.push({ rank, name: e.n, m: e.m, me });
      if (me) out.mine = { rank, m: e.m };
      if (i >= TOP_N - 1 && (out.mine || !isDevice(deviceId) || !table[deviceId])) break;
    }
    return out;
  }

  function register(io, { ready } = {}) {
    const whenReady = ready && typeof ready.then === 'function' ? ready : Promise.resolve();
    io.on('connection', (socket) => {
      let hits = [];
      socket.on('runner:board', (payload, cb) => {
        if (typeof cb !== 'function') return;
        const t = now();
        hits = hits.filter((at) => t - at < QUERY_WINDOW_MS);
        if (hits.length >= QUERY_MAX_PER_WINDOW) return cb({ success: false, code: 'slow-down', error: 'Slow down a little.' });
        hits.push(t);
        const game = payload?.game;
        const scope = payload?.scope ?? 'all';
        if (!RUNNER_GAMES.includes(game) || (scope !== 'all' && scope !== 'friends')) {
          return cb({ success: false, code: 'bad-request', error: 'Unknown leaderboard.' });
        }
        whenReady.then(() => {
          const dev = isDevice(socket.data?.deviceId) ? socket.data.deviceId : null;
          if (scope === 'friends' && !dev) return cb({ success: false, code: 'no-device', error: 'Not connected yet. Try again in a moment.' });
          const friendIds = scope === 'friends' ? friendsOf(dev) : undefined;
          cb({ success: true, ...top({ game, scope, deviceId: dev, friendIds }) });
        }).catch((err) => {
          console.error('[RunnerBoard] query failed:', err);
          cb({ success: false, code: 'server', error: 'Something went wrong on the server. Try again.' });
        });
      });
    });
  }

  return { recordRoom, top, weekKey: (t = now()) => weekKey(t), register, flush };
}
