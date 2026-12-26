// Connect Four rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// Move: { type: 'drop', col } with col 0..6 (left to right). The disc lands on the lowest free row.
// Grid: grid[row][col], row 0 is the TOP row, row 5 the bottom. Cells hold a player id or null.

export const COLS = 7;
export const ROWS = 6;
export const ROUND_PAUSE_MS = 2800;

const OPTIONS = {
  rounds: { values: [1, 3, 5], default: 3 },
  turnTime: { values: [15, 30], default: 15 },
};

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

const clone = (s) => JSON.parse(JSON.stringify(s));

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

// Lowest empty row in a column, or -1 when the column is full.
export function dropRow(grid, col) {
  for (let r = ROWS - 1; r >= 0; r--) if (!grid[r][col]) return r;
  return -1;
}

export function legalCols(grid) {
  const out = [];
  for (let c = 0; c < COLS; c++) if (!grid[0][c]) out.push(c);
  return out;
}

// The winning run (four or more cells, flat indices row * 7 + col) through (row, col), or null.
export function winLineAt(grid, row, col) {
  const who = grid[row][col];
  if (!who) return null;
  for (const [dr, dc] of DIRS) {
    const cells = [row * COLS + col];
    for (const sign of [1, -1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && grid[r][c] === who) {
        if (sign === 1) cells.push(r * COLS + c); else cells.unshift(r * COLS + c);
        r += dr * sign; c += dc * sign;
      }
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}


function startRound(state, round, now) {
  state.round = round;
  state.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  state.turn = state.players[(round - 1) % 2];
  state.winCells = null;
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

// Drop a disc (already validated) and resolve the round if it ended.
function drop(state, playerId, col, now, auto) {
  const row = dropRow(state.grid, col);
  state.grid[row][col] = playerId;
  state.lastMove = { col, row, by: playerId, auto: !!auto };
  state.moves += 1;
  const line = winLineAt(state.grid, row, col);
  const full = !line && legalCols(state.grid).length === 0;
  if (!line && !full) {
    state.turn = state.players.find((p) => p !== playerId);
    state.deadline = now + state.options.turnTime * 1000;
    return state;
  }
  state.roundsPlayed += 1;
  if (line) {
    state.winCells = line;
    state.roundWinner = playerId;
    state.scores[playerId] += 1;
  } else {
    state.roundWinner = null;
  }
  state.history.push({ round: state.round, winner: state.roundWinner });
  state.turn = null;
  if (state.roundsPlayed >= state.options.rounds || clinched(state)) return finishMatch(state);
  state.phase = 'between';
  state.deadline = now + ROUND_PAUSE_MS;
  return state;
}

const game = {
  id: 'connect4',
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
    // Nothing is hidden in Connect Four; every seat and spectators see the same view.
    return {
      phase: state.phase,
      players: state.players.slice(),
      cols: COLS,
      rows: ROWS,
      grid: state.grid.map((r) => r.slice()),
      turn: state.turn,
      round: state.round,
      rounds: state.options.rounds,
      turnTime: state.options.turnTime,
      scores: { ...state.scores },
      history: state.history.map((h) => ({ ...h })),
      winCells: state.winCells ? state.winCells.slice() : null,
      roundWinner: state.roundWinner,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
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
    if (keys.length !== 2 || !keys.includes('type') || !keys.includes('col') || move.type !== 'drop') return 'bad-move';
    const { col } = move;
    if (typeof col !== 'number' || !Number.isInteger(col) || col < 0 || col >= COLS) return 'bad-col';
    if (state.grid[0][col]) return 'column-full';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return drop(clone(state), playerId, move.col, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startRound(s, s.round + 1, now);
    // Turn timeout: a random legal column is played for the player who ran out of time.
    const free = legalCols(s.grid);
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    const col = free[Math.floor(r * free.length)];
    s.timeouts[s.turn] += 1;
    return drop(s, s.turn, col, now, true);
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
