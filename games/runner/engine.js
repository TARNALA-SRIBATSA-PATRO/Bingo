// Shared runner engine: a seeded track generator and a deterministic fixed-step simulation.
//
// Used by every runner game (galirunner, pahadidash), on the server (replay verification), in the
// browser (the run itself, bots offline) and in the tests. Everything is integer maths at a fixed
// 60 ticks per second: positions in millimetres, speed in millimetres per tick. The only floats are
// the generator's random numbers, which are exact IEEE values compared against constants, so the
// same seed gives the same track and the same inputs give the same run on every engine.
//
// A track is a list of rows. Each row sits at a distance z and has one cell per lane (3 lanes):
// 0 = clear, n = obstacle kind n (config.kinds[n - 1]). An obstacle is passed by changing lane
// ('block' / 'fall'), jumping ('jump', and a 'block' marked hop: true) or sliding ('slide').
// Side clips: running into an obstacle within SIDE_T ticks of moving into its lane is a stumble that
// bounces you back to the lane you came from and slows you for a moment (a second clip while still
// stumbling ends the run); only a head-on hit ends the run at once. Pahadi Dash also has turn rows: swipe
// the turn's way inside its zone or run off the trail. Pickups (coins, bonus, power-ups) lie between
// rows.

export const TICK_HZ = 60;
export const LANES = 3;
export const PD = 500;            // runner depth (mm): the runner covers [z - PD, z]
export const HIT_INSET = 150;     // mm trimmed off both ends of an obstacle's hit box
export const JUMP_T = 34;         // ticks in the air
export const JUMP_CLEAR = [4, 30]; // actT range high enough to clear a 'jump' obstacle
export const SLIDE_T = 36;        // ticks of a slide
export const SLIDE_CLEAR = 2;     // from this actT on, low enough to pass a 'slide' obstacle
export const BUFFER_T = 10;       // a jump pressed in the air is kept this long for the landing
export const MAGNET_T = 600;
export const DOUBLE_T = 600;
export const SHIELD_T = 900;
export const INVULN_T = 40;       // after a shield breaks or you are knocked off a ride
export const RIDE_T = 480;        // ticks of a ride (8 s)
export const RIDE_FULL = 40;      // coin points that fill the ride meter
export const KITE_T = 360;        // ticks of a kite glide (6 s)
export const CHAPPAL_T = 600;     // ticks of spring chappals (10 s)
export const SLIP_T = 36;         // a slip in a puddle: no control, a little slower
export const STUMBLE_T = 45;      // a side clip: bounced back to the old lane, a little slower
export const SIDE_T = 12;         // ticks after a lane change in which a hit counts as a side clip
export const SIDE_GRACE = 600;    // mm: a side clip on an obstacle's last stretch is a clean near miss
export const LAND_T = 40;         // last ticks of a glide: drifting down; safe for this long after
export const SKY_STEP = 1500;     // coins in the air during a glide, one every 1.5 m
const SKY_LANES = [1, 1, 0, 0, 1, 2, 2, 1];
export const skyLane = (k) => SKY_LANES[k % SKY_LANES.length];
export const skyZ = (s, k) => s.kz + 3000 + k * SKY_STEP;

// Power-up upgrades (levels 1..6, solo runs only): each level adds 20% of the base time.
export const UPGRADE_KINDS = ['magnet', 'double', 'ride', 'kite', 'chappal'];
export const MAX_LEVEL = 6;
const BASE_T = [600, 600, 480, 360, 600];
export function kitDurations(levels) {
  return BASE_T.map((b, i) => {
    const lv = Array.isArray(levels) && Number.isInteger(levels[i]) ? Math.min(MAX_LEVEL, Math.max(1, levels[i])) : 1;
    return Math.round((b * (4 + lv)) / 5);
  });
}
const KD = { M: 0, X: 1, R: 2, K: 3, C: 4 };
export const START_Z = 36000;     // first row (36 m), a calm start
const BRIDGE_T = 30;              // ticks per bridge row

// Actions in an input log.
export const ACT = { L: 0, R: 1, U: 2, D: 3, C: 4 }; // C = double tap: start a ride
const ACT_CH = 'LRUDC';
// Runner pose.
export const POSE = { RUN: 0, JUMP: 1, SLIDE: 2 };
// Pickup kinds.
export const ITEM = { COIN: 0, BONUS: 1, MAGNET: 2, DOUBLE: 3, SHIELD: 4, RIDE: 5, KITE: 6, CHAPPAL: 7, LETTER: 8, DIAMOND: 9 };
// Diamonds (games with cfg.diamonds): one on the track every DIAMOND_GAP + up to DIAMOND_SPREAD mm.
export const DIAMOND_GAP = 600000;
export const DIAMOND_SPREAD = 300000;
// Save me (solo): continues paid with diamonds, costs in order within one run.
export const DIAMOND_CONT = [1, 2, 4];
export const CONT_CLEAR_T = 100;  // a diamond continue clears the obstacles this many ticks ahead
export const CONT_IV = 45;        // and leaves you untouchable this long
// The chaser (games with cfg.chaser): after a stumble (side clip, puddle slip) he stays close this
// long; another stumble while he is close and he catches you (end 'caught').
export const CHASE_NEAR_T = 300;
export const BONUS_VALUE = 5;

// ---- random numbers ------------------------------------------------------------------------------
export function hash32(a, b = 0) {
  let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35)) | 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
export function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function mulberry(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Day number in India time (UTC+5:30) for the daily track.
export function dayIndex(now) { return Math.floor((Number(now) + 19800000) / 86400000); }
export function dailySeed(cfg, day) { return hash32(cfg.salt, day * 7919 + 17); }

// ---- speed -------------------------------------------------------------------------------------
export function speedAt(cfg, z) {
  const v = cfg.v0 + Math.floor(z / (cfg.rampM * 1000));
  return v < cfg.vmax ? v : cfg.vmax;
}
// Speed of a runner right now: a ride is 25% faster.
export function speedOf(cfg, s) {
  const v = speedAt(cfg, s.z);
  if (s.rd > 0) return v + (v >> 2);
  if (s.sl > 0) return v - (v >> 2);
  return s.su > 0 ? v - (v >> 3) : v;
}

// ---- track -------------------------------------------------------------------------------------
// Rows: { z, c: [k0, k1, k2], dd: [d0, d1, d2] (depth per cell, mm), md: max depth, p: safe lane,
//         turn: 0 | -1 | 1, zone: mm before z where the turn may be swiped }
// Items: { z, l: lane, k: ITEM }
// Turns: { z, zone, dir, row }
const TRACKS = new Map();
const TRACK_CACHE = 24;

export function getTrack(cfg, seed) {
  const key = cfg.id + ':' + (seed >>> 0);
  let tr = TRACKS.get(key);
  if (tr) { TRACKS.delete(key); TRACKS.set(key, tr); return tr; }
  tr = newTrack(cfg, seed >>> 0);
  TRACKS.set(key, tr);
  if (TRACKS.size > TRACK_CACHE) TRACKS.delete(TRACKS.keys().next().value);
  return tr;
}

export function newTrack(cfg, seed) {
  return {
    seed,
    rows: [],
    items: [],
    turns: [],
    g: { dz: cfg.diamonds ? 500000 + (hash32(seed, 0xd1a) % DIAMOND_SPREAD) : Infinity, rnd: mulberry(hash32(seed, cfg.salt)), z: START_Z, p: 1, k: 0, lastTurn: -99, lastBridge: -99, bridge: 0, bc: 0, prevEnd: 0, letter: 14 + (hash32(seed, 99) % 16) },
  };
}

function kindsOf(cfg, act) {
  const out = [];
  // A puddle ('slip') is passed like a low obstacle: jump it (or slip through it).
  cfg.kinds.forEach((k, i) => { if ((k.act === act || (act === 'jump' && k.act === 'slip')) && !k.special) out.push(i + 1); });
  return out;
}
function prepCfg(cfg) {
  if (cfg._k) return cfg._k;
  const k = {
    block: kindsOf(cfg, 'block'),
    jump: kindsOf(cfg, 'jump'),
    slide: kindsOf(cfg, 'slide'),
    drop: cfg.kinds.findIndex((x) => x.special === 'drop') + 1,
  };
  Object.defineProperty(cfg, '_k', { value: k, enumerable: false });
  return k;
}

// Generates rows until the last row is past `z`.
export function ensure(cfg, tr, z) {
  const g = tr.g;
  if (g.z > z) return;
  const K = prepCfg(cfg);
  const rnd = g.rnd;
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  while (g.z <= z) {
    const v = speedAt(cfg, g.z);
    const d = Math.min(1, g.z / 2500000);
    const row = { z: g.z, c: [0, 0, 0], dd: [0, 0, 0], md: 0, p: g.p, turn: 0, zone: 0 };
    let spacingT = 56 - Math.floor(10 * d) + Math.floor(rnd() * 12);
    let bridgeGap = 0; // inside a bridge the next row starts where this one's drop ends
    const kInRun = g.k - g.lastTurn;

    if (g.bridge > 0) {
      // Rope bridge: both sides drop away, the middle is the way across.
      g.bridge -= 1;
      const gap = v * BRIDGE_T;
      const r = rnd();
      // An obstacle on the planks at most every other row, so there is always time to land.
      const mid = g.bc ? 0 : r < 0.3 && K.jump.length ? pick(K.jump) : r < 0.5 && K.slide.length ? pick(K.slide) : 0;
      g.bc = mid ? 1 : 0;
      row.c = [K.drop, mid, K.drop];
      row.dd = [gap, 0, gap];
      row.p = 1;
      bridgeGap = g.bridge > 0 ? gap : 0;
    } else if (cfg.gen.turns && kInRun >= 5 && g.k >= 3 && rnd() < 0.2) {
      // A bend in the trail: no obstacles, and room before it for the whole swipe zone.
      row.turn = rnd() < 0.5 ? -1 : 1;
      row.zone = v * 44;
      row.z = Math.max(row.z, g.prevEnd + row.zone + v * 16);
      g.lastTurn = g.k;
      spacingT += 6;
    } else if (cfg.gen.bridges && K.drop && g.p === 1 && g.k - g.lastBridge > 12 && g.k > 6 && kInRun > 1 && rnd() < 0.12) {
      g.bridge = 3 + Math.floor(rnd() * 3);
      g.lastBridge = g.k;
      g.bc = 0;
      const gap = v * BRIDGE_T;
      row.c = [K.drop, 0, K.drop];
      row.dd = [gap, 0, gap];
      row.p = 1;
      bridgeGap = gap;
    } else {
      const r = rnd();
      const easy = g.k < 3;
      if (r < 0.1 - 0.04 * d || easy && r < 0.3) {
        // A calm row: nothing in the way (coins still come).
      } else if (r < 0.16 && K.jump.length) {
        const k = pick(K.jump);
        row.c = [k, k, k];
      } else if (r < 0.21 && K.slide.length) {
        const k = pick(K.slide);
        row.c = [k, k, k];
      } else {
        // The safe lane moves at most one lane; it is clear, a jump or a slide.
        const step = Math.floor(rnd() * 3) - 1;
        const p = Math.min(LANES - 1, Math.max(0, g.p + step));
        const blockP = 0.55 + 0.3 * d;
        for (let l = 0; l < LANES; l++) {
          if (l === p) {
            const q = rnd();
            row.c[l] = q < 0.5 ? 0 : q < 0.78 ? pick(K.jump) : pick(K.slide);
          } else {
            const q = rnd();
            row.c[l] = q < blockP ? pick(K.block) : q < blockP + 0.15 ? pick(K.jump) : q < blockP + 0.3 ? pick(K.slide) : 0;
          }
        }
        row.p = p;
      }
    }
    for (let l = 0; l < LANES; l++) {
      if (row.c[l] && !row.dd[l]) row.dd[l] = cfg.kinds[row.c[l] - 1].depth;
      if (row.dd[l] > row.md) row.md = row.dd[l];
    }
    // Pickups between the previous row and this one, in this row's safe lane.
    placeItems(cfg, tr, g, row, v, rnd);
    tr.rows.push(row);
    if (row.turn) tr.turns.push({ z: row.z, zone: row.zone, dir: row.turn, row: tr.rows.length - 1 });
    g.p = row.p;
    g.prevEnd = row.z + row.md;
    g.k += 1;
    g.z = bridgeGap ? row.z + bridgeGap : row.z + Math.max(row.md + v * 34, v * spacingT);
  }
}

function placeItems(cfg, tr, g, row, v, rnd) {
  if (g.k === 0) return;
  const from = g.prevEnd + PD + v * 10;
  const to = row.z - 1200;
  if (to - from < 3000) return;
  const r = rnd();
  if (r > 0.7) return;
  const step = 1500;
  const n = Math.min(10, Math.floor((to - from) / step) + 1);
  const special = rnd();
  const mid = Math.floor(n / 2);
  // One Akshar Hunt letter per stretch of the run.
  const letter = g.k >= g.letter;
  if (letter) g.letter = g.k + 45 + Math.floor(rnd() * 10);
  // A diamond takes the middle place when it is due (its spacing is hashed, not drawn from the
  // generator's random numbers, so tracks stay the same as before diamonds).
  const diamond = !letter && from >= g.dz;
  if (diamond) g.dz = from + DIAMOND_GAP + (hash32(tr.seed, g.k) % DIAMOND_SPREAD);
  for (let i = 0; i < n; i++) {
    let k = ITEM.COIN;
    if (i === mid) {
      if (letter) k = ITEM.LETTER;
      else if (diamond) k = ITEM.DIAMOND;
      else if (special < 0.025) k = ITEM.MAGNET;
      else if (special < 0.05) k = ITEM.DOUBLE;
      else if (special < 0.07) k = ITEM.SHIELD;
      else if (special < 0.085 && cfg.ride) k = ITEM.RIDE;
      else if (special < 0.1) k = ITEM.KITE;
      else if (special < 0.115) k = ITEM.CHAPPAL;
      else if (special < 0.19) k = ITEM.BONUS;
    }
    tr.items.push({ z: from + i * step, l: row.p, k });
  }
}

// ---- simulation ----------------------------------------------------------------------------------
// Sim state (plain JSON, short keys because it travels in every view):
// t tick, z distance (mm), l lane, a pose, at ticks in pose, bf buffered action (-1), bt buffer end,
// c coins, m magnet ticks, x double-coin ticks, s shield ticks, iv invulnerable ticks,
// ti next turn index, tk next turn already taken (0/1), ri first row not yet passed, pi next pickup,
// al alive (1/0), e end reason ('' | 'crash' | 'fell' | 'time'), hk kind that ended the run,
// rm ride meter (0..RIDE_FULL), rd ride ticks left, kt kite ticks left (kz where it started, ki next
// coin in the air), ch spring chappal ticks left, kd power-up durations [magnet, double, ride, kite,
// chappal], lt letters picked up, rv revives used; counters for daily tasks: nj jumps, ns slides,
// nl lane changes, nr rides, nk kites, nch chappals, nm magnets.
export function initSim(levels) {
  return {
    t: 0, z: 0, l: 1, a: 0, at: 0, bf: -1, bt: 0, c: 0, m: 0, x: 0, s: 0, iv: 0, ti: 0, tk: 0, ri: 0, pi: 0, al: 1, e: '', hk: 0,
    rm: 0, rd: 0, kt: 0, kz: 0, ki: 0, ch: 0, kd: kitDurations(levels), lt: 0, rv: 0,
    nj: 0, ns: 0, nl: 0, nr: 0, nk: 0, nch: 0, nm: 0, sl: 0, sr: 0, nsl: 0,
    su: 0, lc: 0, lf: 1, nsu: 0, // stumble ticks left, tick and lane of the last lane change, stumbles
    dm: 0, dc: 0, cz: 0, cn: 0,  // diamonds picked up, diamond continues used, cleared up to z, chaser close ticks
  };
}

export function canClear(kind, s) {
  if (!kind) return true;
  if (kind.act === 'jump' || kind.act === 'slip' || (kind.act === 'block' && (s.ch > 0 || kind.hop))) return s.a === POSE.JUMP && s.at >= JUMP_CLEAR[0] && s.at <= JUMP_CLEAR[1];
  if (kind.act === 'slide') return s.a === POSE.SLIDE && s.at >= SLIDE_CLEAR;
  return false;
}

function applyInput(s, tr, cfg, act) {
  if (s.sl > 0) return; // slipping: no control for a moment
  if (act === ACT.L || act === ACT.R) {
    const dir = act === ACT.L ? -1 : 1;
    if (cfg.gen.turns && !s.tk) {
      const T = tr.turns[s.ti];
      if (T && s.z < T.z && T.z - s.z <= T.zone && T.dir === dir) { s.tk = 1; return; }
    }
    const nl = s.l + dir;
    if (nl >= 0 && nl < LANES) { s.lf = s.l; s.lc = s.t; s.l = nl; s.nl += 1; }
  } else if (s.kt > 0) {
    // Gliding: only lane changes (and the bell) do anything up in the air.
  } else if (act === ACT.U) {
    if (s.a !== POSE.JUMP) { s.a = POSE.JUMP; s.at = 0; s.bf = -1; s.nj += 1; } else { s.bf = ACT.U; s.bt = s.t + BUFFER_T; }
  } else if (act === ACT.D) {
    s.a = POSE.SLIDE; s.at = 0; s.bf = -1; s.ns += 1;
  }
  if (act === ACT.C) {
    // A ride starts only with a full meter; a double tap during a ride only rings the bell.
    if (cfg.ride && !s.rd && s.rm >= RIDE_FULL) { s.rd = s.kd ? s.kd[KD.R] : RIDE_T; s.rm = 0; s.nr += 1; }
  }
}

// One tick. `act` is -1 (no input) or an ACT value. Mutates `s`.
export function step(s, tr, cfg, act) {
  if (!s.al) return;
  s.t += 1;
  if (act >= 0) applyInput(s, tr, cfg, act);
  // Pose timers.
  if (s.a === POSE.JUMP) {
    s.at += 1;
    if (s.at >= JUMP_T) {
      s.a = POSE.RUN; s.at = 0;
      if (s.bf === ACT.U && s.t <= s.bt) { s.a = POSE.JUMP; s.at = 0; }
      s.bf = -1;
    }
  } else if (s.a === POSE.SLIDE) {
    s.at += 1;
    if (s.at >= SLIDE_T) { s.a = POSE.RUN; s.at = 0; }
  }
  if (s.m > 0) s.m -= 1;
  if (s.x > 0) s.x -= 1;
  if (s.s > 0) s.s -= 1;
  if (s.iv > 0) s.iv -= 1;
  if (s.ch > 0) s.ch -= 1;
  if (s.sl > 0) s.sl -= 1;
  if (s.su > 0) s.su -= 1;
  if (s.cn > 0) s.cn -= 1;
  if (s.kt > 0) {
    s.kt -= 1;
    s.a = POSE.RUN; s.at = 0;
    if (s.kt === 0) s.iv = Math.max(s.iv, LAND_T);
  }
  // Move.
  const pz = s.z;
  s.z = pz + speedOf(cfg, s);
  if (s.rd > 0) s.rd -= 1;
  if (tr.g.z < s.z + 150000) ensure(cfg, tr, s.z + 300000);
  // Bends.
  if (cfg.gen.turns) {
    const T = tr.turns[s.ti];
    if (T && pz < T.z && s.z >= T.z) {
      // A glider follows the trail round the bend by itself.
      if (s.tk || s.kt > 0) { s.ti += 1; s.tk = 0; } else { s.al = 0; s.e = 'fell'; s.hk = 0; return; }
    }
  }
  // Obstacles.
  const rows = tr.rows;
  while (s.ri < rows.length && rows[s.ri].z + rows[s.ri].md <= s.z - PD) s.ri += 1;
  for (let j = s.ri; s.kt === 0 && j < rows.length && rows[j].z < s.z; j++) {
    const row = rows[j];
    const k = row.c[s.l];
    if (!k) continue;
    const kind = cfg.kinds[k - 1];
    // Cleared by a diamond continue (never a bridge side).
    if (s.cz && row.z < s.cz && kind.act !== 'fall') continue;
    // Forgiving edges: the hit box is a little shorter than the drawn obstacle.
    const inset = kind.act === 'fall' ? 0 : Math.min(HIT_INSET, row.dd[s.l] >> 2);
    if (s.z <= row.z + inset || s.z - PD >= row.z + row.dd[s.l] - inset) continue;
    if (canClear(kind, s) || s.iv > 0) continue;
    if (kind.act === 'slip') {
      // Riding or shielded: you splash through. Otherwise one slip per puddle.
      if (s.rd > 0 || s.s > 0 || s.sr === j + 1) continue;
      if (stumble(s, cfg, k)) return;
      s.sl = SLIP_T; s.sr = j + 1; s.a = POSE.RUN; s.at = 0; s.bf = -1; s.nsl += 1;
      continue;
    }
    // Side clip just after moving into this lane: a near miss on the obstacle's last stretch, else
    // a stumble back to the old lane (a second one while still stumbling ends the run).
    if (kind.act !== 'fall' && s.lc && s.t - s.lc <= SIDE_T && s.lf !== s.l) {
      if (s.z - PD >= row.z + row.dd[s.l] - SIDE_GRACE) continue;
      if (!(s.su > 0)) {
        if (stumble(s, cfg, k)) return;
        const back = s.l;
        s.l = s.lf; s.lf = back; s.lc = 0; s.su = STUMBLE_T; s.nsu = (s.nsu || 0) + 1;
        continue;
      }
    }
    // Riding: a knock throws you off the ride instead of ending the run (not a fall).
    if (s.rd > 0 && kind.act !== 'fall') { s.rd = 0; s.iv = INVULN_T; continue; }
    if (s.s > 0) { s.s = 0; s.iv = INVULN_T; continue; }
    s.al = 0; s.e = kind.act === 'fall' ? 'fell' : 'crash'; s.hk = k;
    return;
  }
  // Coins in the air during a glide (with the magnet on, from every lane).
  const dbl = s.x > 0 ? 2 : 1;
  if (s.kt > LAND_T) {
    while (skyZ(s, s.ki) <= s.z) {
      if (skyLane(s.ki) === s.l || s.m > 0) { s.c += dbl; if (cfg.ride && !s.rd && s.rm < RIDE_FULL) s.rm += 1; }
      s.ki += 1;
    }
  }
  // Pickups crossed this tick (a glider is above them).
  const items = tr.items;
  while (s.pi < items.length && items[s.pi].z <= s.z) {
    const it = items[s.pi];
    s.pi += 1;
    const coinLike = it.k === ITEM.COIN || it.k === ITEM.BONUS;
    // Gliding: the magnet still pulls up the coins on the ground below, in every lane.
    if (s.kt > 0 ? !(coinLike && s.m > 0) : (it.l !== s.l && !(coinLike && s.m > 0))) continue;
    if (it.k === ITEM.COIN || it.k === ITEM.BONUS) {
      const n = dbl * (it.k === ITEM.BONUS ? BONUS_VALUE : 1);
      s.c += n;
      if (cfg.ride && !s.rd && s.rm < RIDE_FULL) s.rm = Math.min(RIDE_FULL, s.rm + (it.k === ITEM.BONUS ? BONUS_VALUE : 1));
    }
    else if (it.k === ITEM.RIDE) { if (!s.rd) s.rm = RIDE_FULL; }
    else if (it.k === ITEM.MAGNET) { s.m = s.kd[KD.M]; s.nm += 1; }
    else if (it.k === ITEM.DOUBLE) s.x = s.kd[KD.X];
    else if (it.k === ITEM.SHIELD) s.s = SHIELD_T;
    else if (it.k === ITEM.KITE) { s.kt = s.kd[KD.K]; s.kz = s.z; s.ki = 0; s.a = POSE.RUN; s.at = 0; s.nk += 1; }
    else if (it.k === ITEM.CHAPPAL) { s.ch = s.kd[KD.C]; s.nch += 1; }
    else if (it.k === ITEM.LETTER) s.lt += 1;
    else if (it.k === ITEM.DIAMOND) s.dm = (s.dm | 0) + 1;
  }
}

// A stumble with the chaser close (another stumble a moment ago) is caught: ends the run.
// Otherwise he closes in for CHASE_NEAR_T ticks. Returns true when the run ended.
function stumble(s, cfg, k) {
  if (!cfg.chaser) return false;
  if (s.cn > 0) { s.al = 0; s.e = 'caught'; s.hk = k; return true; }
  s.cn = CHASE_NEAR_T;
  return false;
}

// Second chance after a crash (solo runs). pay 'token': the earned revive token, once per run;
// pay 'diamond': Save me, up to DIAMOND_CONT.length times (cost continueCost(s) diamonds), which also
// clears the obstacles just ahead. Returns false when it is not allowed.
export const MAX_REVIVES = 1;
export const ENDS_REVIVABLE = ['crash', 'fell', 'caught'];
export function continueCost(s) {
  const n = s && Number.isInteger(s.dc) ? s.dc : 0;
  return n < DIAMOND_CONT.length ? DIAMOND_CONT[n] : null;
}
export function revive(s, tr, cfg, pay = 'token') {
  if (s.al || !ENDS_REVIVABLE.includes(s.e)) return false;
  if (pay === 'diamond') {
    if (!cfg.diamonds || continueCost(s) === null) return false;
    s.dc = (s.dc | 0) + 1;
  } else {
    if (s.rv >= MAX_REVIVES) return false;
    s.rv += 1;
  }
  s.al = 1; s.e = ''; s.hk = 0;
  s.a = POSE.RUN; s.at = 0; s.rd = 0; s.kt = 0; s.bf = -1; s.su = 0; s.lc = 0; s.cn = 0; s.sl = 0;
  if (pay === 'diamond') { s.iv = CONT_IV; s.cz = s.z + speedAt(cfg, s.z) * CONT_CLEAR_T; } else s.iv = 150; // 2.5 s to get clear
  if (cfg.gen.turns) {
    const T = tr.turns[s.ti];
    if (T && s.z >= T.z) { s.ti += 1; s.tk = 0; }
  }
  // Off a rope bridge: back onto the planks.
  const row = tr.rows[s.ri];
  if (row && row.c[s.l] && cfg.kinds[row.c[s.l] - 1].act === 'fall') s.l = 1;
  return true;
}

// Runs a copy of `sim` up to tick `to` (or until the run ends) with sorted inputs [[tick, act], ...].
// Returns { sim, used } where used is how many inputs were consumed.
export function runTo(cfg, tr, sim, inputs, to, maxTicks) {
  const s = { ...sim };
  let k = 0;
  while (s.al && s.t < to) {
    let act = -1;
    if (k < inputs.length && inputs[k][0] === s.t + 1) { act = inputs[k][1]; k += 1; }
    step(s, tr, cfg, act);
    if (s.al && s.t >= maxTicks) { s.al = 0; s.e = 'time'; }
  }
  return { sim: s, used: k };
}

// ---- input log encoding --------------------------------------------------------------------------
// "<base36 ticks since previous input or `from`><L|R|U|D|C>" repeated, e.g. "1aL3U".
export const MAX_LOG_CHARS = 1600;
const LOG_RE = /^(?:[0-9a-z]{1,4}[LRUDC])*$/;

export function encodeInputs(from, inputs) {
  let prev = from;
  let out = '';
  for (const [t, a] of inputs) { out += (t - prev).toString(36) + ACT_CH[a]; prev = t; }
  return out;
}

// Strict decode: ticks strictly increase, all within (from, to]. Returns an array or null.
export function decodeInputs(str, from, to) {
  if (typeof str !== 'string' || str.length > MAX_LOG_CHARS || !LOG_RE.test(str)) return null;
  const out = [];
  let prev = from;
  const re = /([0-9a-z]{1,4})([LRUDC])/g;
  let m;
  while ((m = re.exec(str))) {
    const dt = parseInt(m[1], 36);
    if (!(dt >= 1)) return null;
    const t = prev + dt;
    if (t > to) return null;
    out.push([t, ACT_CH.indexOf(m[2])]);
    prev = t;
  }
  return out;
}

export const metres = (z) => Math.floor(z / 1000);
