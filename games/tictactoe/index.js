// Tic Tac Toe rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.

export const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const ROUND_PAUSE_MS = 2200;
export const FORFEIT_TIMEOUTS = 3; // missed turns in a row before a player loses the match

const OPTIONS = {
  rounds: { values: [1, 3, 5], default: 3 },
  turnTime: { values: [15, 30, 60], default: 30 },
};

// Returns { mark, line } for a won board, 'draw' for a full board, or null while play goes on.
export function boardOutcome(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line };
  }
  return board.every(Boolean) ? 'draw' : null;
}

export function emptyCells(board) {
  const out = [];
  for (let i = 0; i < 9; i++) if (!board[i]) out.push(i);
  return out;
}

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

// Start round r: the first player alternates and always plays X.
function startRound(state, round, now) {
  const starter = state.players[(round - 1) % 2];
  const other = state.players[round % 2];
  state.round = round;
  state.board = Array(9).fill(null);
  state.marks = { [starter]: 'X', [other]: 'O' };
  state.turn = starter;
  state.winLine = null;
  state.roundWinner = null;
  state.lastMove = null;
  state.phase = 'play';
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

function clinched(state) {
  const [a, b] = state.players;
  const left = state.options.rounds - state.roundsPlayed;
  return Math.abs(state.scores[a] - state.scores[b]) > left;
}

function finishMatch(state) {
  const [a, b] = state.players;
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  if (state.scores[a] === state.scores[b]) { state.winner = null; state.draw = true; }
  else { state.winner = state.scores[a] > state.scores[b] ? a : b; state.draw = false; }
  return state;
}

// Place a mark (already validated) and resolve the round if it ended.
function place(state, playerId, cell, now, auto) {
  state.board[cell] = state.marks[playerId];
  state.lastMove = { cell, by: playerId, auto: !!auto };
  state.moves += 1;
  if (!auto) state.timeouts[playerId] = 0;
  const out = boardOutcome(state.board);
  if (!out) {
    state.turn = state.players.find((p) => p !== playerId);
    state.deadline = now + state.options.turnTime * 1000;
    return state;
  }
  state.roundsPlayed += 1;
  if (out === 'draw') {
    state.roundWinner = null;
  } else {
    state.winLine = out.line;
    state.roundWinner = playerId;
    state.scores[playerId] += 1;
  }
  state.history.push({ round: state.round, winner: state.roundWinner });
  state.turn = null;
  if (state.roundsPlayed >= state.options.rounds || clinched(state)) {
    // Keep the finished board (and its line) visible; the match is over.
    return finishMatch(state);
  }
  state.phase = 'between';
  state.deadline = now + ROUND_PAUSE_MS;
  return state;
}

const game = {
  id: 'tictactoe',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { rounds: pickOption('rounds', options.rounds), turnTime: pickOption('turnTime', options.turnTime) };
    const state = {
      players: [p0, p1],
      options: opts,
      scores: { [p0]: 0, [p1]: 0 },
      roundsPlayed: 0,
      history: [],
      moves: 0,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      left: null,
    };
    return startRound(state, 1, now);
  },

  view(state) {
    // Nothing is hidden in tic tac toe; every seat and spectators see the same view.
    return {
      phase: state.phase,
      players: state.players.slice(),
      board: state.board.slice(),
      marks: { ...state.marks },
      turn: state.turn,
      round: state.round,
      rounds: state.options.rounds,
      turnTime: state.options.turnTime,
      scores: { ...state.scores },
      history: state.history.map((h) => ({ ...h })),
      winLine: state.winLine ? state.winLine.slice() : null,
      roundWinner: state.roundWinner,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      reason: state.reason || null,
      left: state.left,
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'play') return 'round-over';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 1 || keys[0] !== 'cell') return 'bad-move';
    const { cell } = move;
    if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell > 8) return 'bad-cell';
    if (state.board[cell]) return 'cell-taken';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return place(clone(state), playerId, move.cell, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startRound(s, s.round + 1, now);
    // Turn timeout: a random legal move is played for the player who ran out of time.
    const free = emptyCells(s.board);
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    const cell = free[Math.floor(r * free.length)];
    s.timeouts[s.turn] += 1;
    if (s.timeouts[s.turn] >= FORFEIT_TIMEOUTS) {
      const out = s.turn;
      s.phase = 'over'; s.turn = null; s.deadline = null; s.reason = 'timeout';
      s.winner = s.players.find((p) => p !== out); s.draw = false;
      return s;
    }
    return place(s, s.turn, cell, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: { ...state.scores },
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    s.phase = 'over';
    s.turn = null;
    s.deadline = null;
    s.winner = s.players.find((p) => p !== playerId);
    s.draw = false;
    return s;
  },
};

export default game;

// The 8 symmetries of the square as cell permutations: new board[i] = old board[SYM[k][i]].
export const SYMMETRIES = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8], [6, 3, 0, 7, 4, 1, 8, 5, 2], [8, 7, 6, 5, 4, 3, 2, 1, 0], [2, 5, 8, 1, 4, 7, 0, 3, 6],
  [2, 1, 0, 5, 4, 3, 8, 7, 6], [6, 7, 8, 3, 4, 5, 0, 1, 2], [0, 3, 6, 1, 4, 7, 2, 5, 8], [8, 5, 2, 7, 4, 1, 6, 3, 0],
];

// Canonical key of a board (smallest base-3 code over the 8 symmetries, in base 36). Used by the
// learned policy so the table stores one entry per symmetry class.
export function canonicalKey(board) {
  let best = Infinity;
  for (const p of SYMMETRIES) {
    let code = 0;
    for (let i = 0; i < 9; i++) {
      const v = board[p[i]];
      code = code * 3 + (v === 'X' ? 1 : v === 'O' ? 2 : 0);
    }
    if (code < best) best = code;
  }
  return best.toString(36);
}
