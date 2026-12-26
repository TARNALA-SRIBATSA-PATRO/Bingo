// Reversi (8x8) rules module. Pure, deterministic given rng and now.
// Board: array of 64 ints, index = row * 8 + col. 0 empty, 1 = players[0] (moves first), 2 = players[1].
// Move: { cell }. A player with no legal move passes automatically; the game ends when neither can move.

export const FORFEIT_TIMEOUTS = 3;
const OPTIONS = { turnTime: { values: [30, 60], default: 30 } };
const clone = (s) => JSON.parse(JSON.stringify(s));
const D8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

export function initialBoard() {
  const b = Array(64).fill(0);
  b[27] = 2; b[36] = 2; b[28] = 1; b[35] = 1;
  return b;
}

// Cells flipped if `disc` is placed on `cell` (empty array when the move is not legal).
export function flipsFor(board, cell, disc) {
  if (board[cell] !== 0) return [];
  const r0 = cell >> 3, c0 = cell & 7, opp = 3 - disc;
  const out = [];
  for (const [dr, dc] of D8) {
    let r = r0 + dr, c = c0 + dc;
    const run = [];
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === opp) { run.push(r * 8 + c); r += dr; c += dc; }
    if (run.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === disc) for (const q of run) out.push(q);
  }
  return out;
}

export function legalCells(board, disc) {
  const out = [];
  for (let i = 0; i < 64; i++) if (board[i] === 0 && flipsFor(board, i, disc).length) out.push(i);
  return out;
}

export function playOn(board, cell, disc) {
  const b = board.slice();
  for (const q of flipsFor(board, cell, disc)) b[q] = disc;
  b[cell] = disc;
  return b;
}

export function countDiscs(board) {
  let a = 0, b = 0;
  for (const v of board) { if (v === 1) a++; else if (v === 2) b++; }
  return { 1: a, 2: b };
}

const discOf = (s, id) => (s.players[0] === id ? 1 : 2);
const idOf = (s, d) => s.players[d - 1];

function finish(state, reason) {
  const c = countDiscs(state.board);
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.reason = reason;
  if (c[1] === c[2]) { state.winner = null; state.draw = true; }
  else { state.winner = c[1] > c[2] ? state.players[0] : state.players[1]; state.draw = false; }
  return state;
}

function place(state, id, cell, now, auto) {
  const disc = discOf(state, id);
  const flips = flipsFor(state.board, cell, disc);
  state.board = playOn(state.board, cell, disc);
  state.moves += 1;
  state.lastMove = { by: id, cell, flips, auto: !!auto };
  state.passed = null;
  if (!auto) state.timeouts[id] = 0;
  const opp = 3 - disc;
  if (legalCells(state.board, opp).length) {
    state.turn = idOf(state, opp);
  } else if (legalCells(state.board, disc).length) {
    state.turn = id; // opponent passes
    state.passed = idOf(state, opp);
  } else {
    return finish(state, 'full');
  }
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

const game = {
  id: 'reversi',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const t = options.turnTime === undefined || options.turnTime === null ? OPTIONS.turnTime.default : options.turnTime;
    if (!OPTIONS.turnTime.values.includes(t)) throw new Error('bad-option-turnTime');
    return {
      players: [p0, p1],
      options: { turnTime: t },
      board: initialBoard(),
      phase: 'play',
      turn: p0,
      moves: 0,
      passed: null,
      lastMove: null,
      deadline: now + t * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden. `legal` lists the cells the player to move may take (hints), `flips` per cell.
  view(state) {
    const play = state.phase === 'play';
    const disc = play ? discOf(state, state.turn) : 0;
    const legal = play ? legalCells(state.board, disc) : [];
    const c = countDiscs(state.board);
    return {
      phase: state.phase,
      players: state.players.slice(),
      board: state.board.slice(),
      turn: state.turn,
      turnTime: state.options.turnTime,
      legal,
      counts: { [state.players[0]]: c[1], [state.players[1]]: c[2] },
      moves: state.moves,
      passed: state.passed,
      lastMove: state.lastMove ? { ...state.lastMove, flips: state.lastMove.flips.slice() } : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      reason: state.reason,
      left: state.left,
    };
  },

  actors(state) { return state.phase === 'play' && state.turn ? [state.turn] : []; },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 1 || keys[0] !== 'cell') return 'bad-move';
    const { cell } = move;
    if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell > 63) return 'bad-cell';
    if (state.board[cell] !== 0) return 'cell-taken';
    if (!flipsFor(state.board, cell, discOf(state, playerId)).length) return 'no-flips';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return place(clone(state), playerId, move.cell, now, false);
  },

  deadline(state) { return state.phase === 'over' ? null : state.deadline; },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) {
      s.phase = 'over'; s.turn = null; s.deadline = null; s.reason = 'timeout';
      s.winner = s.players.find((p) => p !== id); s.draw = false;
      return s;
    }
    const cells = legalCells(s.board, discOf(s, id));
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    return place(s, id, cells[Math.floor(r * cells.length)], now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const c = countDiscs(state.board);
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: { [state.players[0]]: c[1], [state.players[1]]: c[2] },
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId; s.phase = 'over'; s.turn = null; s.deadline = null; s.reason = 'left';
    s.winner = s.players.find((p) => p !== playerId); s.draw = false;
    return s;
  },
};

export default game;
