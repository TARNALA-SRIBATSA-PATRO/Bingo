// Go rules module. Pure, deterministic given rng and now. State is plain JSON.
// Board: array of size*size ints, index = row * size + col; 0 empty, 1 black (players[0], moves
// first), 2 white (players[1]). Chinese area scoring with komi 7.5 for white (so no draws),
// suicide is illegal, positional superko (Zobrist hashes of every earlier position are kept).
// Moves: { type: 'play', at } | { type: 'pass' } | { type: 'resign' } while playing;
// two passes in a row start the scoring phase: { type: 'toggle', at } marks a whole chain dead or
// alive, { type: 'accept' }, { type: 'resume' } (back to play). Both accept: the game is scored.

import { estimateDead, chains, regions, mulberry32 } from './engine.js';

export const FORFEIT_TIMEOUTS = 3; // missed turns in a row lose
export const SCORE_MS = 60000;     // time to agree on dead stones; then the automatic estimate is used
export const KOMI = 7.5;

const OPTIONS = {
  size: { values: [9, 13], default: 9 },
  turnTime: { values: [30, 60], default: 30 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

// ---------- Zobrist hashing (two 32-bit halves, fixed seed so every process agrees) ----------
const MAXP = 19 * 19;
const ZK = (() => {
  const r = mulberry32(0x60b0a12d);
  const t = new Uint32Array(MAXP * 4);
  for (let i = 0; i < t.length; i++) t[i] = Math.floor(r() * 4294967296) >>> 0;
  return t;
})();
const hex = (h) => (h >>> 0).toString(16).padStart(8, '0');
const splitHash = (s) => [parseInt(s.slice(0, 8), 16) >>> 0, parseInt(s.slice(8, 16), 16) >>> 0];
export function hashBoard(board) {
  let a = 0, b = 0;
  for (let i = 0; i < board.length; i++) {
    const v = board[i];
    if (v) { const k = (i * 2 + v - 1) * 2; a ^= ZK[k]; b ^= ZK[k + 1]; }
  }
  return hex(a) + hex(b);
}
function hashAfter(hash, at, col, caps) {
  let [a, b] = splitHash(hash);
  let k = (at * 2 + col - 1) * 2;
  a ^= ZK[k]; b ^= ZK[k + 1];
  for (const q of caps) { k = (q * 2 + (3 - col) - 1) * 2; a ^= ZK[k]; b ^= ZK[k + 1]; }
  return hex(a) + hex(b);
}
export function seedOf(hash) { const [a, b] = splitHash(hash); return (a ^ Math.imul(b, 0x9e3779b1)) >>> 0; }

// ---------- plain-board helpers ----------
function neighbours(i, n) {
  const r = (i / n) | 0, c = i % n, out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

// Stones of the chain at i and whether it has at least one liberty.
function chainAt(board, n, i) {
  const col = board[i], seen = new Set([i]), stack = [i], stones = [];
  let free = false;
  while (stack.length) {
    const s = stack.pop();
    stones.push(s);
    for (const q of neighbours(s, n)) {
      if (board[q] === 0) free = true;
      else if (board[q] === col && !seen.has(q)) { seen.add(q); stack.push(q); }
    }
  }
  return { stones, free };
}

// The board after `col` plays at `at`: { board, caps } or { err } ('occupied' | 'suicide').
export function tryPlay(board, n, at, col) {
  if (board[at] !== 0) return { err: 'occupied' };
  const b = board.slice();
  b[at] = col;
  const caps = [];
  for (const q of neighbours(at, n)) {
    if (b[q] !== 3 - col) continue;
    const g = chainAt(b, n, q);
    if (!g.free) for (const s of g.stones) { b[s] = 0; caps.push(s); }
  }
  if (!chainAt(b, n, at).free) return { err: 'suicide' };
  return { board: b, caps: caps.sort((x, y) => x - y) };
}

// Area score with the given dead stones removed: { black, white (no komi), owner[] } where owner is
// 0 neutral, 1 black, 2 white for every point.
export function scoreArea(board, n, dead = []) {
  const b = board.slice();
  for (const i of dead) b[i] = 0;
  const owner = b.slice();
  const { id, masks } = regions(b, n);
  for (let i = 0; i < n * n; i++) if (!b[i]) { const m = masks[id[i]]; owner[i] = m === 1 ? 1 : m === 2 ? 2 : 0; }
  let black = 0, white = 0;
  for (const o of owner) { if (o === 1) black++; else if (o === 2) white++; }
  return { black, white, owner };
}

const colourOf = (s, id) => (s.players[0] === id ? 1 : 2);
const other = (s, id) => (s.players[0] === id ? s.players[1] : s.players[0]);
const maxMoves = (n) => 3 * n * n;

// Empty points the player to move may not take because the position would repeat (positional superko).
function superkoPoints(s) {
  const n = s.options.size, col = colourOf(s, s.turn);
  const seen = new Set(s.history);
  const out = [];
  for (let i = 0; i < n * n; i++) {
    if (s.board[i]) continue;
    const r = tryPlay(s.board, n, i, col);
    if (r.err) continue;
    if (seen.has(hashAfter(s.hash, i, col, r.caps))) out.push(i);
  }
  return out;
}

function finish(s, winner, reason, dead) {
  const n = s.options.size;
  const sc = scoreArea(s.board, n, dead || []);
  s.final = { black: sc.black, white: sc.white + KOMI };
  s.dead = (dead || []).slice();
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  s.reason = reason;
  s.winner = winner || (s.final.black > s.final.white ? s.players[0] : s.players[1]);
  s.draw = false;
  return s;
}

function enterScore(s, now) {
  const n = s.options.size;
  s.phase = 'score';
  s.autoDead = estimateDead(s.board, n, seedOf(s.hash));
  s.dead = s.autoDead.slice();
  s.accepted = { [s.players[0]]: false, [s.players[1]]: false };
  s.deadline = now + SCORE_MS;
  return s;
}

function nextTurn(s, id, now) {
  s.turn = other(s, id);
  if (s.moves >= maxMoves(s.options.size)) return enterScore(s, now);
  if (s.passes >= 2) return enterScore(s, now);
  s.deadline = now + s.options.turnTime * 1000;
  return s;
}

function doPass(s, id, now, auto) {
  s.passes += 1;
  s.moves += 1;
  s.lastMove = { by: id, type: 'pass', at: null, caps: [], auto: !!auto };
  return nextTurn(s, id, now);
}

const MOVE_KEYS = { play: ['at', 'type'], pass: ['type'], resign: ['type'], toggle: ['at', 'type'], accept: ['type'], resume: ['type'] };

const game = {
  id: 'go',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { size: pickOption('size', options.size), turnTime: pickOption('turnTime', options.turnTime) };
    const board = Array(opts.size * opts.size).fill(0);
    const hash = hashBoard(board);
    return {
      players: [p0, p1],
      options: opts,
      board,
      phase: 'play',
      turn: p0,
      moves: 0,
      passes: 0,
      captures: { [p0]: 0, [p1]: 0 },
      lastMove: null,
      hash,
      history: [hash],
      deadline: now + opts.turnTime * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      dead: [],
      autoDead: [],
      accepted: null,
      final: null,
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden: every seat and spectators see the same thing.
  view(state) {
    const n = state.options.size;
    const play = state.phase === 'play' && state.turn;
    let score = null, territory = null;
    if (state.phase === 'score' || (state.phase === 'over' && state.reason === 'score')) {
      const sc = scoreArea(state.board, n, state.dead);
      score = { [state.players[0]]: sc.black, [state.players[1]]: sc.white + KOMI };
      territory = sc.owner;
    }
    return {
      phase: state.phase,
      players: state.players.slice(),
      colors: { [state.players[0]]: 1, [state.players[1]]: 2 },
      size: n,
      board: state.board.slice(),
      turn: state.turn,
      turnTime: state.options.turnTime,
      moves: state.moves,
      maxMoves: maxMoves(n),
      passes: state.passes,
      komi: KOMI,
      captures: { ...state.captures },
      lastMove: state.lastMove ? { ...state.lastMove, caps: state.lastMove.caps.slice() } : null,
      forbidden: play ? superkoPoints(state) : [],
      dead: state.dead.slice(),
      territory,
      score,
      accepted: state.accepted ? { ...state.accepted } : null,
      canResume: state.phase === 'score' && state.moves < maxMoves(n),
      final: state.final ? { [state.players[0]]: state.final.black, [state.players[1]]: state.final.white } : null,
      deadline: state.deadline,
      timeouts: { ...state.timeouts },
      winner: state.winner,
      draw: false,
      reason: state.reason,
      left: state.left,
    };
  },

  actors(state) {
    if (state.phase === 'play') return state.turn ? [state.turn] : [];
    if (state.phase === 'score') return state.players.filter((p) => !state.accepted[p]);
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const want = Object.prototype.hasOwnProperty.call(MOVE_KEYS, move.type) ? MOVE_KEYS[move.type] : null;
    if (!want || Object.keys(move).sort().join(',') !== want.join(',')) return 'bad-move';
    const n = state.options.size;
    if (want.includes('at') && (typeof move.at !== 'number' || !Number.isInteger(move.at) || move.at < 0 || move.at >= n * n)) return 'bad-point';
    const t = move.type;
    if (t === 'resign') return null;
    if (state.phase === 'play') {
      if (t !== 'play' && t !== 'pass') return 'wrong-phase';
      if (state.turn !== playerId) return 'not-your-turn';
      if (t === 'pass') return null;
      const r = tryPlay(state.board, n, move.at, colourOf(state, playerId));
      if (r.err) return r.err;
      if (state.history.includes(hashAfter(state.hash, move.at, colourOf(state, playerId), r.caps))) return 'ko';
      return null;
    }
    // scoring
    if (t === 'play' || t === 'pass') return 'wrong-phase';
    if (t === 'toggle') return state.board[move.at] ? null : 'not-a-stone';
    if (t === 'accept') return state.accepted[playerId] ? 'already-accepted' : null;
    if (t === 'resume') return state.moves < maxMoves(n) ? null : 'no-resume';
    return 'bad-move';
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    const n = s.options.size;
    switch (move.type) {
      case 'resign': {
        const sc = s.phase === 'score' ? s.dead : [];
        return finish(s, other(s, playerId), 'resign', sc);
      }
      case 'pass':
        s.timeouts[playerId] = 0;
        return doPass(s, playerId, now, false);
      case 'play': {
        const col = colourOf(s, playerId);
        const r = tryPlay(s.board, n, move.at, col);
        s.hash = hashAfter(s.hash, move.at, col, r.caps);
        s.history.push(s.hash);
        s.board = r.board;
        s.captures[playerId] += r.caps.length;
        s.moves += 1;
        s.passes = 0;
        s.timeouts[playerId] = 0;
        s.lastMove = { by: playerId, type: 'play', at: move.at, caps: r.caps, auto: false };
        return nextTurn(s, playerId, now);
      }
      case 'toggle': {
        const ch = chainAt(s.board, n, move.at).stones;
        const set = new Set(s.dead);
        const allDead = ch.every((i) => set.has(i));
        for (const i of ch) { if (allDead) set.delete(i); else set.add(i); }
        s.dead = [...set].sort((a, b) => a - b);
        s.accepted = { [s.players[0]]: false, [s.players[1]]: false };
        return s;
      }
      case 'accept':
        s.accepted[playerId] = true;
        if (s.players.every((p) => s.accepted[p])) return finish(s, null, 'score', s.dead);
        return s;
      case 'resume':
        s.phase = 'play';
        s.passes = 0;
        s.dead = [];
        s.autoDead = [];
        s.accepted = null;
        s.lastMove = { by: playerId, type: 'resume', at: null, caps: [], auto: false };
        s.deadline = now + s.options.turnTime * 1000;
        return s;
      default:
        throw new Error('bad-move');
    }
  },

  deadline(state) { return state.phase === 'over' ? null : state.deadline; },

  onDeadline(state, { now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'score') return finish(s, null, 'score', s.autoDead);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) return finish(s, other(s, id), 'timeout', []);
    return doPass(s, id, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const f = state.final || { black: 0, white: KOMI };
    return {
      winners: state.winner ? [state.winner] : [],
      draw: false,
      scores: { [state.players[0]]: f.black, [state.players[1]]: f.white },
      reason: state.reason,
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return finish(s, other(s, playerId), 'left', s.phase === 'score' ? s.dead : []);
  },
};

export { chains };
export default game;
