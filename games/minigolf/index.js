// Mini Golf rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract, course.js for the holes and
// physics.js for the ball.
//
// Rules:
// - 1 to 4 players play the same holes in order. Everyone starts each hole from the tee.
// - Players take turns, one stroke each, in seat order, skipping anyone already finished.
//   Balls do not hit each other.
// - Rolling into water costs a stroke and the ball goes back to where it was hit from.
// - Each hole allows at most 6 strokes. A ball not in the cup after 6 is picked up and scores 7.
// - Fewest strokes over the round wins. Equal totals share the win.
// - The windmill turns all the time on a clock that started with the round, which everyone sees.
//   The sails stand where they are at the moment the putt is struck, so timing is part of the shot.
// - If your putt time runs out, a soft putt towards the cup is played for you.

import { HOLES } from './course.js';
import { simulate, millAngle, restOk } from './physics.js';

export const MAX_STROKES = 6;
export const PICKUP_SCORE = 7;
export const BETWEEN_MS = 3200;
export const MAX_ANIM_MS = 10000;
const OPTIONS = {
  holes: { values: [3, 6, 9], default: 9 },
  shotTime: { values: [20, 30, 45], default: 30 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = Number(raw);
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const q = (v, step) => Math.round(v / step) * step;
export const quant = (m) => ({
  angle: Math.round(q(((m.angle % 360) + 360) % 360, 0.01) * 100) / 100,
  power: Math.round(q(m.power, 0.005) * 1000) / 1000,
});

const holeOf = (state) => HOLES[state.holeIdx];
const active = (state) => state.players.filter((p) => !state.leftIds.includes(p));

// Windmill angle at a moment. The sails turn steadily from the start of the round (state.clock0),
// so everyone sees the same position, and the putt uses the position at the moment it is struck.
export function millAt(state, now) {
  const h = holeOf(state);
  if (!h || !h.mill) return 0;
  const ms = Math.max(0, Math.round(now - (state.clock0 || 0)));
  const a = millAngle(h.mill, state.millBase || 0, ms % h.mill.periodMs);
  return Math.round((a % 360) * 10) / 10;
}

function startHole(state, idx, now) {
  state.holeIdx = idx;
  const h = HOLES[idx];
  state.balls = {};
  for (const p of state.players) state.balls[p] = { x: h.tee[0], y: h.tee[1], strokes: 0, done: false, holed: false };
  state.phase = 'play';
  state.lastShot = null;
  state.turn = null;
  state.turnStart = now;
  nextTurn(state, null, now);
  return state;
}

// The next player in seat order after `from` who is still playing this hole.
function nextTurn(state, from, now) {
  const order = active(state);
  const n = order.length;
  if (!n) { state.turn = null; return state; }
  let start = from ? (order.indexOf(from) + 1) % n : 0;
  if (from && order.indexOf(from) < 0) start = 0;
  for (let k = 0; k < n; k++) {
    const id = order[(start + k) % n];
    if (!state.balls[id].done) {
      state.turn = id;
      state.turnStart = now;
      state.deadline = now + state.options.shotTime * 1000;
      return state;
    }
  }
  state.turn = null;
  return state;
}

function holeOver(state) {
  return active(state).every((p) => state.balls[p].done);
}

function finish(state) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  return state;
}

function afterShot(state, now, animMs) {
  if (holeOver(state)) {
    for (const p of state.players) if (!state.leftIds.includes(p)) state.scores[p][state.holeIdx] = state.balls[p].holed ? state.balls[p].strokes : PICKUP_SCORE;
    if (state.holeIdx + 1 >= state.options.holes) return finish(state);
    state.phase = 'between';
    state.turn = null;
    state.deadline = now + animMs + BETWEEN_MS;
    return state;
  }
  nextTurn(state, state.lastShot.by, now + animMs);
  return state;
}

function putt(state, playerId, m, now, auto) {
  const h = holeOf(state);
  const ball = state.balls[playerId];
  const mill = h.mill ? millAt(state, now) : 0;
  const sim = simulate(h, ball.x, ball.y, m.angle, m.power, mill);
  const from = [ball.x, ball.y];
  ball.strokes += 1;
  const events = [];
  if (sim.water) {
    ball.strokes += 1;
    events.push({ type: 'water' });
  } else {
    ball.x = sim.x; ball.y = sim.y;
    if (!restOk(h, ball.x, ball.y) && !sim.holed) { ball.x = from[0]; ball.y = from[1]; events.push({ type: 'reset' }); }
  }
  if (sim.holed) { ball.holed = true; ball.done = true; events.push({ type: 'holed', strokes: ball.strokes }); }
  else if (ball.strokes >= MAX_STROKES) { ball.done = true; events.push({ type: 'pickup' }); }
  state.moves += 1;
  const animMs = Math.min(MAX_ANIM_MS, Math.round(sim.steps * 1000 / 240) + (sim.holed ? 500 : 200));
  state.lastShot = {
    n: state.moves, by: playerId, hole: state.holeIdx, from, angle: m.angle, power: m.power, mill,
    to: [ball.x, ball.y], water: sim.water, holed: sim.holed, strokes: ball.strokes, events, auto: !!auto, animMs,
  };
  return afterShot(state, now, animMs);
}

export function validatePutt(move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
  const keys = Object.keys(move).sort().join(',');
  if (keys !== 'angle,power,type') return 'bad-move';
  if (move.type !== 'putt') return 'bad-move';
  for (const k of ['angle', 'power']) if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-move';
  if (move.angle < -360 || move.angle > 720) return 'bad-angle';
  if (move.power < 0.02 || move.power > 1) return 'bad-power';
  return null;
}

const game = {
  id: 'minigolf',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length < 1 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = { holes: pickOption('holes', options.holes), shotTime: pickOption('shotTime', options.shotTime) };
    const state = {
      players: ids,
      options: opts,
      scores: Object.fromEntries(ids.map((p) => [p, []])),
      leftIds: [],
      moves: 0,
      // where the windmill stands when the round starts (it then keeps turning with the clock)
      millBase: Math.round((Number(rng()) || 0) * 3600) / 10,
      clock0: now,
      deadline: null,
    };
    return startHole(state, 0, now);
  },

  view(state) {
    // Nothing is hidden in mini golf.
    const h = holeOf(state);
    return {
      phase: state.phase,
      players: state.players.slice(),
      left: state.leftIds.slice(),
      hole: state.holeIdx,
      holes: state.options.holes,
      par: h.par,
      pars: HOLES.slice(0, state.options.holes).map((x) => x.par),
      balls: clone(state.balls),
      scores: clone(state.scores),
      totals: Object.fromEntries(state.players.map((p) => [p, state.scores[p].reduce((a, b) => a + b, 0)])),
      turn: state.turn,
      turnStart: state.turnStart,
      millBase: state.millBase || 0,
      clock0: state.clock0 || 0,
      millPeriod: h.mill ? h.mill.periodMs : null,
      deadline: state.deadline,
      shotTime: state.options.shotTime,
      lastShot: state.lastShot ? clone(state.lastShot) : null,
      maxStrokes: MAX_STROKES,
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.leftIds.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'play') return 'hole-over';
    if (state.turn !== playerId) return 'not-your-turn';
    return validatePutt(move);
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return putt(clone(state), playerId, quant(move), now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startHole(s, s.holeIdx + 1, now);
    const who = s.turn;
    if (!who) return s;
    // A soft putt straight at the cup.
    const b = s.balls[who];
    const [cx, cy] = holeOf(s).cup;
    let a = Math.atan2(cy - b.y, cx - b.x) * 180 / Math.PI;
    if (a < 0) a += 360;
    return putt(s, who, quant({ angle: a, power: 0.3 }), now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const live = active(state);
    const totals = Object.fromEntries(state.players.map((p) => [p, state.scores[p].reduce((a, b) => a + b, 0)]));
    if (!live.length) return { winners: [], draw: false, scores: totals };
    const best = Math.min(...live.map((p) => totals[p]));
    const winners = live.filter((p) => totals[p] === best);
    return { winners, draw: winners.length > 1, scores: totals };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.leftIds.includes(playerId)) return state;
    const s = clone(state);
    s.leftIds.push(playerId);
    const live = active(s);
    // Everyone else gone (or one left of a group): the game ends.
    if (live.length === 0 || (live.length === 1 && s.players.length > 1)) return finish(s);
    if (s.phase === 'play') {
      if (holeOver(s)) {
        for (const p of live) s.scores[p][s.holeIdx] = s.balls[p].holed ? s.balls[p].strokes : PICKUP_SCORE;
        if (s.holeIdx + 1 >= s.options.holes) return finish(s);
        s.phase = 'between'; s.turn = null; s.deadline = now + BETWEEN_MS;
      } else if (s.turn === playerId) {
        const order = s.players.filter((p) => !s.leftIds.includes(p) || p === playerId);
        const i = order.indexOf(playerId);
        const nextId = order.slice(i + 1).concat(order.slice(0, i)).find((p) => p !== playerId && !s.balls[p].done);
        s.turn = null;
        if (nextId) { s.turn = nextId; s.turnStart = now; s.deadline = now + s.options.shotTime * 1000; }
      }
    }
    return s;
  },
};

export default game;
export { HOLES };

// Resolve a putt without touching the state (the bot looks ahead with this).
export function resolvePutt(state, playerId, move, now = 0) {
  return putt(clone(state), playerId, quant(move), now, false);
}
