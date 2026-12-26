// Penalty Shootout: two players take turns as kicker and keeper. On every kick both choose at the
// same time and in secret: the kicker swipes an aim point on the goal, a curl and a power; the
// keeper picks one of six dive zones. When both have chosen (or the clock runs out) the kick is
// played through a deterministic ball-and-keeper simulation (physics.js). Five kicks each (or
// three); a side that can no longer be caught has won early; level after that goes to sudden
// death, one kick each until one scores and the other does not.
// Pure rules module (see games/README.md): no Math.random, no Date.now.

import {
  ZONES, AIM_X, AIM_Y_MIN, AIM_Y_MAX, resolveKick, drawShake, GOAL_HALF, GOAL_H,
} from './physics.js';

export const RESULT_MS_EXTRA = 2200;  // time to watch the kick after the ball stops moving
export const MAX_SUDDEN = 10;         // sudden-death pairs before the match is called a draw
export const ZONE_COUNT = ZONES.length;

const OPTIONS = {
  kicks: { values: [3, 5], default: 5 },
  kickSeconds: { values: [10, 15, 20], default: 15 },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? Number(options[key]) : undefined;
  return o.values.includes(v) ? v : o.default;
};
const fix = (v, step) => Math.round(Math.round(v / step) * step * 1000) / 1000 + 0;
export const quantKick = (m) => ({
  x: fix(m.x, 0.01), y: fix(m.y, 0.01), curve: fix(m.curve, 0.01), power: fix(m.power, 0.01),
});
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Kicker for kick number n (0-based): the first seat kicks first, then they alternate.
const kickerOf = (state, n) => state.players[n % 2];
const keeperOf = (state, n) => state.players[(n + 1) % 2];

function tally(state) {
  const goals = Object.fromEntries(state.players.map((p) => [p, 0]));
  const taken = Object.fromEntries(state.players.map((p) => [p, 0]));
  for (const k of state.kicks) { taken[k.by] += 1; if (k.outcome === 'goal') goals[k.by] += 1; }
  return { goals, taken };
}

// Is the match decided after the kicks so far? Returns winner id, 'draw' or null.
export function decided(state) {
  const [a, b] = state.players;
  const { goals, taken } = tally(state);
  const N = state.perSide;
  if (taken[a] <= N && taken[b] <= N) {
    if (goals[a] + (N - taken[a]) < goals[b]) return b;
    if (goals[b] + (N - taken[b]) < goals[a]) return a;
    if (taken[a] === N && taken[b] === N) return goals[a] === goals[b] ? null : goals[a] > goals[b] ? a : b;
    return null;
  }
  // sudden death: decided after each complete pair
  if (taken[a] === taken[b]) {
    if (goals[a] !== goals[b]) return goals[a] > goals[b] ? a : b;
    if (taken[a] >= N + MAX_SUDDEN) return 'draw';
  }
  return null;
}

function beginKick(state, now) {
  const n = state.kicks.length;
  return {
    ...state,
    phase: 'choose',
    kicker: kickerOf(state, n),
    keeper: keeperOf(state, n),
    pending: { kick: null, dive: null },
    deadlineAt: now + state.kickMs,
  };
}

function finish(state, winners, draw, endedBy) {
  return { ...state, phase: 'over', kicker: null, keeper: null, pending: { kick: null, dive: null }, deadlineAt: null, winners, draw, endedBy };
}

// Both choices are in: play the kick.
function play(state, rng, now) {
  const kick = state.pending.kick;
  const dive = state.pending.dive;
  const shake = drawShake(kick.power, kick.curve, rng);
  const out = resolveKick({ x: kick.x, y: kick.y }, kick.power, kick.curve, dive.zone, shake, true);
  const n = state.kicks.length;
  const rec = {
    n: n + 1,
    by: state.kicker,
    keeper: state.keeper,
    aim: { x: kick.x, y: kick.y },
    curve: kick.curve,
    power: kick.power,
    zone: dive.zone,
    auto: { kick: !!kick.auto, dive: !!dive.auto },
    outcome: out.outcome,
    cross: out.cross,
    ball: out.ball,
    keeperPath: out.keeper,
    frameMs: out.frameMs,
    crossFrame: out.crossFrame,
    sudden: n >= state.perSide * 2,
  };
  const animMs = Math.round(out.ball.length * out.frameMs);
  const s = {
    ...state,
    kicks: [...state.kicks, { by: rec.by, outcome: rec.outcome, cross: rec.cross, zone: rec.zone, power: rec.power }],
    lastKick: rec,
    phase: 'result',
    pending: { kick: null, dive: null },
    deadlineAt: now + animMs + RESULT_MS_EXTRA,
  };
  return s;
}

function advance(state, now) {
  const d = decided(state);
  if (d === 'draw') return finish(state, state.players.slice(), true, 'sudden');
  if (d) return finish(state, [d], false, state.kicks.length > state.perSide * 2 ? 'sudden' : 'kicks');
  return beginKick(state, now);
}

function autoKick(rng) {
  // a hurried, central-ish shot at moderate pace
  return {
    x: fix(-1.6 + rng() * 3.2, 0.01), y: fix(0.3 + rng() * 1.2, 0.01), curve: 0, power: fix(0.35 + rng() * 0.25, 0.01), auto: true,
  };
}

export function validateKick(move) {
  const keys = Object.keys(move).sort().join(',');
  if (keys !== 'curve,power,type,x,y') return 'bad-move';
  for (const k of ['x', 'y', 'curve', 'power']) if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-move';
  if (Math.abs(move.x) > AIM_X || move.y < AIM_Y_MIN - 0.005 || move.y > AIM_Y_MAX + 0.005) return 'bad-aim';
  if (Math.abs(move.curve) > 1) return 'bad-curve';
  if (move.power < 0 || move.power > 1) return 'bad-power';
  return null;
}

const rules = {
  id: 'penalty',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options, now = 0 }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length !== 2 || new Set(ids).size !== 2) throw new Error('penalty needs 2 distinct players');
    const base = {
      players: ids,
      perSide: pickOpt(options, 'kicks'),
      kickMs: pickOpt(options, 'kickSeconds') * 1000,
      kicks: [],
      lastKick: null,
      phase: 'choose',
      kicker: null,
      keeper: null,
      pending: { kick: null, dive: null },
      deadlineAt: null,
      winners: null,
      draw: false,
      endedBy: null,
      left: [],
    };
    return beginKick(base, now);
  },

  view(state, playerId) {
    const { goals, taken } = tally(state);
    const pend = state.pending || {};
    // Only your own pending choice comes back to you; everyone sees only whether a side has chosen.
    const mine = playerId && playerId === state.kicker && pend.kick
      ? { kick: { x: pend.kick.x, y: pend.kick.y, curve: pend.kick.curve, power: pend.kick.power } }
      : playerId && playerId === state.keeper && pend.dive ? { dive: { zone: pend.dive.zone } } : null;
    const lk = state.lastKick;
    return {
      players: state.players.slice(),
      left: state.left.slice(),
      perSide: state.perSide,
      kickMs: state.kickMs,
      phase: state.phase,
      kickNo: state.kicks.length + (state.phase === 'choose' ? 1 : 0),
      sudden: state.kicks.length >= state.perSide * 2,
      kicker: state.kicker,
      keeper: state.keeper,
      chosen: { kick: !!pend.kick, dive: !!pend.dive },
      mine,
      kicks: state.kicks.map((k) => ({ by: k.by, outcome: k.outcome, cross: { ...k.cross }, zone: k.zone, power: k.power })),
      goals,
      taken,
      lastKick: lk ? {
        ...lk,
        aim: { ...lk.aim },
        auto: { ...lk.auto },
        cross: { ...lk.cross },
        ball: lk.ball.map((p) => p.slice()),
        keeperPath: lk.keeperPath.map((p) => p.slice()),
      } : null,
      geo: { half: GOAL_HALF, height: GOAL_H, zones: ZONES.map((z) => ({ ...z })) },
      deadline: state.deadlineAt,
      winners: state.winners ? state.winners.slice() : null,
      draw: state.draw,
      endedBy: state.endedBy,
    };
  },

  actors(state) {
    if (state.phase !== 'choose') return [];
    const out = [];
    if (!state.pending.kick) out.push(state.kicker);
    if (!state.pending.dive) out.push(state.keeper);
    return out;
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'choose') return 'not-now';
    if (!isObj(move)) return 'bad-move';
    if (move.type === 'kick') {
      if (playerId !== state.kicker) return 'not-kicker';
      if (state.pending.kick) return 'already-chosen';
      return validateKick(move);
    }
    if (move.type === 'dive') {
      if (playerId !== state.keeper) return 'not-keeper';
      if (state.pending.dive) return 'already-chosen';
      if (Object.keys(move).length !== 2 || !Number.isInteger(move.zone) || move.zone < 0 || move.zone >= ZONE_COUNT) return 'bad-zone';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng, now = 0 }) {
    let pending;
    if (move.type === 'kick') {
      const q = quantKick(move);
      pending = { ...state.pending, kick: { x: clamp(q.x, -AIM_X, AIM_X), y: clamp(q.y, AIM_Y_MIN, AIM_Y_MAX), curve: clamp(q.curve, -1, 1), power: clamp(q.power, 0, 1), auto: false } };
    } else {
      pending = { ...state.pending, dive: { zone: move.zone, auto: false } };
    }
    const s = { ...state, pending };
    return pending.kick && pending.dive ? play(s, rng, now) : s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now = 0 }) {
    if (state.phase === 'choose') {
      const pending = { ...state.pending };
      if (!pending.kick) pending.kick = autoKick(rng);
      if (!pending.dive) pending.dive = { zone: Math.min(ZONE_COUNT - 1, Math.floor(rng() * ZONE_COUNT)), auto: true };
      return play({ ...state, pending }, rng, now);
    }
    if (state.phase === 'result') return advance(state, now);
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const { goals } = tally(state);
    return { winners: (state.winners || []).slice(), draw: !!state.draw, scores: goals };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const other = state.players.find((p) => p !== playerId);
    return finish({ ...state, left: [...state.left, playerId] }, [other], false, 'left');
  },
};

export default rules;
