// Nine Men's Morris rules module. Pure, deterministic given rng and now.
// 24 points on three nested squares, numbered row by row on a 7x7 lattice (see POINTS).
// Board: array of 24 ints, 0 empty, 1 = players[0] (light, moves first), 2 = players[1] (dark).
// Moves: { type: 'place', to } while the mover still has pieces in hand,
//        { type: 'move', from, to } afterwards (adjacent point, or any empty point when flying),
//        { type: 'remove', at } right after closing a mill (state.pending === 'remove').

export const FORFEIT_TIMEOUTS = 3; // missed turns in a row before a player forfeits
export const QUIET_LIMIT = 50;     // moves in the moving phase without a capture => draw
export const REPEAT_LIMIT = 3;     // same position this many times => draw
export const PIECES = 9;

const OPTIONS = {
  flying: { values: [true, false], default: true },
  turnTime: { values: [30, 60], default: 30 },
};

// [row, col] of each point on the 7x7 lattice.
export const POINTS = [
  [0, 0], [0, 3], [0, 6],
  [1, 1], [1, 3], [1, 5],
  [2, 2], [2, 3], [2, 4],
  [3, 0], [3, 1], [3, 2], [3, 4], [3, 5], [3, 6],
  [4, 2], [4, 3], [4, 4],
  [5, 1], [5, 3], [5, 5],
  [6, 0], [6, 3], [6, 6],
];

export const MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];

export const ADJ = Array.from({ length: 24 }, () => []);
for (const [a, b, c] of MILLS) {
  ADJ[a].push(b); ADJ[b].push(a, c); ADJ[c].push(b);
}
for (const l of ADJ) l.sort((x, y) => x - y);

// Mills that run through each point.
export const MILLS_AT = Array.from({ length: 24 }, () => []);
for (const m of MILLS) for (const p of m) MILLS_AT[p].push(m);

const clone = (s) => JSON.parse(JSON.stringify(s));

export function inMill(board, p) {
  const v = board[p];
  if (!v) return false;
  for (const m of MILLS_AT[p]) if (board[m[0]] === v && board[m[1]] === v && board[m[2]] === v) return true;
  return false;
}

// Mills (as point triples) through `p` that are complete for the piece on p.
export function millsThrough(board, p) {
  const v = board[p];
  if (!v) return [];
  return MILLS_AT[p].filter((m) => board[m[0]] === v && board[m[1]] === v && board[m[2]] === v).map((m) => m.slice());
}

export function countOn(board, side) {
  let n = 0;
  for (let i = 0; i < 24; i++) if (board[i] === side) n++;
  return n;
}

// Opponent pieces that may be taken by `side`: any not in a mill, or all of them if every one is.
export function removable(board, side) {
  const opp = 3 - side;
  const all = [], free = [];
  for (let i = 0; i < 24; i++) if (board[i] === opp) { all.push(i); if (!inMill(board, i)) free.push(i); }
  return free.length ? free : all;
}

// ---- Compact engine (shared with the bot) ----
// pos = { b: number[24], hand: [_, h1, h2], side: 1|2, pending: bool, flying: bool }
// Action codes: place `to` = to; move = 24 + from * 24 + to; remove = 1000 + at.
export const A_MOVE = 24, A_REMOVE = 1000;

export function canFly(pos, side = pos.side) {
  return pos.flying && pos.hand[side] === 0 && countOn(pos.b, side) === 3;
}

export function legalActions(pos) {
  const b = pos.b, s = pos.side, out = [];
  if (pos.pending) {
    for (const p of removable(b, s)) out.push(A_REMOVE + p);
    return out;
  }
  if (pos.hand[s] > 0) {
    for (let i = 0; i < 24; i++) if (!b[i]) out.push(i);
    return out;
  }
  if (canFly(pos, s)) {
    for (let f = 0; f < 24; f++) if (b[f] === s) for (let t = 0; t < 24; t++) if (!b[t]) out.push(A_MOVE + f * 24 + t);
    return out;
  }
  for (let f = 0; f < 24; f++) if (b[f] === s) for (const t of ADJ[f]) if (!b[t]) out.push(A_MOVE + f * 24 + t);
  return out;
}

// Applies a legal action; returns a new pos. The same side keeps the turn while a removal is owed.
export function playAction(pos, a) {
  const b = pos.b.slice();
  const hand = pos.hand.slice();
  const s = pos.side;
  if (a >= A_REMOVE) {
    b[a - A_REMOVE] = 0;
    return { b, hand, side: 3 - s, pending: false, flying: pos.flying };
  }
  let to;
  if (a >= A_MOVE) {
    const f = ((a - A_MOVE) / 24) | 0;
    to = (a - A_MOVE) % 24;
    b[f] = 0;
  } else {
    to = a;
    hand[s] -= 1;
  }
  b[to] = s;
  if (inMill(b, to) && countOn(b, 3 - s) > 0) return { b, hand, side: s, pending: true, flying: pos.flying };
  return { b, hand, side: 3 - s, pending: false, flying: pos.flying };
}

// Winner side (1 or 2) once the side to move has lost, else 0. Only meaningful when !pending.
export function loser(pos) {
  if (pos.pending) return 0;
  const s = pos.side;
  if (pos.hand[s] + countOn(pos.b, s) < 3) return s;
  if (pos.hand[s] === 0 && legalActions(pos).length === 0) return s;
  return 0;
}

export function encodeAction(m) {
  if (m.type === 'place') return m.to;
  if (m.type === 'move') return A_MOVE + m.from * 24 + m.to;
  return A_REMOVE + m.at;
}
export function decodeAction(a) {
  if (a >= A_REMOVE) return { type: 'remove', at: a - A_REMOVE };
  if (a >= A_MOVE) return { type: 'move', from: ((a - A_MOVE) / 24) | 0, to: (a - A_MOVE) % 24 };
  return { type: 'place', to: a };
}

// ---- Room state ----
const sideOf = (state, id) => (state.players[0] === id ? 1 : 2);
const idOf = (state, side) => state.players[side - 1];
const posOf = (state) => ({ b: state.board, hand: [0, state.hand[0], state.hand[1]], side: sideOf(state, state.turn), pending: state.pending === 'remove', flying: state.options.flying });
export const positionKey = (board, side, phase) => board.join('') + side + phase;
const phaseTag = (state, side) => (state.pending ? 'r' : state.hand[side - 1] > 0 ? 'p' : 'm');

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (!o.values.includes(raw)) throw new Error(`bad-option-${name}`);
  return raw;
}

function end(state, winner, draw, reason) {
  state.phase = 'over';
  state.turn = null;
  state.pending = null;
  state.deadline = null;
  state.winner = winner;
  state.draw = draw;
  state.reason = reason;
  return state;
}

// Applies one validated action to a cloned state.
function commit(state, id, move, now, auto) {
  const side = sideOf(state, id);
  const pos = posOf(state);
  const wasMoving = state.hand[side - 1] === 0 && !state.pending;
  const next = playAction(pos, encodeAction(move));
  state.board = next.b;
  state.hand = [next.hand[1], next.hand[2]];
  state.moves += 1;
  if (!auto) state.timeouts[id] = 0;
  if (move.type === 'remove') {
    state.quiet = 0;
    state.history = {}; // fewer pieces now: no earlier position can come back
    state.captured[id] = (state.captured[id] || 0) + 1;
    state.lastMove = { by: id, type: 'remove', at: move.at, auto: !!auto };
  } else {
    if (wasMoving) state.quiet += 1;
    const mills = millsThrough(state.board, move.to);
    state.lastMove = { by: id, type: move.type, from: move.type === 'move' ? move.from : null, to: move.to, mills, fly: move.type === 'move' && !ADJ[move.from].includes(move.to), auto: !!auto };
  }
  state.pending = next.pending ? 'remove' : null;
  state.turn = idOf(state, next.side);
  state.deadline = now + state.options.turnTime * 1000;
  const lost = loser(next);
  if (lost) {
    const opp = 3 - lost;
    return end(state, idOf(state, opp), false, state.hand[lost - 1] + countOn(state.board, lost) < 3 ? 'pieces' : 'blocked');
  }
  if (!state.pending) {
    const key = positionKey(state.board, next.side, phaseTag(state, next.side));
    state.history[key] = (state.history[key] || 0) + 1;
    if (state.history[key] >= REPEAT_LIMIT) return end(state, null, true, 'repetition');
    if (state.quiet >= QUIET_LIMIT) return end(state, null, true, 'quiet');
  }
  return state;
}

function legalMoves(state) {
  return legalActions(posOf(state)).map(decodeAction);
}

const isInt = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23;
const KEYS = { place: ['to', 'type'], move: ['from', 'to', 'type'], remove: ['at', 'type'] };

const game = {
  id: 'morris',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { flying: pickOption('flying', options.flying), turnTime: pickOption('turnTime', options.turnTime) };
    const board = Array(24).fill(0);
    return {
      players: [p0, p1],
      options: opts,
      board,
      hand: [PIECES, PIECES],
      captured: { [p0]: 0, [p1]: 0 },
      phase: 'play',
      turn: p0,
      pending: null,
      moves: 0,
      quiet: 0,
      history: {},
      lastMove: null,
      deadline: now + opts.turnTime * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden. `legal` lists every action open to the player to move.
  view(state) {
    const play = state.phase === 'play';
    const [a, b] = state.players;
    const side = play ? sideOf(state, state.turn) : 0;
    const legal = play ? legalMoves(state) : [];
    const stage = !play ? 'over' : state.pending ? 'remove' : state.hand[side - 1] > 0 ? 'place' : canFly(posOf(state)) ? 'fly' : 'move';
    return {
      phase: state.phase,
      players: state.players.slice(),
      board: state.board.slice(),
      hand: { [a]: state.hand[0], [b]: state.hand[1] },
      onBoard: { [a]: countOn(state.board, 1), [b]: countOn(state.board, 2) },
      captured: { ...state.captured },
      turn: state.turn,
      pending: state.pending,
      stage,
      flying: state.options.flying,
      turnTime: state.options.turnTime,
      legal,
      moves: state.moves,
      quiet: state.quiet,
      quietLimit: QUIET_LIMIT,
      lastMove: state.lastMove ? { ...state.lastMove, mills: state.lastMove.mills ? state.lastMove.mills.map((m) => m.slice()) : undefined } : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      reason: state.reason,
      left: state.left,
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    if (typeof move.type !== 'string' || !Object.hasOwn(KEYS, move.type)) return 'bad-move';
    const keys = KEYS[move.type];
    const got = Object.keys(move).sort();
    if (got.length !== keys.length || got.some((k, i) => k !== keys[i])) return 'bad-move';
    for (const k of keys) if (k !== 'type' && !isInt(move[k])) return 'bad-point';
    const side = sideOf(state, playerId);
    const b = state.board;
    if (state.pending === 'remove') {
      if (move.type !== 'remove') return 'must-remove';
      if (b[move.at] !== 3 - side) return 'not-their-piece';
      if (!removable(b, side).includes(move.at)) return 'in-mill';
      return null;
    }
    if (move.type === 'remove') return 'no-mill';
    if (state.hand[side - 1] > 0) {
      if (move.type !== 'place') return 'must-place';
      if (b[move.to]) return 'point-taken';
      return null;
    }
    if (move.type !== 'move') return 'no-pieces-in-hand';
    if (b[move.from] !== side) return 'not-your-piece';
    if (b[move.to]) return 'point-taken';
    if (!ADJ[move.from].includes(move.to) && !canFly(posOf(state))) return 'not-adjacent';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const m = move.type === 'place' ? { type: 'place', to: move.to } : move.type === 'move' ? { type: 'move', from: move.from, to: move.to } : { type: 'remove', at: move.at };
    return commit(clone(state), playerId, m, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Time ran out: a random legal action is played (and the removal it earns, if any).
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    let s = clone(state);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) return end(s, s.players.find((p) => p !== id), false, 'timeout');
    const pickOne = () => {
      const moves = legalMoves(s);
      const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
      return moves[Math.floor(r * moves.length)];
    };
    s = commit(s, id, pickOne(), now, true);
    if (s.phase === 'play' && s.pending && s.turn === id) s = commit(s, id, pickOne(), now, true);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const [a, b] = state.players;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: {
        [a]: state.hand[0] + countOn(state.board, 1),
        [b]: state.hand[1] + countOn(state.board, 2),
      },
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return end(s, s.players.find((p) => p !== playerId), false, 'left');
  },
};

export default game;
