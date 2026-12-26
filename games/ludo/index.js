// Ludo rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// Token positions are relative to the owner's start cell:
//   -1        in base
//   0..50     on the shared 52-cell track (absolute cell = (seat * 13 + pos) % 52)
//   51..55    in the owner's home column
//   56        home (finished)

export const TRACK_LEN = 52;
export const LAST_TRACK = 50;
export const HOME = 56;
export const BASE = -1;
export const TOKENS = 4;
export const STAR_OFFSET = 8;
export const AWAY_AFTER = 3;
export const AWAY_MS = 2500;

// Absolute track cells that are safe: every start cell and the four star cells.
export const SAFE_CELLS = [0, 8, 13, 21, 26, 34, 39, 47];
const SAFE = new Set(SAFE_CELLS);

const OPTIONS = {
  mode: { values: ['classic', 'quick'], default: 'classic' },
  finish: { values: ['first', 'all'], default: 'first' },
  turnTime: { values: [15, 30], default: 15 },
};

// Seats on the board (0 top-left, 1 top-right, 2 bottom-right, 3 bottom-left); 2 players sit opposite.
export const SEATS_FOR = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

export function absCell(seat, pos) {
  return pos >= 0 && pos <= LAST_TRACK ? (seat * 13 + pos) % TRACK_LEN : null;
}
export const isSafeCell = (cell) => SAFE.has(cell);

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : raw;
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

// Fast structural clone for this state shape (plain JSON only).
const clone = (s) => JSON.parse(JSON.stringify(s));

const rollDie = (rng) => {
  const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
  return 1 + Math.floor(r * 6);
};

// Tokens of `tokens` (one player's 4 positions) that may move with `die`.
export function legalTokens(tokens, die) {
  const out = [];
  if (!tokens || !die) return out;
  for (let i = 0; i < tokens.length; i++) {
    const p = tokens[i];
    if (p === BASE) { if (die === 6) out.push(i); }
    else if (p < HOME && p + die <= HOME) out.push(i);
  }
  return out;
}

// Where a token lands: base -> start cell (0); otherwise pos + die.
export const target = (pos, die) => (pos === BASE ? 0 : pos + die);

// Cells walked through, in order, for animation (relative positions).
export function walkPath(pos, die) {
  if (pos === BASE) return [0];
  const out = [];
  for (let k = 1; k <= die; k++) out.push(pos + k);
  return out;
}

// Opponent tokens (by player) that would be captured by landing on relative `to` for `seat`.
export function capturesAt(state, playerId, to) {
  const cell = absCell(state.seats[playerId], to);
  if (cell === null || SAFE.has(cell)) return [];
  const out = [];
  for (const pid of state.players) {
    if (pid === playerId || !state.tokens[pid]) continue;
    const seat = state.seats[pid];
    state.tokens[pid].forEach((p, i) => { if (absCell(seat, p) === cell) out.push({ player: pid, token: i, from: p }); });
  }
  return out;
}

const activePlayers = (s) => s.players.filter((p) => !s.gone[p] && !s.ranks.includes(p));

// Simple, safe choice used for timeouts and the medium bot: capture > reach home > advance furthest.
export function simpleChoice(state, playerId, legal, die) {
  const toks = state.tokens[playerId];
  let best = legal[0];
  let bestScore = -Infinity;
  for (const i of legal) {
    const to = target(toks[i], die);
    let sc = toks[i] === BASE ? 0 : toks[i] + 1; // furthest first; base tokens last
    if (to === HOME) sc += 1000;
    if (to <= LAST_TRACK && capturesAt(state, playerId, to).length) sc += 2000;
    if (sc > bestScore) { bestScore = sc; best = i; }
  }
  return best;
}

function endGame(s) {
  // Anyone still playing is ranked after the finishers, furthest progress first.
  const rest = activePlayers(s).sort((a, b) => progress(s.tokens[b]) - progress(s.tokens[a]));
  s.ranks.push(...rest);
  s.phase = 'over';
  s.turn = null;
  s.legal = [];
  s.deadline = null;
  s.winner = s.ranks[0] || null;
  return s;
}

const progress = (toks) => (toks || []).reduce((a, p) => a + (p === BASE ? 0 : p + 1), 0);

function startTurn(s, pid, now) {
  s.turn = pid;
  s.phase = 'roll';
  s.legal = [];
  s.deadline = now + (s.away[pid] ? AWAY_MS : s.options.turnTime * 1000);
  return s;
}

function nextTurn(s, now) {
  s.sixes = 0;
  const n = s.players.length;
  let idx = s.players.indexOf(s.turn);
  for (let k = 1; k <= n; k++) {
    const pid = s.players[(idx + k) % n];
    if (!s.gone[pid] && !s.ranks.includes(pid)) return startTurn(s, pid, now);
  }
  return endGame(s);
}

// Roll for the current player and resolve forfeits, passes and forced moves.
function doRoll(s, pid, rng, now, auto) {
  const die = rollDie(rng);
  s.die = die;
  s.rollSeq += 1;
  s.lastRoll = { by: pid, value: die, seq: s.rollSeq, auto: !!auto };
  if (die === 6) s.sixes += 1; else s.sixes = 0;
  if (die === 6 && s.stats?.[pid]) s.stats[pid].six += 1;
  if (s.sixes >= 3) {
    s.lastRoll.forfeit = true;
    return nextTurn(s, now);
  }
  const legal = legalTokens(s.tokens[pid], die);
  if (!legal.length) {
    s.lastRoll.pass = true;
    if (die === 6) return startTurn(s, pid, now);
    return nextTurn(s, now);
  }
  // Tokens on the same spot are the same move; one distinct move is played for the player.
  const distinct = new Set(legal.map((i) => s.tokens[pid][i]));
  if (distinct.size === 1) return doMove(s, pid, legal[0], now, true);
  s.phase = 'move';
  s.legal = legal;
  s.deadline = now + (s.away[pid] ? AWAY_MS : s.options.turnTime * 1000);
  return s;
}

function doMove(s, pid, token, now, auto) {
  const from = s.tokens[pid][token];
  const to = target(from, s.die);
  const captured = to <= LAST_TRACK ? capturesAt(s, pid, to) : [];
  s.tokens[pid][token] = to;
  for (const c of captured) s.tokens[c.player][c.token] = BASE;
  if (s.stats?.[pid]) {
    s.stats[pid].cap += captured.length;
    for (const c of captured) if (s.stats[c.player]) s.stats[c.player].lost += 1;
  }
  s.moveSeq += 1;
  s.lastMove = {
    seq: s.moveSeq, by: pid, token, from, to, die: s.die,
    path: walkPath(from, s.die), captured, auto: !!auto,
  };
  s.legal = [];
  const toks = s.tokens[pid];
  const finished = s.options.mode === 'quick' ? to === HOME : toks.every((p) => p === HOME);
  if (finished) {
    s.ranks.push(pid);
    if (s.options.mode === 'quick' || s.options.finish === 'first' || activePlayers(s).length <= 1) return endGame(s);
    return nextTurn(s, now);
  }
  if (s.die === 6 || captured.length || to === HOME) return startTurn(s, pid, now);
  return nextTurn(s, now);
}

// Unvalidated, mutating step for offline training and simulations only (tools/train-ludo.mjs).
// The engine always goes through validate/apply, which never mutate.
export function stepInPlace(s, pid, move, rng, now = 0) {
  if (move.type === 'roll') return doRoll(s, pid, rng, now, false);
  return doMove(s, pid, move.token, now, false);
}

const isObj = (m) => m && typeof m === 'object' && !Array.isArray(m);

const game = {
  id: 'ludo',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {
      mode: pickOption('mode', options.mode),
      finish: pickOption('finish', options.finish),
      turnTime: pickOption('turnTime', options.turnTime),
    };
    const seatList = SEATS_FOR[ids.length];
    const seats = {}, tokens = {}, timeouts = {}, away = {}, gone = {}, stats = {};
    ids.forEach((id, i) => {
      seats[id] = seatList[i];
      tokens[id] = opts.mode === 'quick' ? [0, BASE, BASE, BASE] : [BASE, BASE, BASE, BASE];
      timeouts[id] = 0;
      away[id] = false;
      gone[id] = false;
      stats[id] = { six: 0, cap: 0, lost: 0 };
    });
    const s = {
      players: ids, seats, tokens, options: opts,
      turn: ids[0], phase: 'roll', die: null, sixes: 0, legal: [],
      rollSeq: 0, moveSeq: 0, lastRoll: null, lastMove: null,
      ranks: [], winner: null, timeouts, away, gone, deadline: null, stats,
    };
    return startTurn(s, ids[0], now);
  },

  view(state) {
    // Nothing is hidden in Ludo; every seat and spectators see the same view.
    const tokens = {};
    for (const p of state.players) tokens[p] = state.tokens[p] ? state.tokens[p].slice() : null;
    return {
      phase: state.phase,
      players: state.players.slice(),
      seats: { ...state.seats },
      tokens,
      turn: state.turn,
      die: state.die,
      sixes: state.sixes,
      legal: state.legal.slice(),
      rollSeq: state.rollSeq,
      lastRoll: state.lastRoll ? { ...state.lastRoll } : null,
      lastMove: state.lastMove ? JSON.parse(JSON.stringify(state.lastMove)) : null,
      ranks: state.ranks.slice(),
      winner: state.winner,
      mode: state.options.mode,
      finish: state.options.finish,
      turnTime: state.options.turnTime,
      deadline: state.deadline,
      away: { ...state.away },
      gone: { ...state.gone },
      // Per player counts for the end screen: sixes rolled, tokens captured, tokens lost.
      stats: state.stats ? JSON.parse(JSON.stringify(state.stats)) : null,
    };
  },

  actors(state) {
    return (state.phase === 'roll' || state.phase === 'move') && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.gone[playerId]) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (move.type === 'roll') {
      if (keys.length !== 1) return 'bad-move';
      if (state.phase !== 'roll') return 'not-roll-phase';
      return null;
    }
    if (move.type === 'move') {
      if (keys.length !== 2 || !('token' in move)) return 'bad-move';
      if (state.phase !== 'move') return 'roll-first';
      const t = move.token;
      if (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t >= TOKENS) return 'bad-token';
      if (!state.legal.includes(t)) return 'token-cannot-move';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng = () => 0, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    s.timeouts[playerId] = 0;
    s.away[playerId] = false;
    if (move.type === 'roll') return doRoll(s, playerId, rng, now, false);
    return doMove(s, playerId, move.token, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Turn timeout: roll for the player, then play the simple choice. Three in a row marks them away,
  // after which their turns keep being played automatically on a short clock.
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over' || !state.turn) return state;
    let s = clone(state);
    const pid = s.turn;
    s.timeouts[pid] += 1;
    if (s.timeouts[pid] >= AWAY_AFTER) s.away[pid] = true;
    if (s.phase === 'roll') {
      const seqBefore = s.moveSeq;
      s = doRoll(s, pid, rng, now, true);
      if (s.phase !== 'move' || s.turn !== pid || s.moveSeq !== seqBefore) return s;
    }
    const token = simpleChoice(s, pid, s.legal, s.die);
    return doMove(s, pid, token, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = {};
    for (const p of state.players) scores[p] = (state.tokens[p] || []).filter((x) => x === HOME).length;
    return { winners: state.winner ? [state.winner] : [], draw: false, scores, ranks: state.ranks.slice() };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.gone[playerId]) return state;
    const s = clone(state);
    s.gone[playerId] = true;
    // A finisher keeps their rank; an unfinished player's tokens leave the board.
    if (!s.ranks.includes(playerId)) s.tokens[playerId] = null;
    const left = activePlayers(s);
    if (left.length <= 1) return endGame(s);
    if (s.turn === playerId) return nextTurn(s, now);
    return s;
  },
};

export default game;
