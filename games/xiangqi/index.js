// Xiangqi (Chinese chess) rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON; the position lives in a FEN-like string and is rebuilt for each call.
// See games/README.md for the contract.
//
// Moves (all hostile input, checked by validate):
//   { type: 'move', from: 'h2', to: 'e2' }        ICCS points, files a..i, ranks 0..9 (Red at 0)
//   { type: 'resign' }
//   { type: 'offer-draw' } | { type: 'accept-draw' } | { type: 'decline-draw' }
// resign and the draw messages are valid on either player's turn.
//
// Game ends: checkmate or stalemate (the side with no legal move loses), repetition (third time:
// perpetual check loses, then perpetual chase loses, otherwise a draw), 120 plies without a
// capture (draw), neither side has a chariot, horse, cannon or soldier (draw), clocks, resign,
// agreement, a player leaving.

import {
  START_FEN, RED, fromFEN, toFEN, legalMoves, makeMove, inCheck, sqFromName, sqName, mFrom, mTo,
  repetitionKey, hasAttackers, pieceChar, isChase,
} from './core.js';

export const TIME_CONTROLS = {
  '3+2': { base: 180000, inc: 2000 },
  '5+3': { base: 300000, inc: 3000 },
  '10+5': { base: 600000, inc: 5000 },
};
const OPTIONS = { time: { values: ['3+2', '5+3', '10+5'], default: '5+3' } };
export const MAX_DRAW_OFFERS = 3;
export const NO_CAPTURE_LIMIT = 120;
const MOVE_KEYS = new Set(['type', 'from', 'to']);

const clone = (s) => JSON.parse(JSON.stringify(s));
const other = (state, id) => (state.red === id ? state.black : state.red);
const moverId = (state, pos) => (pos.side === RED ? state.red : state.black);

function pickTime(raw) {
  if (raw === undefined || raw === null) return OPTIONS.time.default;
  const v = String(raw);
  if (!OPTIONS.time.values.includes(v)) throw new Error('bad-option-time');
  return v;
}

function finish(state, winner, reason) {
  state.phase = 'over';
  state.winner = winner;
  state.draw = !winner;
  state.reason = reason;
  state.drawOffer = null;
  state.turnStart = null;
  return state;
}

function charge(state, id, now) {
  if (state.turnStart === null || typeof now !== 'number' || !Number.isFinite(now)) return true;
  const used = Math.max(0, now - state.turnStart);
  state.clock[id] = Math.max(0, state.clock[id] - used);
  return state.clock[id] > 0;
}

function flagFall(state, id) {
  const pos = fromFEN(state.fen);
  const opp = other(state, id);
  state.clock[id] = 0;
  const oppColor = opp === state.red ? RED : 1;
  if (!hasAttackers(pos, oppColor)) return finish(state, null, 'timeout-insufficient');
  return finish(state, opp, 'timeout');
}

// Repetition judgement once a position has occurred three times. `reps` holds one entry per
// position since the last capture: { k: key, by: colour that just moved (-1 for the first),
// chk: that move gave check, chs: that move chased }.
export function judgeRepetition(reps, red, black) {
  const key = reps[reps.length - 1].k;
  const first = reps.findIndex((r) => r.k === key);
  const span = reps.slice(first + 1);
  const all = (c, f) => { const mine = span.filter((r) => r.by === c); return mine.length > 0 && mine.every(f); };
  const check = [all(0, (r) => r.chk), all(1, (r) => r.chk)];
  if (check[0] && !check[1]) return { winner: black, reason: 'perpetual-check' };
  if (check[1] && !check[0]) return { winner: red, reason: 'perpetual-check' };
  if (check[0] && check[1]) return { winner: null, reason: 'repetition' };
  const chase = [0, 1].map((c) => all(c, (r) => r.chk || r.chs) && span.some((r) => r.by === c && r.chs));
  if (chase[0] && !chase[1]) return { winner: black, reason: 'perpetual-chase' };
  if (chase[1] && !chase[0]) return { winner: red, reason: 'perpetual-chase' };
  return { winner: null, reason: 'repetition' };
}

function playMove(state, pos, m, by, now) {
  const from = mFrom(m), to = mTo(m);
  const taken = pos.b[to];
  const mover = pos.side;
  if (taken) state.captured[mover === RED ? 'r' : 'b'].push(pieceChar(taken).toLowerCase());
  makeMove(pos, m);
  pos.stack.length = 0;
  state.fen = toFEN(pos);
  const iccs = sqName(from) + sqName(to);
  state.moves.push(iccs);
  state.lastMove = { from: sqName(from), to: sqName(to), by, capture: !!taken };
  const chk = inCheck(pos);
  const chs = !chk && isChase(pos, to);
  if (taken) state.reps = [];
  state.reps.push({ k: repetitionKey(pos), by: mover, chk, chs });
  state.clock[by] += state.inc;
  state.turnStart = typeof now === 'number' && Number.isFinite(now) ? now : state.turnStart;
  if (state.drawOffer && state.drawOffer !== by) { state.drawOffer = null; state.drawDeclined = by; }
  else state.drawDeclined = null;

  if (!legalMoves(pos).length) return finish(state, by, chk ? 'checkmate' : 'stalemate');
  const key = state.reps[state.reps.length - 1].k;
  if (state.reps.filter((r) => r.k === key).length >= 3) {
    const j = judgeRepetition(state.reps, state.red, state.black);
    return finish(state, j.winner, j.reason);
  }
  if (!hasAttackers(pos, 0) && !hasAttackers(pos, 1)) return finish(state, null, 'insufficient');
  if (pos.half >= NO_CAPTURE_LIMIT) return finish(state, null, 'no-capture');
  return state;
}

function parseMove(state, playerId, move) {
  const pos = fromFEN(state.fen);
  if (!pos) return { err: 'bad-state' };
  if (moverId(state, pos) !== playerId) return { err: 'not-your-turn' };
  for (const k of Object.keys(move)) if (!MOVE_KEYS.has(k)) return { err: 'bad-move' };
  const from = sqFromName(move.from), to = sqFromName(move.to);
  if (from < 0 || to < 0) return { err: 'bad-square' };
  const p = pos.b[from];
  if (!p) return { err: 'no-piece' };
  if ((p >> 3) !== pos.side) return { err: 'not-your-piece' };
  const m = legalMoves(pos, from).find((x) => mTo(x) === to);
  if (!m) return { err: 'illegal-move' };
  return { pos, m };
}

const game = {
  id: 'xiangqi',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const time = pickTime(options && options.time);
    const tc = TIME_CONTROLS[time];
    const r = Number(rng());
    const [red, black] = r < 0.5 ? [p0, p1] : [p1, p0];
    const pos = fromFEN(START_FEN);
    return {
      players: [p0, p1],
      red,
      black,
      options: { time },
      inc: tc.inc,
      fen: START_FEN,
      moves: [],
      reps: [{ k: repetitionKey(pos), by: -1, chk: false, chs: false }],
      captured: { r: [], b: [] },
      clock: { [red]: tc.base, [black]: tc.base },
      turnStart: Number.isFinite(now) ? now : 0,
      lastMove: null,
      drawOffer: null,
      drawDeclined: null,
      drawOffers: { [p0]: 0, [p1]: 0 },
      phase: 'play',
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  view(state) {
    // No hidden information: every seat and spectators see the same view.
    const pos = fromFEN(state.fen);
    const board = new Array(90).fill('');
    for (let r = 9; r >= 0; r--) for (let f = 0; f < 9; f++) board[(9 - r) * 9 + f] = pieceChar(pos.b[r * 9 + f]);
    const playing = state.phase === 'play';
    const legal = {};
    if (playing) {
      for (const m of legalMoves(pos)) {
        const a = sqName(mFrom(m));
        (legal[a] || (legal[a] = [])).push(sqName(mTo(m)));
      }
    }
    const turn = playing ? moverId(state, pos) : null;
    const check = inCheck(pos) ? sqName(pos.king[pos.side]) : null;
    return {
      phase: state.phase,
      players: state.players.slice(),
      red: state.red,
      black: state.black,
      colors: { [state.red]: 'r', [state.black]: 'b' },
      fen: state.fen,
      board,
      side: pos.side === RED ? 'r' : 'b',
      turn,
      legal,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      check,
      captured: { r: state.captured.r.slice(), b: state.captured.b.slice() },
      moves: state.moves.slice(),
      clock: {
        remaining: { ...state.clock },
        running: turn,
        since: state.turnStart,
        deadline: game.deadline(state),
        inc: state.inc,
      },
      options: { ...state.options },
      drawOffer: state.drawOffer,
      drawDeclined: state.drawDeclined,
      drawOffersLeft: Object.fromEntries(state.players.map((p) => [p, MAX_DRAW_OFFERS - state.drawOffers[p]])),
      quiet: pos.half,
      winner: state.winner,
      draw: state.draw,
      reason: state.reason,
      left: state.left,
    };
  },

  actors(state) {
    if (state.phase !== 'play') return [];
    const pos = fromFEN(state.fen);
    return pos ? [moverId(state, pos)] : [];
  },

  validate(state, playerId, move) {
    if (!state || state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const opp = other(state, playerId);
    switch (move.type) {
      case 'move': return parseMove(state, playerId, move).err || null;
      case 'resign': return Object.keys(move).length === 1 ? null : 'bad-move';
      case 'offer-draw':
        if (Object.keys(move).length !== 1) return 'bad-move';
        if (state.drawOffer === playerId) return 'draw-already-offered';
        if (state.drawOffer === opp) return 'draw-pending';
        if (state.drawOffers[playerId] >= MAX_DRAW_OFFERS) return 'too-many-offers';
        return null;
      case 'accept-draw':
      case 'decline-draw':
        if (Object.keys(move).length !== 1) return 'bad-move';
        return state.drawOffer === opp ? null : 'no-draw-offer';
      default: return 'bad-move';
    }
  },

  apply(state, playerId, move, { now } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    switch (move.type) {
      case 'resign': return finish(s, other(s, playerId), 'resign');
      case 'offer-draw': s.drawOffer = playerId; s.drawOffers[playerId] += 1; s.drawDeclined = null; return s;
      case 'accept-draw': return finish(s, null, 'agreement');
      case 'decline-draw': s.drawOffer = null; s.drawDeclined = playerId; return s;
      default: {
        if (!charge(s, playerId, now)) return flagFall(s, playerId);
        const { pos, m } = parseMove(s, playerId, move);
        return playMove(s, pos, m, playerId, now);
      }
    }
  },

  deadline(state) {
    if (state.phase !== 'play' || state.turnStart === null) return null;
    const pos = fromFEN(state.fen);
    return state.turnStart + state.clock[moverId(state, pos)];
  },

  onDeadline(state, { now } = {}) {
    if (state.phase !== 'play') return state;
    const dl = game.deadline(state);
    if (typeof now === 'number' && Number.isFinite(now) && dl !== null && now < dl) return state;
    const s = clone(state);
    return flagFall(s, moverId(s, fromFEN(s.fen)));
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = {};
    for (const p of state.players) scores[p] = state.draw ? 0.5 : p === state.winner ? 1 : 0;
    return { winners: state.winner ? [state.winner] : [], draw: !!state.draw, scores, reason: state.reason };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return finish(s, other(s, playerId), 'left');
  },
};

export default game;
export { START_FEN };
