// Ranked play: a per-game Glicko-2 rating for online quick matches between people, shown as tiers
// (Bronze to Diamond, three divisions each below Diamond), never as a number.
//
//   createRanked({ load, save, now, filterName, minGameMs }) -> ranked
//     load()/save(data)   the stored object (analyticsStore key 'ranked_data')
//     filterName(name)    the name filter (names.js + moderation.js)
//
// gameRooms.js uses it from quick match (g:quick { ranked: true }) and from finish():
//   ranked.rankable(gameId)              true for skill games with two or more seats
//   ranked.queueCheck(dev)               null, or { code, until } (leave cooldown, daily limit)
//   ranked.queueRating(dev, gameId)      { r, rd } used to pair by rating
//   pickRankedGroup(list, { min, max, now, canPair })  rating window that widens with the wait
//   ranked.canPair(a, b, gameId)         false for same device, same network, a pair at its daily cap
//   ranked.noteLeave(room, player, ms)   leaving a ranked game is a loss, at once
//   ranked.recordRoom(room, ms)          rates the finished game; { [playerId]: update }
//
// Socket events (register(io)):
//   rank:me    { deviceId, gameId? } -> { success, season, rankable, card, games, past }
//   rank:board { deviceId, gameId }  -> { success, season, rows: [{ rank, name, tier, div, me }], mine }
//
// Rules that keep the rating honest:
//   * Only quick-match rooms made from the ranked queue, only their first game, only people: a bot
//     never sits in a ranked room, and a room that would need one becomes a casual game.
//   * The result is the server's own (rules.result through gameRooms finish()).
//   * Same device or same network (IP) are never paired in the ranked queue.
//   * One pair counts at most PAIR_DAY_MAX times a day per game (no win trading).
//   * Leaving or going away mid-game is a loss straight away; repeated leaving adds a queue cooldown.
//   * Games shorter than minGameMs do not count, except the leaver's loss.
//   * New players play PLACEMENTS games with a wide rating deviation before a tier shows, so a
//     strong player on a new device climbs fast and does not sit among beginners for long.
//   * Seasons follow the calendar quarter in India: a new season pulls ratings halfway back to
//     the start and asks for SEASON_PLACEMENTS games again; the best tier of each season is kept.
//
// Stored: { v, players: { [deviceId]: { name, at, season, g: { [gameId]: rating }, hist, leaves } },
//           day, pairs: { [pairKey]: n }, daily: { [deviceId]: n } }
// Pair keys are hashes: device ids appear only as player keys.
import crypto from 'crypto';

export const RANKED_GAMES = new Set([
  'tictactoe', 'dots', 'connect4', 'chess', 'checkers', 'reversi', 'gomoku', 'mancala', 'morris', 'go',
  'starcheckers', 'seabattle', 'carrom', 'pool', 'airhockey', 'backgammon', 'chaupar', 'ludo', 'callbreak',
  'rummy', 'hearts', 'spades', 'twentynine', 'crazy8', 'gadha', 'bluff', 'hex', 'baghchal', 'senapati',
  'shogi', 'xiangqi', 'wordchain', 'quiz', 'race2048', 'sudoku', 'minesweeper', 'klondike', 'freecell',
  'spider', 'archery', 'darts', 'bowling', 'badminton', 'tabletennis', 'penalty', 'minigolf', 'cricket',
  'handcricket', 'anagram', 'shabd', 'crossword', 'wordsearch', 'memory', 'math', 'blockpuzzle',
  'galirunner', 'pahadidash', 'basketball'
]);

export const START_R = 1500;
export const START_RD = 350;
export const START_VOL = 0.06;
export const MIN_RD = 45;
export const TAU = 0.5;
export const PLACEMENTS = 5;
export const SEASON_PLACEMENTS = 3;
export const DIV_WIDTH = 50;
export const TIERS = [
  { id: 'bronze', min: -Infinity },
  { id: 'silver', min: 1400 },
  { id: 'gold', min: 1550 },
  { id: 'platinum', min: 1700 },
  { id: 'diamond', min: 1850 }
];
export const MIN_GAME_MS = 20 * 1000;
export const PAIR_DAY_MAX = 3;
export const DAILY_MAX = 60;
export const WINDOW_START = 100; // rating points either side when the wait starts
export const WINDOW_GROWTH = 12; // more per second waited
export const WINDOW_MAX = 700;
export const MAX_PLAYERS = 200000;
export const KEEP_DAYS = 400;
export const KEEP_SEASONS = 8;
export const BOARD_TOP = 50;
export const QUERY_WINDOW_MS = 10 * 1000;
export const QUERY_MAX = 12;

const SCALE = 173.7178;
const DAY_MS = 86400000;
const IST_MS = 330 * 60000;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const num = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const isDevice = (v) => typeof v === 'string' && DEVICE_ID_RE.test(v);

// ---- calendar (India) ---------------------------------------------------------------------------
export function istDay(now = Date.now()) {
  return new Date(Number(now) + IST_MS).toISOString().slice(0, 10);
}

// Calendar quarter in India: '2027-S1' is January to March 2027.
export function seasonOf(now = Date.now()) {
  const d = new Date(Number(now) + IST_MS);
  return `${d.getUTCFullYear()}-S${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

// When the current season ends (start of the next quarter, midnight in India), epoch ms.
export function seasonEndsAt(now = Date.now()) {
  const d = new Date(Number(now) + IST_MS);
  const q = Math.floor(d.getUTCMonth() / 3);
  return Date.UTC(d.getUTCFullYear(), q * 3 + 3, 1) - IST_MS;
}

// ---- Glicko-2 -----------------------------------------------------------------------------------
const gOf = (phi) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const expect = (mu, muJ, phiJ) => 1 / (1 + Math.exp(-gOf(phiJ) * (mu - muJ)));

// Time off widens the deviation: a player back after months moves quickly again.
export function inflateRd(rd, vol, days) {
  if (!(days > 0)) return rd;
  const phi = rd / SCALE;
  return clamp(Math.sqrt(phi * phi + vol * vol * days) * SCALE, MIN_RD, START_RD);
}

// One rating period. me { r, rd, vol }; opps [{ r, rd, s (1 win, 0.5 draw, 0 loss), w (weight) }].
export function glicko2(me, opps) {
  const r = num(me.r, START_R);
  const rd = num(me.rd, START_RD);
  const vol = num(me.vol, START_VOL);
  if (!Array.isArray(opps) || opps.length === 0) return { r, rd, vol };
  const mu = (r - 1500) / SCALE;
  const phi = rd / SCALE;
  let vInv = 0;
  let sum = 0;
  for (const o of opps) {
    const w = num(o.w, 1);
    const muJ = (num(o.r, START_R) - 1500) / SCALE;
    const phiJ = num(o.rd, START_RD) / SCALE;
    const g = gOf(phiJ);
    const e = expect(mu, muJ, phiJ);
    vInv += w * g * g * e * (1 - e);
    sum += w * g * (o.s - e);
  }
  if (!(vInv > 0)) return { r, rd, vol };
  const v = 1 / vInv;
  const delta = v * sum;
  // New volatility (Illinois algorithm, Glickman 2012, step 5).
  const a = Math.log(vol * vol);
  const f = (x) => {
    const ex = Math.exp(x);
    const d2 = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d2 * d2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0 && k < 50) k += 1;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C;
    fB = fC;
  }
  const vol2 = clamp(Math.exp(A / 2), 0.01, 0.2);
  const phiStar = Math.sqrt(phi * phi + vol2 * vol2);
  const phi2 = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const mu2 = mu + phi2 * phi2 * sum;
  return {
    r: clamp(mu2 * SCALE + 1500, 100, 3500),
    rd: clamp(phi2 * SCALE, MIN_RD, START_RD),
    vol: vol2
  };
}

// ---- tiers --------------------------------------------------------------------------------------
// { tier, div (3 lowest .. 1 highest, null for Diamond), pct (0-99 through the division), idx }
export function tierOf(r) {
  let idx = 0;
  for (let i = 0; i < TIERS.length; i++) if (r >= TIERS[i].min) idx = i;
  const tier = TIERS[idx].id;
  if (tier === 'diamond') return { tier, div: null, pct: clamp(Math.floor((r - TIERS[idx].min) / 3), 0, 99), idx: idx * 3 + 2 };
  const lo = idx === 0 ? TIERS[1].min - 3 * DIV_WIDTH : TIERS[idx].min;
  const step = clamp(Math.floor((r - lo) / DIV_WIDTH), 0, 2);
  const pct = clamp(Math.floor(((r - lo - step * DIV_WIDTH) / DIV_WIDTH) * 100), 0, 99);
  return { tier, div: 3 - step, pct, idx: idx * 3 + step };
}

const TIER_IDS = TIERS.map((t) => t.id);
export function tierFromIdx(idx) {
  const i = clamp(Math.floor(idx / 3), 0, TIERS.length - 1);
  return { tier: TIER_IDS[i], div: TIER_IDS[i] === 'diamond' ? null : 3 - (idx % 3) };
}

// What a player sees for one game: a tier, or placement progress. Never the rating itself.
export function cardOf(g) {
  if (!g) return { placed: false, played: 0, need: PLACEMENTS, w: 0, l: 0, d: 0 };
  const need = num(g.pl, PLACEMENTS);
  const base = { played: g.n || 0, need, w: g.w || 0, l: g.l || 0, d: g.d || 0 };
  if ((g.n || 0) < need) return { placed: false, ...base };
  const t = tierOf(g.r);
  const peak = Number.isFinite(g.peak) ? tierFromIdx(g.peak) : null;
  return { placed: true, tier: t.tier, div: t.div, pct: t.pct, peak, ...base };
}

// ---- outcomes -----------------------------------------------------------------------------------
// ranks: { id: rank } (1 is best). Every pair gives each side 1, 0.5 or 0.
export function pairwise(ranks) {
  const ids = Object.keys(ranks);
  const out = {};
  for (const a of ids) {
    out[a] = [];
    for (const b of ids) {
      if (a === b) continue;
      const s = ranks[a] < ranks[b] ? 1 : ranks[a] > ranks[b] ? 0 : 0.5;
      out[a].push({ id: b, s });
    }
  }
  return out;
}

// ---- matchmaking --------------------------------------------------------------------------------
export function windowFor(waitMs) {
  return Math.min(WINDOW_MAX, WINDOW_START + WINDOW_GROWTH * Math.max(0, waitMs) / 1000);
}

// list: queue entries oldest first, each { r, since, ... }. The first entry anchors the group;
// others join when the rating gap fits the wider of the two windows and canPair allows every pair.
// Returns the group (at least min) or null. Tries each anchor in turn.
export function pickRankedGroup(list, { min = 2, max = 2, now = Date.now(), canPair = () => true } = {}) {
  for (let i = 0; i < list.length; i++) {
    const anchor = list[i];
    const group = [anchor];
    const cands = list.filter((e) => e !== anchor)
      .map((e) => ({ e, gap: Math.abs(num(e.r, START_R) - num(anchor.r, START_R)) }))
      .filter(({ e, gap }) => gap <= Math.max(windowFor(now - anchor.since), windowFor(now - e.since)))
      .sort((x, y) => x.gap - y.gap);
    for (const { e } of cands) {
      if (group.length >= max) break;
      if (group.every((g) => canPair(g, e))) group.push(e);
    }
    if (group.length >= min) return group;
  }
  return null;
}

const pairKey = (a, b, gameId) => crypto.createHash('sha256').update([a, b].sort().join('|') + '|' + gameId).digest('hex').slice(0, 20);

// ---- the store ----------------------------------------------------------------------------------
export function createRanked({ load = () => undefined, save = () => {}, now = Date.now, filterName = (v) => v, minGameMs = MIN_GAME_MS, maxPlayers = MAX_PLAYERS, extraGames = [], allowSameIp = false } = {}) {
  // extraGames / allowSameIp: tests and a one-machine local check only (index.js reads them from env).
  const gameSet = new Set([...RANKED_GAMES, ...extraGames]);
  let data = null;
  let count = 0;
  const boards = new Map(); // gameId -> { season, rows } cache, dropped on any change to that game

  function bare(o) { return Object.getPrototypeOf(o) === null ? o : Object.assign(Object.create(null), o); }

  function ensure() {
    if (data) {
      const day = istDay(now());
      if (data.day !== day) { data.day = day; data.pairs = Object.create(null); data.daily = Object.create(null); }
      return data;
    }
    let stored;
    try { stored = load(); } catch { stored = undefined; }
    data = isObj(stored) && stored.v === 1 ? stored : { v: 1 };
    data.players = bare(isObj(data.players) ? data.players : {});
    for (const dev of Object.keys(data.players)) {
      if (!isDevice(dev) || !isObj(data.players[dev])) { delete data.players[dev]; continue; }
      const p = data.players[dev];
      p.g = bare(isObj(p.g) ? p.g : {});
      for (const id of Object.keys(p.g)) if (!gameSet.has(id) || !isObj(p.g[id])) delete p.g[id];
      p.hist = isObj(p.hist) ? p.hist : {};
      p.leaves = Array.isArray(p.leaves) ? p.leaves.filter(Number.isFinite).slice(-10) : [];
    }
    count = Object.keys(data.players).length;
    data.pairs = bare(isObj(data.pairs) ? data.pairs : {});
    data.daily = bare(isObj(data.daily) ? data.daily : {});
    const day = istDay(now());
    if (data.day !== day) { data.day = day; data.pairs = Object.create(null); data.daily = Object.create(null); }
    // Older saves move into this object so a later save writes the cleaned copy.
    save(data);
    return data;
  }

  function persist(gameIds = []) {
    for (const id of gameIds) boards.delete(id);
    try { save(data); } catch {}
  }

  // A new season: archive the best tier of each game, pull ratings halfway back, placements again.
  function roll(p) {
    const season = seasonOf(now());
    if (p.season === season) return p;
    if (p.season) {
      const best = {};
      for (const [id, g] of Object.entries(p.g)) if (Number.isFinite(g.peak)) best[id] = g.peak;
      if (Object.keys(best).length) p.hist[p.season] = best;
      const keep = Object.keys(p.hist).sort().slice(-KEEP_SEASONS);
      for (const k of Object.keys(p.hist)) if (!keep.includes(k)) delete p.hist[k];
      for (const g of Object.values(p.g)) {
        g.r = START_R + (num(g.r, START_R) - START_R) / 2;
        g.rd = clamp(Math.max(num(g.rd, START_RD), 200), MIN_RD, START_RD);
        g.n = 0; g.w = 0; g.l = 0; g.d = 0;
        g.pl = SEASON_PLACEMENTS;
        g.peak = null;
      }
    }
    p.season = season;
    return p;
  }

  function player(dev, create = false) {
    const d = ensure();
    if (!isDevice(dev)) return null;
    let p = d.players[dev];
    if (!p) {
      if (!create || count >= maxPlayers) return null;
      p = d.players[dev] = { name: '', at: now(), season: seasonOf(now()), g: Object.create(null), hist: {}, leaves: [] };
      count += 1;
    }
    return roll(p);
  }

  function rating(p, gameId, create = false) {
    if (!p) return null;
    let g = p.g[gameId];
    if (!g && create) g = p.g[gameId] = { r: START_R, rd: START_RD, vol: START_VOL, n: 0, w: 0, l: 0, d: 0, pl: PLACEMENTS, at: now(), peak: null };
    if (g && g.at) {
      // Deviation grows with time away (read-only here; stored on the next rated game).
      const days = (now() - g.at) / DAY_MS;
      return { ...g, rd: inflateRd(num(g.rd, START_RD), num(g.vol, START_VOL), days) };
    }
    return g || null;
  }

  function rankable(gameId) { return gameSet.has(gameId); }

  function queueCheck(dev) {
    if (!isDevice(dev)) return { code: 'ranked-device' };
    const d = ensure();
    const p = player(dev, true);
    if (!p) return { code: 'busy' };
    if ((d.daily[dev] || 0) >= DAILY_MAX) return { code: 'ranked-limit' };
    const t = now();
    const recent = p.leaves.filter((x) => t - x < DAY_MS);
    const last = recent.length ? Math.max(...recent) : 0;
    const wait = recent.length >= 5 ? 2 * 3600000 : recent.length >= 3 ? 30 * 60000 : recent.length >= 2 ? 5 * 60000 : 0;
    if (wait && t < last + wait) return { code: 'ranked-cooldown', until: last + wait };
    return null;
  }

  function queueRating(dev, gameId) {
    const g = rating(player(dev), gameId);
    return { r: g ? num(g.r, START_R) : START_R, rd: g ? num(g.rd, START_RD) : START_RD };
  }

  function canPair(a, b, gameId) {
    if (!a || !b) return false;
    if (!isDevice(a.deviceId) || !isDevice(b.deviceId) || a.deviceId === b.deviceId) return false;
    if (!allowSameIp && a.ip && b.ip && a.ip === b.ip) return false;
    const d = ensure();
    return (d.pairs[pairKey(a.deviceId, b.deviceId, gameId)] || 0) < PAIR_DAY_MAX;
  }

  // The state stored on a ranked room (plain JSON).
  function roomInfo(group) {
    const seats = {};
    for (const e of group) seats[e.playerId] = { dev: e.deviceId, ip: e.ip || null, name: e.name };
    return { seats, settled: [], pending: {} };
  }

  function apply(dev, gameId, opps, outcome, name) {
    const p = player(dev, true);
    if (!p) return null;
    const before = cardOf(rating(p, gameId));
    const g = rating(p, gameId, true);
    const next = glicko2(g, opps);
    const stored = p.g[gameId];
    Object.assign(stored, next, { at: now() });
    stored.n = (stored.n || 0) + 1;
    if (outcome === 'win') stored.w = (stored.w || 0) + 1;
    else if (outcome === 'loss') stored.l = (stored.l || 0) + 1;
    else stored.d = (stored.d || 0) + 1;
    if (stored.n >= num(stored.pl, PLACEMENTS)) {
      const idx = tierOf(stored.r).idx;
      if (!Number.isFinite(stored.peak) || idx > stored.peak) stored.peak = idx;
    }
    if (name) p.name = String(filterName(name) || '').slice(0, 20);
    p.at = now();
    return { gameId, rated: true, outcome, before, after: cardOf(stored) };
  }

  const outcomeOf = (list) => {
    const s = list.reduce((a, o) => a + o.s * num(o.w, 1), 0) / Math.max(1e-9, list.reduce((a, o) => a + num(o.w, 1), 0));
    return s > 0.5 ? 'win' : s < 0.5 ? 'loss' : 'draw';
  };

  // A player leaves (or is dropped as away) during a ranked game: a loss against everyone still
  // seated, at once. The others' win is kept for the end of the game (one rating period each).
  function noteLeave(room, seat, durMs = 0) {
    const info = room?.ranked;
    if (!info || room.round !== 1 || room.status !== 'playing' || !seat || !own(info.seats, seat.id)) return null;
    if (info.settled.includes(seat.id)) return null;
    const d = ensure();
    const me = info.seats[seat.id];
    const others = Object.keys(info.seats).filter((id) => id !== seat.id && !info.settled.includes(id));
    info.settled.push(seat.id);
    const rec = player(me.dev, true);
    if (rec) { rec.leaves.push(now()); rec.leaves = rec.leaves.slice(-10); }
    if (others.length === 0 || !rec) { persist([room.gameId]); return null; }
    const w = 1 / Math.sqrt(others.length);
    const myR = rating(rec, room.gameId, true);
    const opps = others.map((id) => {
      const g = rating(player(info.seats[id].dev, true), room.gameId, true);
      return { r: g.r, rd: g.rd, s: 0, w };
    });
    const res = apply(me.dev, room.gameId, opps, 'loss', me.name);
    d.daily[me.dev] = (d.daily[me.dev] || 0) + 1;
    if (durMs >= minGameMs) {
      for (const id of others) {
        (info.pending[id] = info.pending[id] || []).push({ r: myR.r, rd: myR.rd, s: 1, w, dev: me.dev });
      }
    }
    persist([room.gameId]);
    return res ? { ...res, reason: 'left' } : null;
  }

  // The finished first game of a ranked room. Returns { [playerId]: update } for everyone seated
  // and not settled already; update is { rated, reason?, before, after, outcome }.
  function recordRoom(room, durMs = 0) {
    const info = room?.ranked;
    const out = {};
    if (!info || room.round !== 1 || !room.result) return out;
    const d = ensure();
    const gameId = room.gameId;
    const ids = Object.keys(info.seats).filter((id) => !info.settled.includes(id));
    for (const id of ids) info.settled.push(id);
    if (ids.length === 0) return out;
    const unrated = (reason) => {
      for (const id of ids) out[id] = { gameId, rated: false, reason, before: cardOf(rating(player(info.seats[id].dev), gameId)), after: null };
      return out;
    };
    if (room.players.some((p) => p.isBot)) return unrated('bot');
    if (room.result.reason === 'error') return unrated('error');
    const winners = new Set(room.result.winners || []);
    const draw = Boolean(room.result.draw);
    const ranks = {};
    for (const id of ids) {
      const seat = room.players.find((p) => p.id === id);
      ranks[id] = seat?.left ? 3 : draw ? 2 : winners.has(id) ? 1 : 2;
    }
    const pairs = pairwise(ranks);
    const short = durMs < minGameMs;
    const pre = {};
    for (const id of ids) pre[id] = rating(player(info.seats[id].dev, true), gameId, true);
    const touched = [];
    for (const id of ids) {
      const dev = info.seats[id].dev;
      const pend = short ? [] : (info.pending[id] || []).filter((o) => (d.pairs[pairKey(dev, o.dev, gameId)] || 0) < PAIR_DAY_MAX);
      if ((d.daily[dev] || 0) >= DAILY_MAX) { out[id] = { gameId, rated: false, reason: 'limit', before: cardOf(pre[id]), after: null }; continue; }
      if (short && pend.length === 0) { out[id] = { gameId, rated: false, reason: 'short', before: cardOf(pre[id]), after: null }; continue; }
      const n = Math.max(1, ids.length - 1 + pend.length);
      const w = 1 / Math.sqrt(n);
      const opps = [];
      if (!short) {
        for (const o of pairs[id]) {
          const odev = info.seats[o.id].dev;
          if ((d.pairs[pairKey(dev, odev, gameId)] || 0) >= PAIR_DAY_MAX) continue;
          opps.push({ r: pre[o.id].r, rd: pre[o.id].rd, s: o.s, w });
        }
      }
      for (const o of pend) opps.push({ r: o.r, rd: o.rd, s: o.s, w });
      if (opps.length === 0) { out[id] = { gameId, rated: false, reason: 'pair', before: cardOf(pre[id]), after: null }; continue; }
      out[id] = apply(dev, gameId, opps, outcomeOf(opps), info.seats[id].name);
      d.daily[dev] = (d.daily[dev] || 0) + 1;
      touched.push(id);
    }
    // Count each pair once per game, after every rating used the same counts.
    if (!short) {
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const k = pairKey(info.seats[ids[i]].dev, info.seats[ids[j]].dev, gameId);
          d.pairs[k] = (d.pairs[k] || 0) + 1;
        }
      }
    }
    if (touched.length) persist([gameId]);
    return out;
  }

  // ---- reading ----
  function me(dev, gameId = null) {
    const season = { id: seasonOf(now()), endsAt: seasonEndsAt(now()) };
    const p = isDevice(dev) ? player(dev) : null;
    const games = {};
    if (p) for (const [id, g] of Object.entries(p.g)) if ((g.n || 0) > 0) games[id] = cardOf(g);
    const past = {};
    if (p) for (const [s, best] of Object.entries(p.hist)) {
      past[s] = Object.fromEntries(Object.entries(best).filter(([id]) => gameSet.has(id)).map(([id, idx]) => [id, tierFromIdx(idx)]));
    }
    const res = { season, games, past, rankedGames: [...gameSet].filter((id) => RANKED_GAMES.has(id)) };
    if (gameId) {
      res.rankable = rankable(gameId);
      res.card = cardOf(p ? p.g[gameId] : null);
      const c = queueCheck(dev);
      if (c && c.code !== 'busy') res.blocked = c;
    }
    return res;
  }

  function sortedBoard(gameId) {
    const season = seasonOf(now());
    const hit = boards.get(gameId);
    if (hit && hit.season === season) return hit.rows;
    const d = ensure();
    const rows = [];
    for (const [dev, p] of Object.entries(d.players)) {
      if (p.season !== season) continue;
      const g = p.g[gameId];
      if (!g || (g.n || 0) < num(g.pl, PLACEMENTS)) continue;
      rows.push({ dev, name: p.name || '', r: g.r });
    }
    rows.sort((a, b) => b.r - a.r);
    boards.set(gameId, { season, rows });
    return rows;
  }

  function board(gameId, dev) {
    if (!rankable(gameId)) return null;
    const rows = sortedBoard(gameId);
    const view = (row, i) => {
      const t = tierOf(row.r);
      return { rank: i + 1, name: row.name, tier: t.tier, div: t.div, me: row.dev === dev };
    };
    const i = isDevice(dev) ? rows.findIndex((r) => r.dev === dev) : -1;
    return { season: seasonOf(now()), rows: rows.slice(0, BOARD_TOP).map(view), mine: i >= 0 ? view(rows[i], i) : null, total: rows.length };
  }

  // Old records go: players not seen for KEEP_DAYS.
  function prune() {
    const d = ensure();
    const cut = now() - KEEP_DAYS * DAY_MS;
    let gone = 0;
    for (const [dev, p] of Object.entries(d.players)) if (!(p.at >= cut)) { delete d.players[dev]; gone += 1; }
    count -= gone;
    if (gone) { boards.clear(); persist(); }
    return gone;
  }

  function register(io, { ready } = {}) {
    const hits = new Map();
    const sweep = setInterval(() => { hits.clear(); }, QUERY_WINDOW_MS);
    sweep.unref?.();
    const daily = setInterval(() => { try { prune(); } catch {} }, DAY_MS);
    daily.unref?.();
    io.on('connection', (socket) => {
      const allowed = () => {
        const n = (hits.get(socket.id) || 0) + 1;
        hits.set(socket.id, n);
        return n <= QUERY_MAX;
      };
      const on = (event, fn) => socket.on(event, async (payload, cb) => {
        if (typeof cb !== 'function') return;
        if (!allowed()) return cb({ success: false, code: 'slow-down' });
        try {
          if (ready && typeof ready.then === 'function') await ready;
          cb(fn(isObj(payload) ? payload : {}));
        } catch (err) {
          console.warn(`[ranked] ${event} failed:`, err?.message);
          cb({ success: false, code: 'error' });
        }
      });
      on('rank:me', ({ deviceId, gameId }) => ({ success: true, ...me(deviceId, typeof gameId === 'string' && gameSet.has(gameId) ? gameId : null) }));
      on('rank:board', ({ deviceId, gameId }) => {
        const b = typeof gameId === 'string' ? board(gameId, deviceId) : null;
        return b ? { success: true, ...b } : { success: false, code: 'not-ranked' };
      });
    });
  }

  return { rankable, queueCheck, queueRating, canPair, roomInfo, noteLeave, recordRoom, me, board, prune, register, data: () => ensure() };
}

// Privacy (privacy.js): drop one device's ranked record.
export function eraseRankedDevice(stored, dev) {
  if (!isObj(stored) || !isObj(stored.players) || !own(stored.players, dev)) return 0;
  delete stored.players[dev];
  if (isObj(stored.daily) && own(stored.daily, dev)) delete stored.daily[dev];
  return 1;
}
