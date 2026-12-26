// Pool (8-ball) rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract and physics.js for the table model.
//
// Rules (two players, a common 8-ball rule set, simplified where noted):
// - The break is played from behind the head string. A legal break pockets a ball or drives at
//   least four object balls to a cushion; otherwise it is a foul. The 8 on the break is spotted.
// - The table is open after the break. The first ball legally pocketed after that decides the
//   groups: solids (1-7) or stripes (9-15).
// - Pocket a ball of your group (any ball but the 8 on an open table) and you shoot again.
// - Fouls give the other player the cue ball in hand anywhere on the table: the cue ball pocketed,
//   no ball hit, the wrong ball hit first (the 8 first on an open table, or the other group),
//   or no ball pocketed and no ball reaching a cushion after the first contact.
// - With your group cleared you shoot the 8 and must call its pocket. The 8 in the called pocket
//   on a legal shot wins the frame. The 8 in any other pocket, the 8 together with a foul, or the
//   8 before your group is cleared loses it.
// - If your shot time runs out it counts as a foul. Three time-outs in a row lose the match.

import { simulate, rackBalls, freeSpot, placementOk, POCKETS, R, W, H, HEAD_X, FOOT, N } from './physics.js';

export const BETWEEN_MS = 3500;
export const MAX_ANIM_MS = 10000;
const OPTIONS = {
  frames: { values: [1, 3], default: 1 },
  shotTime: { values: [30, 45, 60], default: 45 },
  guide: { values: ['long', 'short'], default: 'long' },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : String(raw);
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const q = (v, step) => Math.round(v / step) * step;
export const quant = (m) => ({
  angle: Math.round(q(((m.angle % 360) + 360) % 360, 0.01) * 100) / 100,
  power: Math.round(q(m.power, 0.005) * 1000) / 1000,
  spin: Math.round(q(m.spin || 0, 0.05) * 100) / 100,
  cue: m.cue ? [Math.round(m.cue[0] * 10000) / 10000, Math.round(m.cue[1] * 10000) / 10000] : null,
  call: typeof m.call === 'number' ? m.call : null,
});

export const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
export const STRIPES = [9, 10, 11, 12, 13, 14, 15];
export const groupOf = (n) => (n >= 1 && n <= 7 ? 'solid' : n >= 9 && n <= 15 ? 'stripe' : n === 8 ? 'eight' : null);
const seatOf = (state, id) => state.players.indexOf(id);
const other = (state, id) => state.players.find((p) => p !== id);
const winsNeeded = (state) => (state.options.frames === 3 ? 2 : 1);
const left = (balls, group) => (group === 'solid' ? SOLIDS : STRIPES).filter((n) => !balls[n].p).length;

// Is this player shooting at the 8 (group assigned and cleared)?
export function onEight(state, id) {
  const g = state.groups[id];
  return !!g && left(state.balls, g) === 0;
}

function startFrame(state, n, now, rng) {
  state.frameNo = n;
  state.balls = rackBalls(rng);
  state.groups = { [state.players[0]]: null, [state.players[1]]: null };
  state.turn = state.players[(n - 1) % 2];
  state.phase = 'play';
  state.breakShot = true;
  state.ballInHand = true;
  state.kitchen = true;
  state.shotNo = 0;
  state.lastShot = null;
  state.frameWinner = null;
  state.deadline = now + state.options.shotTime * 1000;
  return state;
}

function finishMatch(state, winner) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.winner = winner;
  return state;
}

function endFrame(state, winner, now, animMs, why) {
  state.frameWinner = winner;
  state.wins[winner] += 1;
  state.history.push({ frame: state.frameNo, winner, why });
  if (state.wins[winner] >= winsNeeded(state)) return finishMatch(state, winner);
  state.phase = 'between';
  state.turn = null;
  state.deadline = now + animMs + BETWEEN_MS;
  return state;
}

// Pass the turn after a foul: the other player gets the cue ball in hand anywhere.
function foulPass(state, by, now, animMs) {
  const nx = other(state, by);
  state.turn = nx;
  state.ballInHand = true;
  state.kitchen = false;
  state.deadline = now + animMs + state.options.shotTime * 1000;
  return state;
}

// Run a validated, quantized shot and apply the rules.
function shoot(state, playerId, m, now, withFrames = false) {
  const balls = state.balls;
  if (m.cue) { balls[0].x = m.cue[0]; balls[0].y = m.cue[1]; balls[0].p = false; }
  const start = balls.map((b) => (b.p ? null : [b.x, b.y]));
  const wasOnEight = onEight(state, playerId);
  const myGroup = state.groups[playerId];
  const isBreak = state.breakShot;
  const sim = simulate(balls, m.angle, m.power, m.spin, { frames: withFrames, breakShot: isBreak });
  for (let i = 0; i < N; i++) {
    const p = sim.pos[i];
    if (p) { balls[i].x = p[0]; balls[i].y = p[1]; }
    else if (!balls[i].p) { balls[i].p = true; balls[i].x = null; balls[i].y = null; }
  }
  const potted = sim.pocketed.filter((e) => e.i !== 0);
  const scratch = sim.pocketed.some((e) => e.i === 0);
  const eightIn = potted.find((e) => e.i === 8) || null;
  const events = [];

  // Fouls.
  let foul = null;
  if (scratch) foul = 'scratch';
  else if (sim.firstHit < 0) foul = 'no-hit';
  else if (!isBreak) {
    const fh = groupOf(sim.firstHit);
    if (!myGroup) { if (fh === 'eight') foul = 'wrong-first'; }
    else if (wasOnEight) { if (fh !== 'eight') foul = 'wrong-first'; }
    else if (fh !== myGroup) foul = 'wrong-first';
    if (!foul && potted.length === 0 && !sim.railAfter) foul = 'no-rail';
  } else if (potted.length === 0 && sim.railBalls.length < 4) foul = 'bad-break';

  state.shotNo += 1;
  state.moves += 1;
  if (foul) state.fouls[playerId] += 1;
  state.timeoutsInRow[playerId] = 0;
  const animMs = Math.min(MAX_ANIM_MS, Math.round(sim.steps * 1000 / 240) + 300);
  state.lastShot = {
    n: state.moves, by: playerId, angle: m.angle, power: m.power, spin: m.spin,
    call: wasOnEight ? m.call : null, start, potted: potted.map((e) => ({ i: e.i, pocket: e.pocket })),
    scratch, foul, firstHit: sim.firstHit, events, animMs, timeout: false, breakShot: isBreak,
  };
  if (withFrames) { state.lastShot.frames = sim.frames; state.lastShot.frameMs = sim.frameMs; }
  state.breakShot = false;
  state.kitchen = false;
  state.ballInHand = false;

  // The 8.
  if (eightIn) {
    if (isBreak) {
      const [x, y] = freeSpot(balls, FOOT[0], FOOT[1], 8);
      balls[8] = { x, y, p: false };
      events.push({ type: 'spot8' });
    } else {
      const ok = wasOnEight && !foul && eightIn.pocket === m.call;
      const why = ok ? 'eight' : !wasOnEight ? 'eight-early' : foul ? 'eight-foul' : 'eight-wrong-pocket';
      events.push({ type: ok ? 'eight-in' : 'eight-lost', why });
      if (scratch) { const [x, y] = freeSpot(balls, 0.42, 0.5, 0); balls[0] = { x, y, p: false }; }
      return endFrame(state, ok ? playerId : other(state, playerId), now, animMs, why);
    }
  }

  // Bring a pocketed cue ball back for the ball in hand (placed by the next player).
  if (scratch) { const [x, y] = freeSpot(balls, 0.42, 0.5, 0); balls[0] = { x, y, p: false }; }

  // Groups on an open table: the first ball legally pocketed after the break decides.
  if (!myGroup && !isBreak && !foul) {
    const first = potted.find((e) => e.i !== 8);
    if (first) {
      const g = groupOf(first.i);
      state.groups[playerId] = g;
      state.groups[other(state, playerId)] = g === 'solid' ? 'stripe' : 'solid';
      events.push({ type: 'groups', by: playerId, group: g });
    }
  }

  if (foul) {
    events.push({ type: 'foul', by: playerId, why: foul });
    return foulPass(state, playerId, now, animMs);
  }
  const g = state.groups[playerId];
  const keep = isBreak || !g ? potted.some((e) => e.i !== 8) : potted.some((e) => groupOf(e.i) === g);
  state.turn = keep ? playerId : other(state, playerId);
  state.deadline = now + animMs + state.options.shotTime * 1000;
  return state;
}

const MOVE_KEYS = new Set(['type', 'angle', 'power', 'spin', 'cue', 'call']);
export function validateShot(state, playerId, move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
  for (const k of Object.keys(move)) if (!MOVE_KEYS.has(k)) return 'bad-move';
  if (move.type !== 'shoot') return 'bad-move';
  for (const k of ['angle', 'power']) if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-move';
  if (move.spin !== undefined && (typeof move.spin !== 'number' || !Number.isFinite(move.spin))) return 'bad-move';
  if (move.angle < -360 || move.angle > 720) return 'bad-angle';
  if (move.power < 0.02 || move.power > 1) return 'bad-power';
  if ((move.spin || 0) < -1 || (move.spin || 0) > 1) return 'bad-spin';
  if (state.ballInHand) {
    const c = move.cue;
    if (!Array.isArray(c) || c.length !== 2 || typeof c[0] !== 'number' || typeof c[1] !== 'number') return 'place-cue';
    const m = quant(move);
    if (!placementOk(state.balls, m.cue[0], m.cue[1], state.kitchen)) return state.kitchen ? 'bad-kitchen' : 'bad-cue-spot';
  } else if (move.cue !== undefined && move.cue !== null) return 'no-ball-in-hand';
  if (onEight(state, playerId)) {
    if (!Number.isInteger(move.call) || move.call < 0 || move.call > 5) return 'call-pocket';
  } else if (move.call !== undefined && move.call !== null) return 'no-call-needed';
  return null;
}

const game = {
  id: 'pool',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { frames: pickOption('frames', options.frames), shotTime: pickOption('shotTime', options.shotTime), guide: pickOption('guide', options.guide) };
    const state = {
      players: [p0, p1],
      options: opts,
      wins: { [p0]: 0, [p1]: 0 },
      fouls: { [p0]: 0, [p1]: 0 },
      timeoutsInRow: { [p0]: 0, [p1]: 0 },
      history: [],
      moves: 0,
      winner: null,
      left: null,
    };
    return startFrame(state, 1, now, rng);
  },

  view(state) {
    // Nothing is hidden in pool.
    const [p0, p1] = state.players;
    return {
      phase: state.phase,
      players: state.players.slice(),
      balls: state.balls.map((b) => (b.p ? { p: true } : { x: b.x, y: b.y })),
      groups: { ...state.groups },
      left: { [p0]: state.groups[p0] ? left(state.balls, state.groups[p0]) : null, [p1]: state.groups[p1] ? left(state.balls, state.groups[p1]) : null },
      onEight: { [p0]: onEight(state, p0), [p1]: onEight(state, p1) },
      turn: state.turn,
      ballInHand: state.ballInHand,
      kitchen: state.kitchen,
      breakShot: state.breakShot,
      frameNo: state.frameNo,
      wins: { ...state.wins },
      winsNeeded: winsNeeded(state),
      options: { ...state.options },
      shotNo: state.shotNo,
      lastShot: state.lastShot ? clone(state.lastShot) : null,
      fouls: { ...state.fouls },
      frameWinner: state.frameWinner,
      deadline: state.deadline,
      winner: state.winner,
      leftBy: state.left,
      history: state.history.map((h) => ({ ...h })),
      geo: { w: W, h: H, r: R, headX: HEAD_X, foot: FOOT.slice(), pockets: POCKETS.map((p) => p.slice()) },
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'play') return 'frame-over';
    if (state.turn !== playerId) return 'not-your-turn';
    return validateShot(state, playerId, move);
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return shoot(clone(state), playerId, quant(move), now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startFrame(s, s.frameNo + 1, now, rng);
    // Time ran out: a foul. Three in a row lose the match.
    const who = s.turn;
    s.timeoutsInRow[who] = (s.timeoutsInRow[who] || 0) + 1;
    s.fouls[who] += 1;
    s.moves += 1;
    s.lastShot = { n: s.moves, by: who, timeout: true, foul: 'timeout', start: null, potted: [], events: [{ type: 'foul', by: who, why: 'timeout' }], animMs: 0 };
    if (s.timeoutsInRow[who] >= 3) {
      s.history.push({ frame: s.frameNo, winner: other(s, who), why: 'timeouts' });
      return finishMatch(s, other(s, who));
    }
    const wasBreak = s.breakShot;
    s.breakShot = wasBreak; // the break is still to be played
    foulPass(s, who, now, 0);
    if (wasBreak) s.kitchen = true;
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: state.winner ? [state.winner] : [], draw: false, scores: { ...state.wins } };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return finishMatch(s, other(s, playerId));
  },
};

export default game;

// Resolve a shot without touching the given state (the bot looks ahead with this).
export function resolveShot(state, playerId, move) {
  return shoot(clone(state), playerId, quant(move), 0);
}
// The same shot with animation frames (tests and tools).
export function resolveShotFrames(state, playerId, move) {
  return shoot(clone(state), playerId, quant(move), 0, true);
}
