// Archery: 2 to 4 players take turns shooting at a target down a range. Before every shot the
// engine reveals the wind (a direction in the side view and a strength: a downdraft pushes the
// arrow low, a headwind holds it back) and the distance (it grows each end). The shooter picks a launch angle and a draw power; the
// flight is a fixed-timestep 2D side-view simulation with gravity and linear air drag relative to
// the wind, plus a small "hand shake" that grows with power and a gust wobble whose effect grows
// with time aloft. Scored 10 (bullseye) down to 0 (miss) by ring.
// Pure rules module (see games/README.md): no Math.random, no Date.now.

export const GRAVITY = 9.81;
export const DRAG = 0.11;            // per second, linear drag on air-relative velocity
export const DT = 1 / 200;           // fixed physics step (s)
export const MAX_T = 8;              // flight time cap (s)
export const ARCHER = { x: 0, y: 1.5 };
export const TARGET = { y: 1.3, radius: 0.8, ringW: 0.08 }; // face centre height, radius (m)
export const ANGLE_MIN = -10;
export const ANGLE_MAX = 60;
export const POWER_MIN = 0.15;
export const POWER_MAX = 1;
export const SPEED_MIN = 20;          // m/s at power 0
export const SPEED_SPAN = 50;         // m/s added at power 1
export const SHOT_MS = 3200;          // time to watch a shot land before the next turn
export const SHOOTOFF_DISTANCE = 50;
export const PATH_POINTS = 24;
export const MAX_SHOOTOFFS = 3;

const DISTANCES = { 3: [25, 45, 70], 5: [20, 30, 45, 60, 70] };

const OPTIONS = {
  ends: { values: [3, 5], default: 5 },
  arrows: { values: [1, 2], default: 1 },
  aimSeconds: { values: [15, 20, 25], default: 20 },
  shootoff: { values: [true, false], default: true },
  // Aim assist: how much of the calm-air flight the dotted guide shows while aiming. Display only:
  // the engine shoots the same either way, the guide never includes wind.
  guide: { values: ['short', 'long', 'off'], default: 'short' },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const round = (v, step) => Math.round(v / step) * step;
const fix = (v, d) => Number(v.toFixed(d)) + 0; // + 0 turns -0 into 0 (JSON round-trip)

export const quantizeAngle = a => fix(round(a, 0.1), 1);
export const quantizePower = p => fix(round(p, 0.01), 2);
export const speedOf = power => SPEED_MIN + SPEED_SPAN * power;

// Standard normal from two uniforms (Box-Muller); guarded against log(0).
export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Hand shake grows with power: standard deviation in degrees (vertical) and radians (sideways).
export const shakeDeg = power => 0.03 + 0.09 * power * power;

// Deterministic flight. Returns where the arrow crosses the target plane (x = distance), or where it
// hits the ground first. Path is downsampled to at most PATH_POINTS [x, y] pairs.
export function simulate(angleDeg, power, windX, windY, distance, withPath = false) {
  const a = (angleDeg * Math.PI) / 180;
  const v = speedOf(power);
  let x = ARCHER.x, y = ARCHER.y;
  let vx = v * Math.cos(a), vy = v * Math.sin(a);
  const raw = withPath ? [[x, y]] : null;
  let t = 0;
  while (t < MAX_T) {
    const ax = -DRAG * (vx - windX);
    const ay = -GRAVITY - DRAG * (vy - windY);
    const nvx = vx + ax * DT, nvy = vy + ay * DT;
    const nx = x + nvx * DT, ny = y + nvy * DT;
    t += DT;
    if (nx >= distance) {
      const f = (distance - x) / (nx - x);
      const cy = y + (ny - y) * f;
      if (cy >= 0) {
        if (raw) raw.push([distance, cy]);
        return { reached: true, y: cy, t: t - DT + DT * f, path: raw && downsample(raw) };
      }
    }
    if (ny <= 0) {
      const f = y / (y - ny);
      const gx = x + (nx - x) * f;
      if (raw) raw.push([gx, 0]);
      return { reached: false, x: gx, y: 0, t, path: raw && downsample(raw) };
    }
    x = nx; y = ny; vx = nvx; vy = nvy;
    if (raw) raw.push([x, y]);
    if (nx < -5) break; // blown backwards (cannot happen in range, but keeps the loop bounded)
  }
  if (raw) raw.push([x, Math.max(0, y)]);
  return { reached: false, x, y: Math.max(0, y), t, path: raw && downsample(raw) };
}

function downsample(pts) {
  const n = pts.length;
  const out = [];
  const k = Math.min(PATH_POINTS, n);
  for (let i = 0; i < k; i++) {
    const p = pts[Math.round((i * (n - 1)) / Math.max(1, k - 1))];
    out.push([fix(p[0], 2), fix(p[1], 2)]);
  }
  return out;
}

export function ringScore(r) {
  if (!(r >= 0) || r >= TARGET.radius) return 0;
  return Math.max(1, 10 - Math.floor(r / TARGET.ringW));
}

// The full shot: shake and gust come from rng, so the same move + same rng = same landing.
// Exported so the trainer and the tests measure exactly what the engine does.
export function shoot(angle, power, wind, distance, rng, withPath = true) {
  const sd = shakeDeg(power);
  const dAngle = gauss(rng) * sd;
  const dSide = gauss(rng) * sd * (Math.PI / 180);
  const gust = 1 + gauss(rng) * 0.12; // the wind wobbles a little while the arrow is aloft
  const sim0 = simulate(angle + dAngle, power, wind.x * gust, wind.y * gust, distance, withPath);
  // hit: where it crossed the target plane relative to the centre (null if it fell short)
  let hit = null;
  let score = 0;
  if (sim0.reached) {
    const dy = sim0.y - TARGET.y;
    const dz = Math.tan(dSide) * distance;
    const r = Math.hypot(dy, dz);
    score = ringScore(r);
    hit = { y: fix(dy, 3), z: fix(dz, 3), r: fix(r, 4) };
  }
  return { path: sim0.path, hit, score, t: fix(sim0.t, 2) };
}

function windFor(state, rng, endIdx) {
  const frac = state.ends > 1 ? endIdx / (state.ends - 1) : 1;
  const max = 2 + 4 * frac; // m/s, grows with the ends
  const speed = fix(rng() * max, 1);
  const dir = Math.min(355, Math.floor(rng() * 72) * 5); // degrees, 0 = toward the target, 90 = up
  const rad = (dir * Math.PI) / 180;
  return { speed, dir, x: fix(speed * Math.cos(rad), 2), y: fix(speed * Math.sin(rad), 2) };
}

function distanceFor(state, endIdx, rng) {
  const base = DISTANCES[state.ends][endIdx];
  return base + Math.floor(rng() * 5) - 2; // +-2 m so no two games play quite the same
}

// Next shooter in the current queue that is still in the game, or null when the end is done.
function nextQueueIdx(state, from) {
  for (let i = from; i < state.queue.length; i++) if (state.active[state.queue[i]]) return i;
  return -1;
}

function activeIds(state) { return state.players.filter(id => state.active[id]); }

function buildQueue(state, endIdx) {
  const ids = activeIds(state);
  // the starting shooter rotates every end
  const off = ids.length ? endIdx % ids.length : 0;
  const order = ids.slice(off).concat(ids.slice(0, off));
  const q = [];
  for (let a = 0; a < state.arrows; a++) q.push(...order);
  return q;
}

function beginTurn(state, idx, rng, now) {
  return {
    ...state,
    qi: idx,
    shooter: state.queue[idx],
    wind: windFor(state, rng, state.shootoffRound ? state.ends - 1 : state.endIdx),
    phase: 'aim',
    deadlineAt: now + state.aimMs,
  };
}

function finish(state, winners, draw, endedBy) {
  return { ...state, phase: 'over', shooter: null, deadlineAt: null, winners, draw, endedBy };
}

function topPlayers(state) {
  const ids = activeIds(state);
  let best = -Infinity;
  for (const id of ids) best = Math.max(best, state.totals[id]);
  return ids.filter(id => state.totals[id] === best);
}

// After a shot has been watched: next shooter, next end, shoot-off or game over.
function advance(state, rng, now) {
  const ni = nextQueueIdx(state, state.qi + 1);
  if (ni >= 0) return beginTurn(state, ni, rng, now);
  if (state.shootoffRound) return settleShootoff(state, rng, now);
  if (state.endIdx + 1 < state.ends) {
    const endIdx = state.endIdx + 1;
    const s = { ...state, endIdx, distance: distanceFor(state, endIdx, rng), shots: [] };
    s.queue = buildQueue(s, endIdx);
    return beginTurn(s, nextQueueIdx(s, 0), rng, now);
  }
  return finalize(state, rng, now);
}

function finalize(state, rng, now) {
  const top = topPlayers(state);
  if (top.length === 1) return finish(state, top, false, 'score');
  if (top.length === 0) return finish(state, [], true, 'score');
  if (!state.shootoff) return finish(state, top, true, 'score');
  return startShootoff(state, top, rng, now);
}

function startShootoff(state, ids, rng, now) {
  const s = {
    ...state,
    shootoffRound: (state.shootoffRound || 0) + 1,
    shootoffIds: ids,
    distance: SHOOTOFF_DISTANCE,
    shots: [],
    queue: ids.slice(),
  };
  return beginTurn(s, 0, rng, now);
}

function settleShootoff(state, rng, now) {
  const ids = state.shootoffIds.filter(id => state.active[id]);
  if (ids.length <= 1) return finish(state, ids, false, 'shootoff');
  let best = Infinity;
  for (const id of ids) {
    const s = state.shots.find(x => x.id === id);
    const r = s && s.hit ? s.hit.r : Infinity;
    best = Math.min(best, r);
  }
  const win = ids.filter(id => {
    const s = state.shots.find(x => x.id === id);
    return (s && s.hit ? s.hit.r : Infinity) === best;
  });
  if (win.length === 1) return finish(state, win, false, 'shootoff');
  if (state.shootoffRound >= MAX_SHOOTOFFS) return finish(state, win, true, 'shootoff');
  return startShootoff(state, win, rng, now);
}

function recordShot(state, playerId, angle, power, auto, rng, now) {
  const out = shoot(angle, power, state.wind, state.distance, rng);
  const shot = {
    id: playerId,
    n: state.shots.length + 1,
    angle, power,
    wind: { ...state.wind },
    distance: state.distance,
    path: out.path,
    hit: out.hit,
    score: out.score,
    auto,
  };
  const so = !!state.shootoffRound;
  const totals = so ? state.totals : { ...state.totals, [playerId]: state.totals[playerId] + out.score };
  const endScores = so ? state.endScores : {
    ...state.endScores,
    [playerId]: state.endScores[playerId].map((v, i) => (i === state.endIdx ? v + out.score : v)),
  };
  return {
    ...state,
    shots: [...state.shots, shot],
    totals,
    endScores,
    arrowsShot: state.arrowsShot + 1,
    phase: 'shot',
    deadlineAt: now + SHOT_MS,
  };
}

const rules = {
  id: 'archery',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 2 || ids.length > 4 || new Set(ids).size !== ids.length) {
      throw new Error('archery needs 2 to 4 distinct players');
    }
    const ends = pickOpt(options, 'ends');
    const base = {
      players: ids,
      active: Object.fromEntries(ids.map(id => [id, true])),
      ends,
      arrows: pickOpt(options, 'arrows'),
      aimMs: pickOpt(options, 'aimSeconds') * 1000,
      shootoff: pickOpt(options, 'shootoff'),
      guide: pickOpt(options, 'guide'),
      endIdx: 0,
      distance: 0,
      queue: [],
      qi: 0,
      shooter: null,
      wind: { speed: 0, dir: 0, x: 0, y: 0 },
      phase: 'aim',
      deadlineAt: null,
      shots: [],
      totals: Object.fromEntries(ids.map(id => [id, 0])),
      endScores: Object.fromEntries(ids.map(id => [id, Array(ends).fill(0)])),
      arrowsShot: 0,
      shootoffRound: 0,
      shootoffIds: [],
      winners: null,
      draw: false,
      endedBy: null,
    };
    base.distance = distanceFor(base, 0, rng);
    base.queue = buildQueue(base, 0);
    return beginTurn(base, 0, rng, now);
  },

  view(state) {
    return {
      players: [...state.players],
      active: { ...state.active },
      ends: state.ends,
      arrowsPerEnd: state.arrows,
      aimMs: state.aimMs,
      end: state.endIdx + 1,
      distance: state.distance,
      wind: { ...state.wind },
      phase: state.phase,
      shooter: state.shooter,
      queue: state.queue.slice(state.qi),
      shots: state.shots.map(s => ({
        id: s.id, n: s.n, angle: s.angle, power: s.power, wind: { ...s.wind }, distance: s.distance,
        path: s.path.map(p => [p[0], p[1]]),
        hit: s.hit ? { ...s.hit } : null,
        score: s.score, auto: s.auto,
      })),
      totals: { ...state.totals },
      endScores: Object.fromEntries(state.players.map(id => [id, state.endScores[id].slice()])),
      shootoff: state.shootoffRound ? { round: state.shootoffRound, ids: state.shootoffIds.slice() } : null,
      shootoffOn: state.shootoff,
      guide: state.guide || 'short',
      geo: {
        archer: { ...ARCHER }, target: { ...TARGET },
        angle: [ANGLE_MIN, ANGLE_MAX], power: [POWER_MIN, POWER_MAX],
      },
      deadline: state.deadlineAt,
      winners: state.winners ? state.winners.slice() : null,
      draw: state.draw,
      endedBy: state.endedBy,
    };
  },

  actors(state) {
    return state.phase === 'aim' && state.shooter ? [state.shooter] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!state.active[playerId]) return 'not-a-player';
    if (state.phase !== 'aim') return 'not-aiming';
    if (state.shooter !== playerId) return 'not-your-turn';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 3 || move.type !== 'shoot' || !('angle' in move) || !('power' in move)) return 'bad-move';
    const { angle, power } = move;
    if (typeof angle !== 'number' || !Number.isFinite(angle)) return 'bad-angle';
    if (typeof power !== 'number' || !Number.isFinite(power)) return 'bad-power';
    const qa = quantizeAngle(angle), qp = quantizePower(power);
    if (qa < ANGLE_MIN || qa > ANGLE_MAX) return 'bad-angle';
    if (qp < POWER_MIN || qp > POWER_MAX) return 'bad-power';
    return null;
  },

  apply(state, playerId, move, { rng, now }) {
    return recordShot(state, playerId, quantizeAngle(move.angle), quantizePower(move.power), false, rng, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'aim') {
      // timeout: a weak, hurried shot
      const angle = quantizeAngle(2 + rng() * 25);
      const power = quantizePower(0.3 + rng() * 0.4);
      return recordShot(state, state.shooter, angle, power, true, rng, now);
    }
    if (state.phase === 'shot') return advance(state, rng, now);
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: (state.winners || []).slice(), draw: !!state.draw, scores: { ...state.totals } };
  },

  removePlayer(state, playerId, { rng, now }) {
    if (!state.players.includes(playerId) || !state.active[playerId] || state.phase === 'over') return state;
    const s = { ...state, active: { ...state.active, [playerId]: false } };
    const left = activeIds(s);
    if (left.length <= 1) return finish(s, left, left.length === 0, 'left');
    if (s.shootoffRound) {
      const so = s.shootoffIds.filter(id => s.active[id]);
      if (so.length <= 1) return finish(s, so.length ? so : topPlayers(s), false, 'shootoff');
    }
    if (s.phase === 'aim' && s.shooter === playerId) return advance(s, rng, now);
    return s;
  },
};

export default rules;
