// Chess rules module (FIDE laws). Pure, dependency-free, deterministic given rng and now.
// State is plain JSON; the position lives in a FEN string and is rebuilt for each call.
// See games/README.md for the contract.
//
// Moves (all hostile input, checked by validate):
//   { type: 'move', from: 'e2', to: 'e4', promo?: 'q' | 'r' | 'b' | 'n' }
//   { type: 'resign' }
//   { type: 'offer-draw' } | { type: 'accept-draw' } | { type: 'decline-draw' }
// resign and the draw messages are valid on either player's turn.

import {
  START_FEN, WHITE, PAWN, fromFEN, toFEN, legalMoves, makeMove, inCheck, toSAN, moveToUci,
  sqFromName, sqName, mFrom, mTo, mPromo, mFlags, F_CAP, F_EP, repetitionKey,
  insufficientMaterial, hasMatingMaterial, pieceChar,
} from './core.js';

export const TIME_CONTROLS = {
  '3+2': { base: 180000, inc: 2000 },
  '5+0': { base: 300000, inc: 0 },
  '10+0': { base: 600000, inc: 0 },
  '15+10': { base: 900000, inc: 10000 },
};
const OPTIONS = { time: { values: ['3+2', '5+0', '10+0', '15+10'], default: '5+0' } };
export const MAX_DRAW_OFFERS = 3;
const PROMO = { q: 5, r: 4, b: 3, n: 2 };
const MOVE_KEYS = new Set(['type', 'from', 'to', 'promo']);

const clone = (s) => JSON.parse(JSON.stringify(s));
const other = (state, id) => (state.white === id ? state.black : state.white);
const moverId = (state, pos) => (pos.side === WHITE ? state.white : state.black);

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

// Charge the mover for the time since their turn started. Returns false if their flag fell.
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
  const oppColor = opp === state.white ? WHITE : 1;
  if (!hasMatingMaterial(pos, oppColor)) return finish(state, null, 'timeout-insufficient');
  return finish(state, opp, 'timeout');
}

// Apply a legal move (already matched) to the state.
function playMove(state, pos, m, legal, by, now) {
  const san = toSAN(pos, m, legal);
  const from = mFrom(m), to = mTo(m), fl = mFlags(m);
  if (fl & F_CAP) {
    const capSq = fl & F_EP ? (pos.side === WHITE ? to - 16 : to + 16) : to;
    state.captured[pos.side === WHITE ? 'w' : 'b'].push(pieceChar(pos.b[capSq]).toLowerCase());
  }
  makeMove(pos, m);
  pos.stack.length = 0;
  state.fen = toFEN(pos);
  state.moves.push(san);
  state.uci.push(moveToUci(m));
  state.lastMove = { from: sqName(from), to: sqName(to), san, by };
  if (pos.half === 0) state.reps = [];
  state.reps.push(repetitionKey(pos));
  // Clock: the increment is added after the move, then the opponent's clock runs.
  state.clock[by] += state.inc;
  state.turnStart = typeof now === 'number' && Number.isFinite(now) ? now : state.turnStart;
  if (state.drawOffer && state.drawOffer !== by) { state.drawOffer = null; state.drawDeclined = by; }
  else state.drawDeclined = null;

  const replies = legalMoves(pos);
  if (!replies.length) return inCheck(pos) ? finish(state, by, 'checkmate') : finish(state, null, 'stalemate');
  if (insufficientMaterial(pos)) return finish(state, null, 'insufficient');
  const key = state.reps[state.reps.length - 1];
  if (state.reps.filter((k) => k === key).length >= 3) return finish(state, null, 'threefold');
  if (pos.half >= 100) return finish(state, null, 'fifty-move');
  return state;
}

function parseMove(state, playerId, move) {
  const pos = fromFEN(state.fen);
  if (!pos) return { err: 'bad-state' };
  if (moverId(state, pos) !== playerId) return { err: 'not-your-turn' };
  for (const k of Object.keys(move)) if (!MOVE_KEYS.has(k)) return { err: 'bad-move' };
  const from = sqFromName(move.from), to = sqFromName(move.to);
  if (from < 0 || to < 0) return { err: 'bad-square' };
  if (move.promo !== undefined && (typeof move.promo !== 'string' || !PROMO[move.promo])) return { err: 'bad-promo' };
  const p = pos.b[from];
  if (!p) return { err: 'no-piece' };
  if ((p >> 3) !== pos.side) return { err: 'not-your-piece' };
  const legal = legalMoves(pos);
  const cands = legal.filter((m) => mFrom(m) === from && mTo(m) === to);
  if (!cands.length) return { err: 'illegal-move' };
  const isPromo = (p & 7) === PAWN && ((to >> 4) === 7 || (to >> 4) === 0);
  if (isPromo && move.promo === undefined) return { err: 'promo-required' };
  if (!isPromo && move.promo !== undefined) return { err: 'bad-promo' };
  const m = isPromo ? cands.find((c) => mPromo(c) === PROMO[move.promo]) : cands[0];
  if (!m) return { err: 'bad-promo' };
  return { pos, m, legal };
}

const game = {
  id: 'chess',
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
    const [white, black] = r < 0.5 ? [p0, p1] : [p1, p0];
    const pos = fromFEN(START_FEN);
    return {
      players: [p0, p1],
      white,
      black,
      options: { time },
      inc: tc.inc,
      fen: START_FEN,
      moves: [],
      uci: [],
      reps: [repetitionKey(pos)],
      captured: { w: [], b: [] },
      clock: { [white]: tc.base, [black]: tc.base },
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
    // Chess has no hidden information: every seat and spectators see the same view.
    const pos = fromFEN(state.fen);
    const board = new Array(64).fill('');
    for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) board[(7 - r) * 8 + f] = pieceChar(pos.b[r * 16 + f]);
    const playing = state.phase === 'play';
    const legal = {};
    if (playing) {
      for (const m of legalMoves(pos)) {
        const a = sqName(mFrom(m)), b = sqName(mTo(m));
        (legal[a] || (legal[a] = [])).includes(b) || legal[a].push(b);
      }
    }
    const turn = playing ? moverId(state, pos) : null;
    let check = null;
    if (inCheck(pos)) check = sqName(pos.king[pos.side]);
    return {
      phase: state.phase,
      players: state.players.slice(),
      white: state.white,
      black: state.black,
      colors: { [state.white]: 'w', [state.black]: 'b' },
      fen: state.fen,
      board,
      side: pos.side === WHITE ? 'w' : 'b',
      turn,
      legal,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      check,
      captured: { w: state.captured.w.slice(), b: state.captured.b.slice() },
      moves: state.moves.slice(),
      uci: state.uci.slice(),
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
      halfmove: pos.half,
      fullmove: pos.full,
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
        // A move that arrives after the flag fell loses on time instead of being played.
        if (!charge(s, playerId, now)) return flagFall(s, playerId);
        const { pos, m, legal } = parseMove(s, playerId, move);
        return playMove(s, pos, m, legal, playerId, now);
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
