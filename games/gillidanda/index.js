// Gilli Danda: 1 to 4 players take turns to bat an innings of 3 strikes. A strike is one move that
// carries what the striker did on their own screen: where the pop meter stood when they tapped
// (pop), how early or late the swing met the gilli (timing), the swing direction (angle) and
// power. The engine adds a small hand shake from rng and flies the gilli in a fixed-step 3D
// simulation (gravity, linear drag), then a short roll. Distance from the pit, in danda lengths,
// is the score. Before every strike the fielding captain (the next player) secretly sets three
// fielders on nine marked spots; the placement is revealed only after the strike. A fielder
// catches the gilli if it passes within reach (a swept segment test, so a fast gilli never slips
// between two steps); a catch scores 0 and ends the innings.
// Pure rules module (see games/README.md): no Math.random, no Date.now.

export const DANDA_M = 0.75;          // one danda length (m)
export const FIELD_M = 55;            // boundary (m) along the ground
export const FAN = 42;                // field half-angle (degrees); wider lands wide (0 points)
export const ANGLE_MAX = 36;          // the swing direction a player may choose
export const POWER_MIN = 0.1;
export const POWER_MAX = 1;
export const TIMING_MAX = 2;          // |timing| > 1 is a whiff
export const GRAVITY = 9.81;
export const DRAG = 0.1;
export const DT = 1 / 100;
export const Z0 = 0.6;                // the gilli is struck at about knee height
export const REACH_R = 3.2;           // a fielder's reach on the ground (m)
export const REACH_H = 2.4;           // and in the air
export const ROLL_K = 0.16;           // roll distance per m/s of ground speed at landing
export const ROLL_MAX = 4;
export const FIELDERS = 3;
export const SPOT_DIRS = [-24, 0, 24];
export const SPOT_DEPTHS = [12, 26, 42];
export const SPOTS = SPOT_DEPTHS.flatMap(d => SPOT_DIRS.map(a => ({ a, d })));
export const STRIKES = 3;
export const PATH_POINTS = 28;
export const FLIGHT_MIN_MS = 2200;
export const FLIGHT_MAX_MS = 3800;
export const PAR_PER_ROUND = 100;     // solo: reach this many dandas per round to win

const OPTIONS = {
  rounds: { values: [1, 2, 3], default: 2 },
  strikeSeconds: { values: [10, 15, 20], default: 15 },
};

const PI = Math.PI;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const fix = (v, d) => Number(v.toFixed(d)) + 0;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const q2 = v => fix(Math.round(v * 100) / 100, 2);
export const q1 = v => fix(Math.round(v * 10) / 10, 1);

export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * v);
}

// Spot i on the ground: x across (right positive), y down the field (m).
export function spotXY(i) {
  const s = SPOTS[i];
  const r = (s.a * PI) / 180;
  return { x: fix(Math.sin(r) * s.d, 3), y: fix(Math.cos(r) * s.d, 3) };
}

// Pop meter: how clean the tap was (needle at 0.5 is perfect).
export const popQuality = pop => clamp(1 - Math.abs(pop - 0.5) * 2, 0, 1);
// The gilli's hang after the pop, when to swing, and how wide the swing window is (ms). Shared
// with the board, which turns the moment of the swipe into `timing`.
export function popTiming(pop) {
  const pq = popQuality(pop);
  const air = 620 + 480 * pq;
  return { air, ideal: air * 0.68, half: 150 + 90 * pq, height: 0.25 + 0.75 * pq };
}

// Strike -> launch, before the hand shake. quality 0..1.
export function launchOf(pop, timing, angle, power) {
  const pq = popQuality(pop);
  const whiff = Math.abs(timing) > 1 || pq <= 0.02;
  const tq = 1 - timing * timing;
  const quality = whiff ? 0 : tq * (0.5 + 0.5 * pq);
  return {
    whiff,
    quality,
    speed: (9 + 21 * power) * (0.3 + 0.7 * quality),
    loft: 24 + 16 * timing,
    dir: angle + timing * 9,
    dirSd: (1.2 + 6 * power * power) * (1 + 1.5 * Math.abs(timing)),
  };
}

// Deterministic flight. fielders: [{ i, x, y }] (null = no catch test). Returns landing, roll,
// catch and a short path of [x, y, z] (m).
export function fly(dirDeg, loftDeg, speed, fielders = null, withPath = true) {
  const d = (dirDeg * PI) / 180, l = (loftDeg * PI) / 180;
  const ux = Math.sin(d), uy = Math.cos(d);
  let h = 0, z = Z0;
  let vh = speed * Math.cos(l), vz = speed * Math.sin(l);
  const raw = withPath ? [[0, 0, Z0]] : null;
  let t = 0;
  let caught = null;
  let up = null, down = 0; // where the gilli rises above, and drops back below, reach height
  for (let step = 0; step < 2000; step++) {
    const nvh = vh - DRAG * vh * DT;
    const nvz = vz + (-GRAVITY - DRAG * vz) * DT;
    let nh = h + nvh * DT, nz = z + nvz * DT;
    let land = false;
    if (nz <= 0) { // land inside this step
      const f = z / (z - nz);
      nh = h + (nh - h) * f; nz = 0; land = true;
    }
    if (fielders && fielders.length && (z <= REACH_H || nz <= REACH_H)) {
      // the part of this step within reach height, then the closest approach to each fielder
      let a = 0, b = 1;
      if (z > REACH_H) a = (z - REACH_H) / (z - nz);
      if (nz > REACH_H) b = (REACH_H - z) / (nz - z);
      const h0 = h + (nh - h) * a, h1 = h + (nh - h) * b;
      let best = null;
      for (const f of fielders) {
        const fh = f.x * ux + f.y * uy;            // along the line of flight
        const fs = Math.abs(f.x * uy - f.y * ux);  // to the side of it
        if (fs > REACH_R) continue;
        const along = Math.sqrt(REACH_R * REACH_R - fs * fs);
        const enter = Math.max(h0, fh - along);
        if (enter <= Math.min(h1, fh + along) && (!best || enter < best.at)) best = { i: f.i, at: enter };
      }
      if (best) {
        const frac = nh > h ? (best.at - h) / (nh - h) : 0;
        const cz = z + (nz - z) * clamp(frac, 0, 1);
        caught = { i: best.i, x: fix(ux * best.at, 2), y: fix(uy * best.at, 2), z: fix(Math.max(0, cz), 2) };
        if (raw) raw.push([ux * best.at, uy * best.at, Math.max(0, cz)]);
        t += DT * clamp(frac, 0, 1);
        return { caught, landed: { x: caught.x, y: caught.y }, dist: fix(best.at, 2), carry: fix(best.at, 2), t: fix(t, 3), path: raw && downsample(raw) };
      }
    }
    if (up === null && nz > REACH_H) up = h + (nh - h) * ((REACH_H - z) / (nz - z));
    if (up !== null && z > REACH_H && nz <= REACH_H) down = h + (nh - h) * ((z - REACH_H) / (z - nz));
    h = nh; z = nz; vh = nvh; vz = nvz; t += DT;
    if (raw) raw.push([ux * h, uy * h, z]);
    if (land || h >= FIELD_M) break;
  }
  const carry = Math.min(h, FIELD_M);
  const roll = h >= FIELD_M ? 0 : Math.min(ROLL_MAX, Math.max(0, vh) * ROLL_K, FIELD_M - carry);
  let dist = carry + roll;
  // a rolling gilli can still be stopped by a fielder on the ground line
  if (fielders && roll > 0) {
    for (const f of fielders) {
      const fh = f.x * ux + f.y * uy, fs = Math.abs(f.x * uy - f.y * ux);
      if (fs <= REACH_R * 0.5 && fh > carry && fh - Math.sqrt(REACH_R * REACH_R * 0.25 - fs * fs) < dist) {
        dist = Math.max(carry, fh - Math.sqrt(REACH_R * REACH_R * 0.25 - fs * fs));
      }
    }
  }
  if (raw) raw.push([ux * dist, uy * dist, 0]);
  return {
    caught: null,
    landed: { x: fix(ux * carry, 2), y: fix(uy * carry, 2) },
    dist: fix(dist, 2), carry: fix(carry, 2), t: fix(t, 3), path: raw && downsample(raw),
    up: up === null ? carry : up, down: up === null ? 0 : Math.min(down, carry),
  };
}

function downsample(pts) {
  const n = pts.length;
  const k = Math.min(PATH_POINTS, n);
  const out = [];
  for (let i = 0; i < k; i++) {
    const p = pts[Math.round((i * (n - 1)) / Math.max(1, k - 1))];
    out.push([fix(p[0], 2), fix(p[1], 2), fix(p[2], 2)]);
  }
  return out;
}

export const dandasOf = m => Math.max(0, Math.floor(m / DANDA_M + 1e-9));

// The whole strike, shake from rng. Same move + same rng + same fielders = same outcome.
export function strike(move, fielderSpots, rng, withPath = true) {
  const L = launchOf(move.pop, move.timing, move.angle, move.power);
  const g1 = gauss(rng), g2 = gauss(rng), g3 = gauss(rng);
  if (L.whiff) return { whiff: true, wide: false, caught: null, dandas: 0, dist: 0, path: withPath ? [[0, 0, Z0], [0, 0.3, 0.3], [0, 0.4, 0]] : null, dir: 0, quality: 0 };
  const dir = L.dir + g1 * L.dirSd;
  const loft = clamp(L.loft + g2 * 2.5, 3, 65);
  const speed = L.speed * (1 + g3 * 0.03);
  const fielders = (fielderSpots || []).map(i => ({ i, ...spotXY(i) }));
  const f = fly(dir, loft, speed, fielders, withPath);
  const wide = Math.abs(dir) > FAN && !f.caught;
  const dandas = f.caught || wide ? 0 : dandasOf(f.dist);
  return { whiff: false, wide, caught: f.caught, dandas, dist: f.dist, path: f.path, dir: fix(dir, 2), quality: fix(L.quality, 3) };
}

// ---------- state ----------

const activeIds = s => s.players.filter(id => s.active[id]);

function captainOf(s, striker) {
  if (s.players.length < 2) return null;
  const i = s.players.indexOf(striker);
  for (let k = 1; k < s.players.length; k++) {
    const id = s.players[(i + k) % s.players.length];
    if (s.active[id] && id !== striker) return id;
  }
  return null;
}

function randomSpots(rng) {
  const all = SPOTS.map((_, i) => i);
  const out = [];
  while (out.length < FIELDERS) out.push(all.splice(Math.floor(rng() * all.length), 1)[0]);
  return out.sort((a, b) => a - b);
}

function beginStrike(s, now) {
  return {
    ...s,
    phase: 'strike',
    captain: captainOf(s, s.striker),
    pending: null,
    placement: null,
    deadlineAt: now + s.strikeMs,
  };
}

// The next innings: the next active batter this round, or the next round, or the end.
function nextInnings(s, now) {
  const order = s.players;
  let idx = order.indexOf(s.striker);
  let round = s.round;
  for (let k = 0; k < order.length * 4; k++) {
    idx += 1;
    if (idx >= order.length) { idx = 0; round += 1; }
    if (round >= s.rounds) return finalize(s);
    if (s.active[order[idx]]) {
      return beginStrike({ ...s, round, striker: order[idx], strikeN: 1 }, now);
    }
  }
  return finalize(s);
}

function finish(s, winners, draw, endedBy) {
  return { ...s, phase: 'over', captain: null, pending: null, placement: null, deadlineAt: null, winners, draw, endedBy };
}

function finalize(s) {
  const ids = activeIds(s);
  if (s.players.length === 1) {
    const id = s.players[0];
    const par = PAR_PER_ROUND * s.rounds;
    return finish(s, s.totals[id] >= par ? [id] : [], false, 'score');
  }
  if (!ids.length) return finish(s, [], true, 'left');
  let best = -1;
  for (const id of ids) best = Math.max(best, s.totals[id]);
  let top = ids.filter(id => s.totals[id] === best);
  if (top.length > 1) {
    let long = -1;
    for (const id of top) long = Math.max(long, s.longest[id]);
    top = top.filter(id => s.longest[id] === long);
  }
  return finish(s, top, top.length !== 1, 'score');
}

function resolve(s, rng, now, autoPlace) {
  const mv = s.pending;
  let spots = s.placement;
  let auto = !!autoPlace;
  if (!spots) {
    const prev = s.captain ? s.lastPlacement[s.captain] : null;
    spots = prev && s.captain ? prev.slice() : randomSpots(rng);
    auto = !!s.captain;
  }
  const out = strike(mv, spots, rng, true);
  const shot = {
    n: s.shotN + 1, id: s.striker, round: s.round + 1, strike: s.strikeN, captain: s.captain,
    pop: mv.pop, timing: mv.timing, angle: mv.angle, power: mv.power, auto: !!mv.auto,
    fielders: spots, fieldAuto: auto,
    whiff: out.whiff, wide: out.wide, caught: out.caught, dandas: out.dandas, dist: out.dist, dir: out.dir,
    quality: out.quality, path: out.path,
  };
  const totals = { ...s.totals, [s.striker]: s.totals[s.striker] + out.dandas };
  const longest = { ...s.longest, [s.striker]: Math.max(s.longest[s.striker], out.dandas) };
  const lastPlacement = s.captain ? { ...s.lastPlacement, [s.captain]: spots } : s.lastPlacement;
  const pts = out.path || [];
  const len = pts.length ? Math.hypot(pts[pts.length - 1][0], pts[pts.length - 1][1]) : 0;
  const ms = Math.round(clamp(1700 + len * 40, FLIGHT_MIN_MS, FLIGHT_MAX_MS));
  return {
    ...s, shotN: shot.n, shots: [...s.shots, shot].slice(-24), totals, longest, lastPlacement,
    phase: 'flight', pending: null, placement: null, deadlineAt: now + ms,
  };
}

function afterFlight(s, now) {
  const last = s.shots[s.shots.length - 1];
  const out = last && last.id === s.striker && last.caught;
  if (!out && s.strikeN < STRIKES && s.active[s.striker]) return beginStrike({ ...s, strikeN: s.strikeN + 1 }, now);
  return nextInnings(s, now);
}

const validSpots = v => Array.isArray(v) && v.length === FIELDERS && v.every(i => Number.isInteger(i) && i >= 0 && i < SPOTS.length) && new Set(v).size === FIELDERS;

const rules = {
  id: 'gillidanda',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) throw new Error('gillidanda needs 1 to 4 distinct players');
    const base = {
      players: ids,
      active: Object.fromEntries(ids.map(id => [id, true])),
      rounds: pickOpt(options, 'rounds'),
      strikeMs: pickOpt(options, 'strikeSeconds') * 1000,
      round: 0,
      striker: ids[0],
      strikeN: 1,
      shotN: 0,
      shots: [],
      totals: Object.fromEntries(ids.map(id => [id, 0])),
      longest: Object.fromEntries(ids.map(id => [id, 0])),
      lastPlacement: {},
      winners: null,
      draw: false,
      endedBy: null,
    };
    return beginStrike(base, now);
  },

  view(state, playerId) {
    const s = state;
    const last = s.shots.length - 1;
    return {
      players: [...s.players],
      active: { ...s.active },
      rounds: s.rounds,
      round: s.round + 1,
      phase: s.phase,
      striker: s.striker,
      strike: s.strikeN,
      strikes: STRIKES,
      captain: s.captain || null,
      struck: !!s.pending,
      placed: !!s.placement,
      // the captain sees their own placement while it is still secret; nobody else does
      myPlacement: s.placement && playerId && playerId === s.captain ? s.placement.slice() : null,
      shots: s.shots.map((x, i) => ({
        n: x.n, id: x.id, round: x.round, strike: x.strike, captain: x.captain, angle: x.angle, power: x.power,
        timing: x.timing, pop: x.pop, auto: x.auto, fielders: x.fielders.slice(), fieldAuto: x.fieldAuto,
        whiff: x.whiff, wide: x.wide, caught: x.caught ? { ...x.caught } : null, dandas: x.dandas, dist: x.dist, dir: x.dir,
        quality: x.quality, path: i === last ? x.path.map(p => p.slice()) : null,
      })),
      totals: { ...s.totals },
      longest: { ...s.longest },
      par: s.players.length === 1 ? PAR_PER_ROUND * s.rounds : null,
      strikeMs: s.strikeMs,
      deadline: s.deadlineAt,
      geo: { danda: DANDA_M, field: FIELD_M, fan: FAN, angleMax: ANGLE_MAX, spots: SPOTS.map((_, i) => spotXY(i)), fielders: FIELDERS, reach: REACH_R },
      winners: s.winners ? s.winners.slice() : null,
      draw: s.draw,
      endedBy: s.endedBy,
    };
  },

  actors(state) {
    if (state.phase !== 'strike') return [];
    const out = [];
    if (!state.pending) out.push(state.striker);
    if (state.captain && !state.placement) out.push(state.captain);
    return out;
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || !state.active[playerId]) return 'not-a-player';
    if (state.phase !== 'strike') return 'wait';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (move.type === 'strike') {
      if (playerId !== state.striker) return 'not-your-turn';
      if (state.pending) return 'already-struck';
      if (keys.length !== 5 || !['pop', 'timing', 'angle', 'power'].every(k => k in move)) return 'bad-move';
      for (const k of ['pop', 'timing', 'angle', 'power']) if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-' + k;
      if (move.pop < 0 || move.pop > 1) return 'bad-pop';
      if (Math.abs(move.timing) > TIMING_MAX) return 'bad-timing';
      if (Math.abs(q1(move.angle)) > ANGLE_MAX) return 'bad-angle';
      if (q2(move.power) < POWER_MIN || q2(move.power) > POWER_MAX) return 'bad-power';
      return null;
    }
    if (move.type === 'field') {
      if (playerId !== state.captain) return 'not-your-turn';
      if (state.placement) return 'already-placed';
      if (keys.length !== 2 || !validSpots(move.spots)) return 'bad-spots';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng, now }) {
    let s = state;
    if (move.type === 'field') {
      s = { ...s, placement: move.spots.slice().sort((a, b) => a - b) };
      return s.pending ? resolve(s, rng, now) : s;
    }
    s = { ...s, pending: { pop: q2(move.pop), timing: q2(move.timing), angle: q1(move.angle), power: q2(move.power), auto: false } };
    return s.placement || !s.captain ? resolve(s, rng, now) : s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    const s = state;
    if (s.phase === 'flight') return afterFlight(s, now);
    if (s.phase === 'strike') {
      // too slow at the crease: the swing misses
      const pending = s.pending || { pop: 0.5, timing: TIMING_MAX, angle: 0, power: 0.5, auto: true };
      return resolve({ ...s, pending }, rng, now, !s.placement && !!s.captain);
    }
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: (state.winners || []).slice(), draw: !!state.draw, scores: { ...state.totals } };
  },

  removePlayer(state, playerId, { rng, now }) {
    const s0 = state;
    if (!s0.players.includes(playerId) || !s0.active[playerId] || s0.phase === 'over') return s0;
    let s = { ...s0, active: { ...s0.active, [playerId]: false } };
    const left = activeIds(s);
    if (s.players.length > 1 && left.length <= 1) return finish(s, left, left.length === 0, 'left');
    if (!left.length) return finish(s, [], false, 'left');
    if (s.phase === 'strike') {
      if (s.striker === playerId) return nextInnings({ ...s, pending: null, placement: null }, now);
      if (s.captain === playerId) {
        s = { ...s, captain: captainOf(s, s.striker), placement: null };
        if (s.pending && !s.captain) return resolve(s, rng, now);
      }
    }
    return s;
  },
};

export default rules;
