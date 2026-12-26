// Hex rules module. Pure, deterministic given rng and now.
// A rhombus of n x n hexagons (n = 9 or 11). Cell index = row * n + col, row 0 at the top.
// Each cell touches six others: (r, c-1) (r, c+1) (r-1, c) (r-1, c+1) (r+1, c) (r+1, c-1).
// Red (1) moves first and joins the top and bottom edges; blue (2) joins the left and right edges.
// A full board always has exactly one winner, so there are no draws.
// Moves: { type: 'place', cell }, and { type: 'swap' } for blue's first turn when the swap rule is on:
// blue takes over red's first stone and colour, and the other player carries on as blue.

export const FORFEIT_TIMEOUTS = 3;
export const RED = 1, BLUE = 2;

const OPTIONS = {
  size: { values: [9, 11], default: 9 },
  swap: { values: [true, false], default: true },
  turnTime: { values: [30, 60], default: 30 },
};

const NB_CACHE = {};
// Neighbour lists for an n x n board.
export function neighbours(n) {
  if (NB_CACHE[n]) return NB_CACHE[n];
  const out = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const l = [];
    for (const [dr, dc] of [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0]]) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) l.push(rr * n + cc);
    }
    out.push(l);
  }
  NB_CACHE[n] = out;
  return out;
}

const onStart = (side, n, i) => (side === RED ? i < n : i % n === 0);
const onEnd = (side, n, i) => (side === RED ? i >= n * (n - 1) : i % n === n - 1);

// True when `side` joins its two edges on board b.
export function connected(b, n, side) {
  const nb = neighbours(n);
  const seen = new Uint8Array(n * n);
  const stack = [];
  for (let k = 0; k < n; k++) {
    const i = side === RED ? k : k * n;
    if (b[i] === side) { seen[i] = 1; stack.push(i); }
  }
  while (stack.length) {
    const i = stack.pop();
    if (onEnd(side, n, i)) return true;
    for (const j of nb[i]) if (!seen[j] && b[j] === side) { seen[j] = 1; stack.push(j); }
  }
  return false;
}

// The shortest chain of `side` stones that joins its edges (for highlighting), or [].
export function winningPath(b, n, side) {
  const nb = neighbours(n);
  const prev = new Int32Array(n * n).fill(-2);
  const queue = [];
  for (let k = 0; k < n; k++) {
    const i = side === RED ? k : k * n;
    if (b[i] === side) { prev[i] = -1; queue.push(i); }
  }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    if (onEnd(side, n, i)) {
      const path = [];
      for (let k = i; k !== -1; k = prev[k]) path.push(k);
      return path.reverse();
    }
    for (const j of nb[i]) if (prev[j] === -2 && b[j] === side) { prev[j] = i; queue.push(j); }
  }
  return [];
}

const clone = (s) => JSON.parse(JSON.stringify(s));

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (!o.values.includes(raw)) throw new Error(`bad-option-${name}`);
  return raw;
}

const colorOf = (state, id) => (state.red === id ? RED : BLUE);
const canSwap = (state) => state.options.swap && state.phase === 'play' && state.moves === 1 && !state.swapped && state.turn === state.blue;

function end(state, winner, reason) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.winner = winner;
  state.reason = reason;
  return state;
}

function commit(state, id, move, now, auto) {
  if (!auto) state.timeouts[id] = 0;
  state.moves += 1;
  if (move.type === 'swap') {
    const red = state.blue;
    state.blue = state.red;
    state.red = red;
    state.swapped = true;
    state.lastMove = { by: id, type: 'swap', cell: state.board.findIndex((v) => v), auto: !!auto };
    state.turn = state.blue;
  } else {
    const side = colorOf(state, id);
    state.board[move.cell] = side;
    state.lastMove = { by: id, type: 'place', cell: move.cell, color: side, auto: !!auto };
    if (connected(state.board, state.options.size, side)) {
      state.path = winningPath(state.board, state.options.size, side);
      return end(state, id, 'connected');
    }
    state.turn = side === RED ? state.blue : state.red;
  }
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

const game = {
  id: 'hex',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options?.[k]);
    const [red, blue] = Number(rng()) < 0.5 ? [p0, p1] : [p1, p0];
    return {
      players: [p0, p1],
      red,
      blue,
      options: opts,
      board: Array(opts.size * opts.size).fill(0),
      phase: 'play',
      turn: red,
      moves: 0,
      swapped: false,
      lastMove: null,
      path: null,
      deadline: now + opts.turnTime * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden.
  view(state) {
    return {
      phase: state.phase,
      players: state.players.slice(),
      red: state.red,
      blue: state.blue,
      size: state.options.size,
      swapRule: state.options.swap,
      turnTime: state.options.turnTime,
      board: state.board.slice(),
      turn: state.turn,
      canSwap: canSwap(state),
      swapped: state.swapped,
      moves: state.moves,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      path: state.path ? state.path.slice() : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: false,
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
    const keys = Object.keys(move).sort();
    if (move.type === 'swap') {
      if (keys.length !== 1) return 'bad-move';
      return canSwap(state) ? null : 'no-swap';
    }
    if (move.type !== 'place' || keys.length !== 2 || keys[0] !== 'cell' || keys[1] !== 'type') return 'bad-move';
    const n = state.options.size;
    if (typeof move.cell !== 'number' || !Number.isInteger(move.cell) || move.cell < 0 || move.cell >= n * n) return 'bad-cell';
    if (state.board[move.cell]) return 'cell-taken';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return commit(clone(state), playerId, move.type === 'swap' ? { type: 'swap' } : { type: 'place', cell: move.cell }, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Time ran out: a stone goes on a random empty cell. Three in a row forfeit the game.
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) return end(s, s.players.find((p) => p !== id), 'timeout');
    const empty = [];
    s.board.forEach((v, i) => { if (!v) empty.push(i); });
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    return commit(s, id, { type: 'place', cell: empty[Math.floor(r * empty.length)] }, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const [a, b] = state.players;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: false,
      scores: { [a]: state.winner === a ? 1 : 0, [b]: state.winner === b ? 1 : 0 },
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return end(s, s.players.find((p) => p !== playerId), 'left');
  },
};

export default game;
