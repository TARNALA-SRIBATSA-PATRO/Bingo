// Five in a Row (gomoku) rules module: free-style (five or more wins) or exact five (an overline of six
// or more does not win). Pure, dependency-free apart from the shared
// engine, deterministic given rng and now. Five or more in a row wins; a full board is a draw.
// State is plain JSON. See games/README.md for the contract.

import { chooseMove } from './engine.js';

export const ROUND_PAUSE_MS = 2600;
export const FORFEIT_TIMEOUTS = 3; // missed turns in a row before a player loses the match

const OPTIONS = {
  rule: { values: ['free', 'exact'], default: 'free' },
  size: { values: [13, 15], default: 15 },
  rounds: { values: [1, 3], default: 1 },
  turnTime: { values: [20, 40], default: 20 },
};

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = typeof o.default === 'string' ? String(raw) : Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

// The run (cell indices, in line order) of `mark` through (r, c) when it has five or more (exactly
// five when `exact`), else null.
export function winRun(board, n, r, c, exact = false) {
  const mark = board[r * n + c];
  if (!mark) return null;
  for (const [dr, dc] of DIRS) {
    const cells = [r * n + c];
    for (let s = 1; ; s++) {
      const rr = r + dr * s, cc = c + dc * s;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n || board[rr * n + cc] !== mark) break;
      cells.push(rr * n + cc);
    }
    for (let s = 1; ; s++) {
      const rr = r - dr * s, cc = c - dc * s;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n || board[rr * n + cc] !== mark) break;
      cells.unshift(rr * n + cc);
    }
    if (exact ? cells.length === 5 : cells.length >= 5) return cells;
  }
  return null;
}

function startRound(state, round, now) {
  const starter = state.players[(round - 1) % 2];
  const other = state.players[round % 2];
  const n = state.options.size;
  state.round = round;
  state.roundMoves = 0;
  state.board = Array(n * n).fill(null);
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

function place(state, playerId, r, c, now, auto) {
  const n = state.options.size;
  state.board[r * n + c] = state.marks[playerId];
  state.lastMove = { r, c, by: playerId, auto: !!auto };
  state.moves += 1;
  const run = winRun(state.board, n, r, c, state.options.rule === 'exact');
  if (!auto) state.timeouts[playerId] = 0;
  const full = !run && state.roundMoves + 1 >= n * n;
  state.roundMoves += 1;
  if (!run && !full) {
    state.turn = state.players.find((p) => p !== playerId);
    state.deadline = now + state.options.turnTime * 1000;
    return state;
  }
  state.roundsPlayed += 1;
  if (run) {
    state.winLine = run;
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
  id: 'gomoku',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = {
      rule: pickOption('rule', options.rule),
      size: pickOption('size', options.size),
      rounds: pickOption('rounds', options.rounds),
      turnTime: pickOption('turnTime', options.turnTime),
    };
    const state = {
      players: [p0, p1],
      options: opts,
      scores: { [p0]: 0, [p1]: 0 },
      roundsPlayed: 0,
      history: [],
      moves: 0,
      roundMoves: 0,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      left: null,
    };
    return startRound(state, 1, now);
  },

  view(state) {
    // Nothing is hidden in this game; every seat and spectators see the same view.
    return {
      phase: state.phase,
      players: state.players.slice(),
      size: state.options.size,
      rule: state.options.rule || 'free',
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
    const keys = Object.keys(move).sort().join(',');
    if (keys !== 'c,r,type' || move.type !== 'place') return 'bad-move';
    const n = state.options.size;
    const { r, c } = move;
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= n || c >= n) return 'bad-cell';
    if (state.board[r * n + c]) return 'cell-taken';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return place(clone(state), playerId, move.r, move.c, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startRound(s, s.round + 1, now);
    // Turn timeout: a bot-quality move near the last stone is played for the player who ran out of time.
    const n = s.options.size;
    const [r, c] = chooseMove(s.board, n, s.marks[s.turn], {
      level: 'fast', rng, near: s.lastMove ? { r: s.lastMove.r, c: s.lastMove.c } : null, exact: s.options.rule === 'exact',
    });
    s.timeouts[s.turn] += 1;
    if (s.timeouts[s.turn] >= FORFEIT_TIMEOUTS) {
      const out = s.turn;
      s.phase = 'over'; s.turn = null; s.deadline = null; s.reason = 'timeout';
      s.winner = s.players.find((p) => p !== out); s.draw = false;
      return s;
    }
    return place(s, s.turn, r, c, now, true);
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
