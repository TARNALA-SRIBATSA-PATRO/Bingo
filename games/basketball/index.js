// Basketball Shootout rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract and physics.js for the ball.
//
// Rules:
// - 1 to 4 players. Each rack is 25 balls: 5 from each of 5 spots around the arc (left corner,
//   left wing, top, right wing, right corner). A made ball scores 1; the last ball at each spot is
//   the money ball and scores 2. A perfect rack is 30.
// - Every rack is timed (the round clock). Balls not shot when the clock runs out score nothing.
// - mode 'turns': players shoot their racks one after another. mode 'race': everyone shoots their
//   own rack at the same time on one clock. Either way the n-th ball of a round has the same small
//   hand wobble for every player (a hidden per-game seed), so equal shots land the same.
// - rounds 1 or 2: the totals over all rounds decide. Equal top totals share the win.
// - Standing still for IDLE_MS while it is your rack takes a hurried shot for you.
// - A player who leaves loses the rest of their rack; if one player of several is left, they win.

import { simulate, ANGLE_MIN, ANGLE_MAX, geometry, RIM_Y, BALL_R, RELEASE_Y, BOARD_LO, BOARD_HI, RIM_R } from './physics.js';

export const SPOTS = [
  { id: 'lc', d: 5.0 },
  { id: 'lw', d: 5.8 },
  { id: 'top', d: 6.5 },
  { id: 'rw', d: 5.8 },
  { id: 'rc', d: 5.0 },
];
export const PER_SPOT = 5;
export const RACK = SPOTS.length * PER_SPOT;
export const BETWEEN_MS = 3200;
export const IDLE_MS = 8000;
export const KEEP_SHOTS = 8;
// Hand wobble of every shot (standard deviations): degrees, and fraction of launch speed.
export const SHAKE_ANGLE = 1.0;
export const SHAKE_SPEED = 0.016;

const OPTIONS = {
  mode: { values: ['turns', 'race'], default: 'turns' },
  rounds: { values: [1, 2], default: 1 },
  roundSeconds: { values: [45, 60, 90], default: 60 },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const clone = (s) => JSON.parse(JSON.stringify(s));
const fix = (v, d) => Number(v.toFixed(d)) + 0;
export const quantAngle = (a) => fix(Math.round(a * 10) / 10, 1);
export const quantPower = (p) => fix(Math.round(p * 1000) / 1000, 3);
export const ballPoints = (ball) => (ball % PER_SPOT === PER_SPOT - 1 ? 2 : 1);
export const spotOf = (ball) => Math.floor(ball / PER_SPOT);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// The wobble of ball `ball` in round `round` of a game with this seed: the same for every player.
export function shake(seed, round, ball) {
  const r = mulberry32((seed ^ Math.imul(round + 1, 0x9e3779b1) ^ Math.imul(ball + 7, 0x85ebca6b)) >>> 0);
  return { da: gauss(r) * SHAKE_ANGLE, dp: gauss(r) * SHAKE_SPEED };
}

// The full shot as the engine resolves it: aim + wobble, then the physics.
export function resolveShot(d, angle, power, wob, withFrames = true) {
  const a = Math.min(ANGLE_MAX + 3, Math.max(ANGLE_MIN - 3, angle + wob.da));
  // speed wobble expressed in power units (speed = 5.5 + 5.5 p)
  const sp = (5.5 + 5.5 * power) * (1 + wob.dp);
  const p = (sp - 5.5) / 5.5;
  return simulate(d, a, p, { frames: withFrames });
}

const active = (s) => s.players.filter((p) => !s.left.includes(p));

function shooters(s) {
  if (s.phase !== 'shoot') return [];
  if (s.opts.mode === 'turns') return s.shooter && !s.racks[s.shooter]?.done ? [s.shooter] : [];
  return active(s).filter((p) => s.racks[p] && !s.racks[p].done);
}

function nextDeadline(s) {
  if (s.phase === 'over') return null;
  if (s.phase === 'between') return s.deadlineAt;
  let t = s.roundEndAt;
  for (const p of shooters(s)) t = Math.min(t, s.racks[p].idleAt);
  return t;
}

function emptyRack(now) { return { ball: 0, done: false, idleAt: now + IDLE_MS, score: 0 }; }

// Start shooting: in turns mode the next player of this round who has not shot yet.
function beginShoot(s, now) {
  s.phase = 'shoot';
  s.roundEndAt = now + s.opts.roundMs;
  s.racks = {};
  if (s.opts.mode === 'turns') {
    s.racks[s.shooter] = emptyRack(now);
  } else {
    for (const p of active(s)) s.racks[p] = emptyRack(now);
  }
  s.deadlineAt = nextDeadline(s);
  return s;
}

// What comes after the current rack(s): another shooter, another round, or the end.
function planNext(s) {
  if (s.opts.mode === 'turns') {
    const order = active(s);
    const later = s.players.slice(s.players.indexOf(s.shooter) + 1).filter((p) => order.includes(p));
    if (later.length) return { round: s.round, shooter: later[0] };
    if (s.round + 1 < s.opts.rounds && order.length) return { round: s.round + 1, shooter: order[0] };
    return null;
  }
  if (s.round + 1 < s.opts.rounds) return { round: s.round + 1, shooter: null };
  return null;
}

function finish(s, endedBy) {
  s.phase = 'over';
  s.shooter = null;
  s.deadlineAt = null;
  s.roundEndAt = null;
  s.next = null;
  s.endedBy = endedBy;
  return s;
}

// The current rack(s) are complete (all balls shot, clock out, or the shooter left).
function rackOver(s, now) {
  const n = planNext(s);
  s.phase = 'between';
  s.roundEndAt = null;
  s.next = n;
  s.deadlineAt = now + BETWEEN_MS;
  return s;
}

function checkRacks(s, now) {
  if (s.phase !== 'shoot') return s;
  const live = shooters(s);
  if (!live.length) return rackOver(s, now);
  s.deadlineAt = nextDeadline(s);
  return s;
}

function shoot(s, pid, angle, power, now, auto) {
  const rack = s.racks[pid];
  const ball = rack.ball;
  const spot = spotOf(ball);
  const d = SPOTS[spot].d;
  const res = resolveShot(d, angle, power, shake(s.seed, s.round, ball), true);
  const pts = res.made ? ballPoints(ball) : 0;
  s.sheet[pid][s.round][ball] = pts;
  s.totals[pid] += pts;
  rack.score += pts;
  rack.ball = ball + 1;
  rack.idleAt = now + IDLE_MS;
  if (rack.ball >= RACK) rack.done = true;
  s.shotN += 1;
  s.shots.push({
    n: s.shotN, by: pid, round: s.round, ball, spot, d, angle, power, auto: !!auto,
    made: res.made, pts, swish: res.swish, bank: res.bank, rims: res.rims,
    money: ballPoints(ball) === 2, frames: res.frames, events: res.events, frameMs: res.frameMs, at: now,
  });
  if (s.shots.length > KEEP_SHOTS) s.shots = s.shots.slice(-KEEP_SHOTS);
  return checkRacks(s, now);
}

// A hurried shot for someone who stood still: a rough set shot at about the right strength.
function autoShot(s, pid, rng, now) {
  const d = SPOTS[spotOf(s.racks[pid].ball)].d;
  const angle = quantAngle(48 + rng() * 8);
  const power = quantPower(Math.min(1, Math.max(0, 0.38 + (d - 5) * 0.1 + (rng() - 0.5) * 0.12)));
  return shoot(s, pid, angle, power, now, true);
}

export function validateShot(move) {
  if (!isObj(move)) return 'bad-move';
  const keys = Object.keys(move).sort().join(',');
  if (keys !== 'angle,power,type' || move.type !== 'shoot') return 'bad-move';
  if (typeof move.angle !== 'number' || !Number.isFinite(move.angle)) return 'bad-angle';
  if (typeof move.power !== 'number' || !Number.isFinite(move.power)) return 'bad-power';
  const a = quantAngle(move.angle), p = quantPower(move.power);
  if (a < ANGLE_MIN || a > ANGLE_MAX) return 'bad-angle';
  if (p < 0 || p > 1) return 'bad-power';
  return null;
}

const rules = {
  id: 'basketball',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now = 0 }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) throw new Error('basketball needs 1 to 4 distinct players');
    const opts = { mode: pickOpt(options, 'mode'), rounds: pickOpt(options, 'rounds'), roundMs: pickOpt(options, 'roundSeconds') * 1000 };
    const seed = Math.floor((Number(rng ? rng() : 0) || 0) * 4294967296) >>> 0;
    const s = {
      players: ids,
      left: [],
      opts,
      seed,
      round: 0,
      phase: 'between',
      shooter: opts.mode === 'turns' ? ids[0] : null,
      racks: {},
      sheet: Object.fromEntries(ids.map((p) => [p, Array.from({ length: opts.rounds }, () => Array(RACK).fill(-1))])),
      totals: Object.fromEntries(ids.map((p) => [p, 0])),
      shotN: 0,
      shots: [],
      next: { round: 0, shooter: opts.mode === 'turns' ? ids[0] : null },
      deadlineAt: now + BETWEEN_MS,
      roundEndAt: null,
      endedBy: null,
    };
    return s;
  },

  view(state) {
    // Everything is public except the wobble seed (it would let a client cancel the wobble).
    return {
      phase: state.phase,
      mode: state.opts.mode,
      rounds: state.opts.rounds,
      roundMs: state.opts.roundMs,
      round: state.round,
      players: state.players.slice(),
      left: state.left.slice(),
      shooter: state.shooter,
      next: state.next ? { ...state.next } : null,
      racks: clone(state.racks),
      sheet: clone(state.sheet),
      totals: { ...state.totals },
      shots: clone(state.shots),
      spots: SPOTS.map((x) => ({ ...x })),
      perSpot: PER_SPOT,
      rack: RACK,
      idleMs: IDLE_MS,
      deadline: nextDeadline(state),
      roundEndAt: state.roundEndAt,
      endedBy: state.endedBy,
      geo: { rimY: RIM_Y, rimR: RIM_R, ballR: BALL_R, releaseY: RELEASE_Y, boardLo: BOARD_LO, boardHi: BOARD_HI, boardGap: geometry(0).boardX - RIM_R },
    };
  },

  actors(state) {
    return shooters(state);
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.left.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'shoot') return 'not-shooting';
    if (!shooters(state).includes(playerId)) return state.racks[playerId]?.done ? 'rack-done' : 'not-your-turn';
    return validateShot(move);
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = rules.validate(state, playerId, move);
    if (err) throw new Error(err);
    return shoot(clone(state), playerId, quantAngle(move.angle), quantPower(move.power), now, false);
  },

  deadline(state) {
    return nextDeadline(state);
  },

  onDeadline(state, { rng = () => 0.5, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    let s = clone(state);
    if (s.phase === 'between') {
      const n = s.next;
      if (!n || !active(s).length) return finish(s, 'score');
      s.round = n.round;
      s.shooter = n.shooter;
      s.next = null;
      return beginShoot(s, now);
    }
    // shoot phase: the clock, then anyone who stood still
    if (now >= s.roundEndAt) {
      for (const p of Object.keys(s.racks)) s.racks[p].done = true;
      return rackOver(s, now);
    }
    for (const p of shooters(s)) {
      if (s.phase === 'shoot' && s.racks[p] && !s.racks[p].done && s.racks[p].idleAt <= now) s = autoShot(s, p, rng, now);
    }
    if (s.phase === 'shoot') s.deadlineAt = nextDeadline(s);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const live = active(state);
    const scores = { ...state.totals };
    if (!live.length) return { winners: [], draw: false, scores };
    if (state.endedBy === 'left') return { winners: live, draw: live.length > 1, scores };
    const best = Math.max(...live.map((p) => state.totals[p]));
    const winners = live.filter((p) => state.totals[p] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const live = active(s);
    if (!live.length) return finish(s, 'left');
    if (live.length === 1 && s.players.length > 1) return finish(s, 'left');
    if (s.racks[playerId]) s.racks[playerId].done = true;
    if (s.phase === 'shoot') return checkRacks(s, now);
    // between racks: the next shooter may be the one who left
    if (s.phase === 'between' && s.next && s.next.shooter === playerId) {
      s.round = s.next.round;
      s.shooter = playerId;
      s.next = planNext(s);
    }
    return s;
  },
};

export default rules;
