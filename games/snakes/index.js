// Snakes and Ladders rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// 10x10 board, cells 1..100 numbered boustrophedon from the bottom-left. Tokens start off the
// board at 0. A turn is one move { type: 'roll' }; the die value always comes from ctx.rng inside
// apply / onDeadline, never from the client. The first player to reach 100 wins.

// Fixed maps, drawn for this app. Each entry is [from, to]: snakes go down, ladders go up.
// Invariants (checked by the tests): nothing starts or ends on 1 or 100, no two entries share a
// start, and no entry ends on another entry's start (no chains).
export const LAYOUTS = {
  classic: {
    ladders: [[4, 25], [13, 46], [33, 49], [42, 63], [50, 69], [62, 81], [74, 92]],
    snakes: [[27, 5], [40, 3], [43, 18], [54, 31], [66, 45], [76, 58], [89, 53], [99, 41]],
  },
  // More and longer snakes, a few ladders.
  wild: {
    ladders: [[3, 22], [11, 35], [20, 59], [36, 57], [47, 68], [60, 83], [71, 91]],
    snakes: [[98, 7], [95, 56], [92, 51], [87, 24], [82, 42], [64, 19], [55, 16], [49, 12], [38, 2], [31, 9], [26, 4]],
  },
};

export const FINISH = 100;
// Extra time added to a deadline so the next player's clock starts after the token animation.
export const ANIM_GRACE_MS = 1500;

const OPTIONS = {
  layout: { values: ['classic', 'wild'], default: 'classic' },
  exactFinish: { values: [true, false], default: true },
  sixBonus: { values: [true, false], default: true },
  turnTime: { values: [10, 20], default: 10 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  let v = raw;
  if (typeof o.default === 'number') v = Number(raw);
  if (typeof o.default === 'boolean' && (raw === 'true' || raw === 'false')) v = raw === 'true';
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

// Map of start cell -> { to, kind } for a layout.
export function jumpsOf(layout) {
  const L = LAYOUTS[layout];
  const out = {};
  for (const [f, t] of L.ladders) out[f] = { to: t, kind: 'ladder' };
  for (const [f, t] of L.snakes) out[f] = { to: t, kind: 'snake' };
  return out;
}

// Board cell -> { row, col } with row 0 at the top (screen order), col 0 at the left.
export function cellPos(n) {
  const i = n - 1;
  const rowFromBottom = Math.floor(i / 10);
  const k = i % 10;
  const col = rowFromBottom % 2 === 0 ? k : 9 - k;
  return { row: 9 - rowFromBottom, col };
}

function dieFrom(rng) {
  if (typeof rng !== 'function') throw new Error('no-rng');
  const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
  return 1 + Math.floor(r * 6);
}

const activePlayers = (s) => s.players.filter((p) => !s.left.includes(p));

function nextAfter(s, pid) {
  const n = s.players.length;
  let i = s.players.indexOf(pid);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (!s.left.includes(s.players[i])) return s.players[i];
  }
  return null;
}

function endWith(s, winner) {
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  s.winner = winner;
  return s;
}

function passTurn(s, pid, now) {
  s.sixes = 0;
  s.turn = nextAfter(s, pid);
  s.deadline = now + s.options.turnTime * 1000 + ANIM_GRACE_MS;
  return s;
}

// Roll for `pid` (already validated) and resolve the whole turn.
function roll(state, pid, rng, now, auto) {
  const s = clone(state);
  const die = dieFrom(rng);
  const from = s.positions[pid];
  s.seq += 1;
  s.lastRoll = die;
  const lm = { seq: s.seq, by: pid, roll: die, from, to: from, steps: [], jump: null, blocked: false, extra: false, lostTurn: false, auto: !!auto };
  s.lastMove = lm;
  if (auto) s.timeouts[pid] = (s.timeouts[pid] || 0) + 1;

  const six = die === 6 && s.options.sixBonus;
  if (six) s.sixes += 1;
  if (six && s.sixes >= 3) {
    // Third six in a row: the turn is lost and the token stays where it is.
    lm.lostTurn = true;
    return passTurn(s, pid, now);
  }

  let target = from + die;
  if (target > FINISH) {
    if (s.options.exactFinish) { lm.blocked = true; target = from; } else target = FINISH;
  }
  for (let c = from + 1; c <= target; c++) lm.steps.push(c);
  let end = target;
  const j = s.jumps[target];
  if (target !== from && j) { lm.jump = { from: target, to: j.to, kind: j.kind }; end = j.to; }
  lm.to = end;
  s.positions[pid] = end;
  const st = s.stats?.[pid];
  if (st) { st.rolls += 1; if (lm.jump?.kind === 'ladder') st.ladders += 1; else if (lm.jump) st.snakes += 1; }

  if (end === FINISH) return endWith(s, pid);
  if (six) {
    lm.extra = true;
    s.deadline = now + s.options.turnTime * 1000 + ANIM_GRACE_MS;
    return s;
  }
  return passTurn(s, pid, now);
}

const game = {
  id: 'snakes',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options[k]);
    const positions = {};
    const timeouts = {};
    const stats = {};
    for (const p of ids) { positions[p] = 0; timeouts[p] = 0; stats[p] = { rolls: 0, ladders: 0, snakes: 0 }; }
    return {
      players: ids,
      options: opts,
      jumps: jumpsOf(opts.layout),
      positions,
      timeouts,
      turn: ids[0],
      sixes: 0,
      seq: 0,
      lastRoll: null,
      lastMove: null,
      phase: 'play',
      deadline: now + opts.turnTime * 1000,
      winner: null,
      left: [],
      stats,
    };
  },

  view(state) {
    // Nothing is hidden: every seat and spectators get the same view.
    const L = LAYOUTS[state.options.layout];
    return {
      phase: state.phase,
      players: state.players.slice(),
      positions: { ...state.positions },
      turn: state.turn,
      deadline: state.deadline,
      turnTime: state.options.turnTime,
      layout: state.options.layout,
      exactFinish: state.options.exactFinish,
      sixBonus: state.options.sixBonus,
      snakes: L.snakes.map((x) => x.slice()),
      ladders: L.ladders.map((x) => x.slice()),
      sixes: state.sixes,
      lastRoll: state.lastRoll,
      lastMove: state.lastMove ? { ...state.lastMove, steps: state.lastMove.steps.slice(), jump: state.lastMove.jump ? { ...state.lastMove.jump } : null } : null,
      seq: state.seq,
      winner: state.winner,
      left: state.left.slice(),
      // Per player counts for the end screen.
      stats: state.stats ? JSON.parse(JSON.stringify(state.stats)) : null,
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.left.includes(playerId)) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 1 || keys[0] !== 'type' || move.type !== 'roll') return 'bad-move';
    return null;
  },

  apply(state, playerId, move, { rng, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return roll(state, playerId, rng, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Turn timeout: the engine rolls for the player who ran out of time.
  onDeadline(state, { rng, now = 0 } = {}) {
    if (state.phase === 'over' || !state.turn) return state;
    return roll(state, state.turn, rng, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: state.winner ? [state.winner] : [], draw: false, scores: { ...state.positions } };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const rest = activePlayers(s);
    if (rest.length <= 1) return endWith(s, rest[0] || null);
    if (s.turn === playerId) passTurn(s, playerId, now);
    return s;
  },
};

export default game;
