// Bowling (ten-pin): 1 to 4 players, 3, 5 or 10 frames of standard scoring.
// Pure rules module (see games/README.md): no Math.random, no Date.now. The roll itself is a
// deterministic top-down simulation (physics.js); the same move always knocks the same pins.
//
// Rules:
// - Players bowl whole frames in seat order: everyone's frame 1, then everyone's frame 2, ...
// - A frame is two balls at a full rack of ten pins. All ten with the first ball is a strike
//   (10 plus the next two balls), all ten with two balls a spare (10 plus the next ball).
// - In the last frame a strike or a spare earns bonus balls, up to three balls in all; the rack
//   is reset after a strike or a spare there.
// - Highest total wins; equal totals share the win.
// - If the roll time runs out, a straight ball down the middle is rolled for you.
// - A player who leaves is out; with one player left of a group the game ends.

import { roll, quantize, PINS, LANE_HALF, LANE_LEN, OIL_LEN, X_MAX, ANGLE_MAX } from './physics.js';

export const PAUSE_MS = 1300;      // time to read the result after the ball and pins settle
export const MAX_ANIM_MS = 7500;
const OPTIONS = {
  frames: { values: [3, 5, 10], default: 10 },
  rollTime: { values: [15, 20, 30], default: 20 },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? Number(options[key]) : undefined;
  return o.values.includes(v) ? v : o.default;
};
const clone = (s) => JSON.parse(JSON.stringify(s));
const FULL = () => Array(10).fill(true);

// ---- scoring ------------------------------------------------------------------------------

// Is this frame finished? rolls: pin counts of the frame's balls; last: is it the final frame.
export function frameDone(rolls, last) {
  if (!rolls || !rolls.length) return false;
  if (!last) return rolls[0] === 10 || rolls.length >= 2;
  if (rolls.length >= 3) return true;
  return rolls.length === 2 && rolls[0] + rolls[1] < 10;
}

// Running totals per frame for one player's frames (arrays of pin counts). A frame whose bonus
// balls are not bowled yet has a null total (and so do the ones after it).
export function frameTotals(frames, nFrames = 10) {
  const flat = [];
  const start = [];
  for (let f = 0; f < frames.length; f++) { start.push(flat.length); flat.push(...frames[f]); }
  const out = [];
  let run = 0;
  for (let f = 0; f < nFrames; f++) {
    const r = frames[f];
    if (!r || !frameDone(r, f === nFrames - 1)) { out.push(null); continue; }
    let v;
    if (f === nFrames - 1) v = r.reduce((a, b) => a + b, 0);
    else {
      const i = start[f];
      const need = r[0] === 10 ? 2 : r[0] + r[1] === 10 ? 1 : 0;
      const base = r[0] === 10 ? 10 : r[0] + r[1];
      const nextIdx = i + (r[0] === 10 ? 1 : 2);
      if (flat.length < nextIdx + need) { out.push(null); continue; }
      v = base;
      for (let k = 0; k < need; k++) v += flat[nextIdx + k];
    }
    if (out.length && out[out.length - 1] === null) { out.push(null); continue; }
    run += v;
    out.push(run);
  }
  return out;
}

// Score so far: the last known running total plus the pins of frames still waiting for bonus
// balls (what the score sheet shows as the live total).
export function totalOf(frames, nFrames = 10) {
  let sum = 0;
  for (const r of frames) for (const p of r) sum += p;
  const t = frameTotals(frames, nFrames);
  let known = 0, k = -1;
  for (let f = 0; f < t.length; f++) if (t[f] !== null) { known = t[f]; k = f; }
  let rest = 0;
  for (let f = k + 1; f < frames.length; f++) for (const p of frames[f]) rest += p;
  return k >= 0 || rest ? known + rest : sum; // sum is 0 here: nothing bowled
}

// ---- turn flow ---------------------------------------------------------------------------

const active = (s) => s.players.filter((p) => !s.left.includes(p));
const playerDone = (s, p) => s.frames[p].length === s.nFrames && frameDone(s.frames[p][s.nFrames - 1], true);

// The earliest frame anyone still has to bowl, and the first seat (in order) that owes it.
function nextUp(s) {
  const ids = active(s);
  for (let f = 0; f < s.nFrames; f++) {
    for (const p of ids) {
      const r = s.frames[p][f];
      if (!r || !frameDone(r, f === s.nFrames - 1)) return { p, f };
    }
  }
  return null;
}

function startTurn(s, now) {
  const up = nextUp(s);
  if (!up) return finish(s);
  s.turn = up.p;
  s.frameIdx = up.f;
  const r = s.frames[up.p][up.f];
  if (!r || !r.length) { s.pins = FULL(); s.ball = 1; }
  else s.ball = r.length + 1;
  s.phase = 'aim';
  s.deadline = now + s.rollMs;
  return s;
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  return s;
}

function bowl(s, playerId, m, now, auto) {
  const f = s.frameIdx;
  const last = f === s.nFrames - 1;
  const before = s.pins.slice();
  const sim = roll(before, m, { frames: true });
  const count = sim.down.length;
  if (!s.frames[playerId][f]) s.frames[playerId][f] = [];
  const r = s.frames[playerId][f];
  r.push(count);
  const pins = before.slice();
  for (const i of sim.down) pins[i] = false;
  // next rack for this player's frame
  let reset = false;
  if (last) {
    if (r.length === 1 && count === 10) reset = true;
    else if (r.length === 2 && (r[1] === 10 && r[0] === 10)) reset = true;
    else if (r.length === 2 && r[0] !== 10 && r[0] + r[1] === 10) reset = true;
  }
  s.pins = reset ? FULL() : pins;
  const standingBefore = before.filter(Boolean).length;
  const mark = count === standingBefore && count > 0 ? (r.length === 1 || (last && before.every(Boolean)) ? 'strike' : 'spare') : null;
  s.rollNo += 1;
  const animMs = Math.min(MAX_ANIM_MS, Math.round(sim.frames.length * sim.frameMs));
  s.lastRoll = {
    n: s.rollNo, by: playerId, frame: f, ball: r.length, move: { ...m }, auto: !!auto,
    before, down: sim.down, count, gutter: sim.gutter, mark,
    frames: sim.frames, frameMs: sim.frameMs, animMs,
  };
  s.phase = 'roll';
  s.deadline = now + animMs + PAUSE_MS;
  return s;
}

// After the roll has been watched: the same player's next ball, or the next player.
function afterRoll(s, now) {
  const p = s.lastRoll ? s.lastRoll.by : s.turn;
  const f = s.frameIdx;
  if (p && !s.left.includes(p) && !frameDone(s.frames[p][f], f === s.nFrames - 1)) {
    s.turn = p;
    s.ball = s.frames[p][f].length + 1;
    s.phase = 'aim';
    s.deadline = now + s.rollMs;
    return s;
  }
  return startTurn(s, now);
}

export function validateBowl(move) {
  if (!isObj(move)) return 'bad-move';
  const keys = Object.keys(move).sort().join(',');
  if (keys !== 'angle,hook,speed,type,x' || move.type !== 'bowl') return 'bad-move';
  for (const k of ['x', 'angle', 'hook', 'speed']) if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-move';
  if (Math.abs(move.x) > X_MAX + 1e-9) return 'bad-position';
  if (Math.abs(move.angle) > ANGLE_MAX + 1e-9) return 'bad-angle';
  if (Math.abs(move.hook) > 1 + 1e-9) return 'bad-hook';
  if (move.speed < 0 || move.speed > 1) return 'bad-speed';
  return null;
}

export const AUTO_ROLL = { x: 0, angle: 0, hook: 0, speed: 0.5 };

const rules = {
  id: 'bowling',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, now = 0 }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) throw new Error('bowling needs 1 to 4 distinct players');
    const s = {
      players: ids,
      left: [],
      nFrames: pickOpt(options, 'frames'),
      rollMs: pickOpt(options, 'rollTime') * 1000,
      frames: Object.fromEntries(ids.map((p) => [p, []])),
      turn: null,
      frameIdx: 0,
      ball: 1,
      pins: FULL(),
      phase: 'aim',
      deadline: null,
      rollNo: 0,
      lastRoll: null,
    };
    return startTurn(s, now);
  },

  // Nothing in bowling is hidden.
  view(state) {
    const totals = {}, running = {};
    for (const p of state.players) {
      totals[p] = totalOf(state.frames[p], state.nFrames);
      running[p] = frameTotals(state.frames[p], state.nFrames);
    }
    return {
      phase: state.phase,
      players: state.players.slice(),
      left: state.left.slice(),
      nFrames: state.nFrames,
      rollMs: state.rollMs,
      frames: clone(state.frames),
      running,
      totals,
      turn: state.turn,
      frame: state.frameIdx,
      ball: state.ball,
      pins: state.pins.slice(),
      deadline: state.deadline,
      rollNo: state.rollNo,
      lastRoll: state.lastRoll ? clone(state.lastRoll) : null,
      geo: { laneHalf: LANE_HALF, laneLen: LANE_LEN, oil: OIL_LEN, xMax: X_MAX, angleMax: ANGLE_MAX, pins: PINS.map((p) => p.slice()) },
    };
  },

  actors(state) {
    return state.phase === 'aim' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.left.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'aim') return 'not-ready';
    if (state.turn !== playerId) return 'not-your-turn';
    return validateBowl(move);
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = rules.validate(state, playerId, move);
    if (err) throw new Error(err);
    return bowl(clone(state), playerId, quantize(move), now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'roll') return afterRoll(s, now);
    if (s.phase === 'aim' && s.turn) return bowl(s, s.turn, quantize(AUTO_ROLL), now, true);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((p) => [p, totalOf(state.frames[p], state.nFrames)]));
    const live = active(state);
    if (!live.length) return { winners: [], draw: false, scores };
    const best = Math.max(...live.map((p) => scores[p]));
    const winners = live.filter((p) => scores[p] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const live = active(s);
    if (live.length === 0 || (live.length === 1 && s.players.length > 1)) return finish(s);
    if (live.every((p) => playerDone(s, p))) return finish(s);
    // Their turn (or their next ball after the roll being watched): move on to the next player.
    // While their roll is being watched nothing changes: afterRoll then skips them.
    if (s.turn === playerId && s.phase === 'aim') return startTurn(s, now);
    return s;
  },
};

export default rules;
export { roll, quantize, PINS };
