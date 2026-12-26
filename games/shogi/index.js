// Shogi rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON; the position lives in an SFEN string and is rebuilt for each call.
// See games/README.md for the contract.
//
// Moves (all hostile input, checked by validate):
//   { type: 'move', from: '7g', to: '7f', promote?: true | false }   promote is required when
//                                    the move may promote, and must be true when it must promote
//   { type: 'drop', piece: 'P', to: '5e' }                          P L N S G B R from the hand
//   { type: 'declare' }               entering-king win (27-point rule), when that option is on
//   { type: 'resign' } | { type: 'offer-draw' } | { type: 'accept-draw' } | { type: 'decline-draw' }
//
// Game ends: checkmate (also: no legal move at all loses), the same position four times
// (sennichite: a draw, but the side that gave check on every move of the cycle loses), a valid
// entering-king declaration, 500 plies (draw), clocks, resign, agreement, a player leaving.

import {
  START_SFEN, SENTE, fromSFEN, toSFEN, legalMoves, makeMove, inCheck, sqFromName, sqName, mFrom, mTo,
  mPromo, mDrop, repetitionKey, pieceCode, moveToUsi, moveLabel, canDeclare,
  declarationPoints, P, L, N, S, G, B, R,
} from './core.js';

// base: main time; inc: Fischer increment; byo: byoyomi (each move after the main time is used up).
export const TIME_CONTROLS = {
  '3+2': { base: 180000, inc: 2000, byo: 0 },
  '5+10b': { base: 300000, inc: 0, byo: 10000 },
  '10+30b': { base: 600000, inc: 0, byo: 30000 },
};
const OPTIONS = {
  time: { values: ['3+2', '5+10b', '10+30b'], default: '5+10b' },
  impasse: { values: ['on', 'off'], default: 'on' },
};
export const MAX_DRAW_OFFERS = 3;
export const MAX_PLIES = 500;
const HAND_TYPES = { P, L, N, S, G, B, R };
const MOVE_KEYS = new Set(['type', 'from', 'to', 'promote']);
const DROP_KEYS = new Set(['type', 'piece', 'to']);

const clone = (s) => JSON.parse(JSON.stringify(s));
const other = (state, id) => (state.sente === id ? state.gote : state.sente);
const moverId = (state, pos) => (pos.side === SENTE ? state.sente : state.gote);

function pick(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = String(raw);
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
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

// Charge the mover for the time since their turn started. False if their time (main + byoyomi) ran out.
function charge(state, id, now) {
  if (state.turnStart === null || typeof now !== 'number' || !Number.isFinite(now)) return true;
  const used = Math.max(0, now - state.turnStart);
  if (used >= state.clock[id] + state.byo) { state.clock[id] = 0; return false; }
  state.clock[id] = Math.max(0, state.clock[id] - used);
  return true;
}

// Sennichite once a position has occurred four times. `reps` has one entry per position:
// { k, by: colour that just moved (-1 at the start), chk: that move gave check }.
export function judgeRepetition(reps, sente, gote) {
  const key = reps[reps.length - 1].k;
  const first = reps.findIndex((r) => r.k === key);
  const span = reps.slice(first + 1);
  const all = (c) => { const mine = span.filter((r) => r.by === c); return mine.length > 0 && mine.every((r) => r.chk); };
  const c0 = all(0), c1 = all(1);
  if (c0 && !c1) return { winner: gote, reason: 'perpetual-check' };
  if (c1 && !c0) return { winner: sente, reason: 'perpetual-check' };
  return { winner: null, reason: 'repetition' };
}

function playMove(state, pos, m, by, now) {
  const label = moveLabel(pos, m);
  const usi = moveToUsi(m);
  const mover = pos.side;
  const cap = mDrop(m) ? 0 : pos.b[mTo(m)];
  makeMove(pos, m);
  pos.stack.length = 0;
  state.sfen = toSFEN(pos);
  state.moves.push(label);
  state.usi.push(usi);
  state.lastMove = {
    from: mDrop(m) ? null : sqName(mFrom(m)), to: sqName(mTo(m)), drop: mDrop(m) ? 'PLNSGBR'[mDrop(m) - 1] : null,
    promote: !!mPromo(m), capture: cap ? pieceCode(cap).replace('+', '').toUpperCase() : null, label, by,
  };
  const chk = inCheck(pos);
  state.reps.push({ k: repetitionKey(pos), by: mover, chk });
  state.clock[by] += state.inc;
  state.turnStart = typeof now === 'number' && Number.isFinite(now) ? now : state.turnStart;
  if (state.drawOffer && state.drawOffer !== by) { state.drawOffer = null; state.drawDeclined = by; }
  else state.drawDeclined = null;

  // No legal reply: checkmate (or, very rarely, no move at all, which also loses in shogi).
  if (!legalMoves(pos).length) return finish(state, by, chk ? 'checkmate' : 'no-moves');
  const key = state.reps[state.reps.length - 1].k;
  if (state.reps.filter((r) => r.k === key).length >= 4) {
    const j = judgeRepetition(state.reps, state.sente, state.gote);
    return finish(state, j.winner, j.reason);
  }
  if (state.moves.length >= MAX_PLIES) return finish(state, null, 'move-limit');
  return state;
}

function parseMove(state, playerId, move) {
  const pos = fromSFEN(state.sfen);
  if (!pos) return { err: 'bad-state' };
  if (moverId(state, pos) !== playerId) return { err: 'not-your-turn' };
  if (move.type === 'drop') {
    for (const k of Object.keys(move)) if (!DROP_KEYS.has(k)) return { err: 'bad-move' };
    const t = typeof move.piece === 'string' ? HAND_TYPES[move.piece] : 0;
    if (!t) return { err: 'bad-piece' };
    const to = sqFromName(move.to);
    if (to < 0) return { err: 'bad-square' };
    if (!pos.hand[pos.side][t]) return { err: 'not-in-hand' };
    if (pos.b[to]) return { err: 'square-taken' };
    const legal = legalMoves(pos);
    const m = legal.find((x) => mDrop(x) === t && mTo(x) === to);
    if (!m) {
      if (t === P) {
        for (let sq = to % 9; sq < 81; sq += 9) if (pos.b[sq] === (P | (pos.side << 4))) return { err: 'two-pawns' };
      }
      return { err: 'illegal-drop' };
    }
    return { pos, m };
  }
  for (const k of Object.keys(move)) if (!MOVE_KEYS.has(k)) return { err: 'bad-move' };
  const from = sqFromName(move.from), to = sqFromName(move.to);
  if (from < 0 || to < 0) return { err: 'bad-square' };
  if (move.promote !== undefined && typeof move.promote !== 'boolean') return { err: 'bad-promo' };
  const p = pos.b[from];
  if (!p) return { err: 'no-piece' };
  if ((p >> 4) !== pos.side) return { err: 'not-your-piece' };
  const cands = legalMoves(pos, from).filter((x) => mTo(x) === to);
  if (!cands.length) return { err: 'illegal-move' };
  const canP = cands.some((x) => mPromo(x)), canStay = cands.some((x) => !mPromo(x));
  if (canP && canStay && move.promote === undefined) return { err: 'promo-required' };
  if (move.promote === true && !canP) return { err: 'bad-promo' };
  if (move.promote === false && !canStay) return { err: canP ? 'must-promote' : 'bad-promo' };
  const want = move.promote === undefined ? canP : move.promote;
  return { pos, m: cands.find((x) => !!mPromo(x) === want) };
}

const game = {
  id: 'shogi',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const time = pick('time', options && options.time);
    const impasse = pick('impasse', options && options.impasse);
    const tc = TIME_CONTROLS[time];
    const r = Number(rng());
    const [sente, gote] = r < 0.5 ? [p0, p1] : [p1, p0];
    const pos = fromSFEN(START_SFEN);
    return {
      players: [p0, p1],
      sente,
      gote,
      options: { time, impasse },
      inc: tc.inc,
      byo: tc.byo,
      sfen: START_SFEN,
      moves: [],
      usi: [],
      reps: [{ k: repetitionKey(pos), by: -1, chk: false }],
      clock: { [sente]: tc.base, [gote]: tc.base },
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
    const pos = fromSFEN(state.sfen);
    const board = new Array(81);
    for (let sq = 0; sq < 81; sq++) board[sq] = pieceCode(pos.b[sq]);
    const hands = { s: {}, g: {} };
    for (const [c, k] of [[0, 's'], [1, 'g']]) for (const [name, t] of Object.entries(HAND_TYPES)) if (pos.hand[c][t]) hands[k][name] = pos.hand[c][t];
    const playing = state.phase === 'play';
    const legal = {};
    const promo = {};
    if (playing) {
      for (const m of legalMoves(pos)) {
        const d = mDrop(m);
        const a = d ? `${'PLNSGBR'[d - 1]}*` : sqName(mFrom(m));
        const b = sqName(mTo(m));
        const list = legal[a] || (legal[a] = []);
        if (!list.includes(b)) list.push(b);
        // A pair seen with and without promotion is a choice; only with promotion, forced.
        if (!d) { const k = a + b; promo[k] = (promo[k] || 0) | (mPromo(m) ? 1 : 2); }
      }
      for (const k of Object.keys(promo)) {
        if (promo[k] === 3) promo[k] = 'choose';
        else if (promo[k] === 1) promo[k] = 'must';
        else delete promo[k];
      }
    }
    const turn = playing ? moverId(state, pos) : null;
    const check = inCheck(pos) ? sqName(pos.king[pos.side]) : null;
    const decl = declarationPoints(pos, pos.side);
    return {
      phase: state.phase,
      players: state.players.slice(),
      sente: state.sente,
      gote: state.gote,
      colors: { [state.sente]: 's', [state.gote]: 'g' },
      sfen: state.sfen,
      board,
      hands,
      side: pos.side === SENTE ? 's' : 'g',
      turn,
      legal,
      promo,
      canDeclare: playing && state.options.impasse === 'on' && canDeclare(pos),
      declarePoints: playing ? decl.pts : null,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      check,
      moves: state.moves.slice(),
      usi: state.usi.slice(),
      clock: {
        remaining: { ...state.clock },
        running: turn,
        since: state.turnStart,
        deadline: game.deadline(state),
        inc: state.inc,
        byo: state.byo,
      },
      options: { ...state.options },
      drawOffer: state.drawOffer,
      drawDeclined: state.drawDeclined,
      drawOffersLeft: Object.fromEntries(state.players.map((p) => [p, MAX_DRAW_OFFERS - state.drawOffers[p]])),
      winner: state.winner,
      draw: state.draw,
      reason: state.reason,
      left: state.left,
    };
  },

  actors(state) {
    if (state.phase !== 'play') return [];
    const pos = fromSFEN(state.sfen);
    return pos ? [moverId(state, pos)] : [];
  },

  validate(state, playerId, move) {
    if (!state || state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const opp = other(state, playerId);
    switch (move.type) {
      case 'move':
      case 'drop': return parseMove(state, playerId, move).err || null;
      case 'declare': {
        if (Object.keys(move).length !== 1) return 'bad-move';
        if (state.options.impasse !== 'on') return 'no-impasse';
        const pos = fromSFEN(state.sfen);
        if (moverId(state, pos) !== playerId) return 'not-your-turn';
        return canDeclare(pos) ? null : 'cannot-declare';
      }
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
      case 'declare':
        if (!charge(s, playerId, now)) return finish(s, other(s, playerId), 'timeout');
        return finish(s, playerId, 'impasse');
      default: {
        // A move that arrives after the time ran out loses on time instead of being played.
        if (!charge(s, playerId, now)) return finish(s, other(s, playerId), 'timeout');
        const { pos, m } = parseMove(s, playerId, move);
        return playMove(s, pos, m, playerId, now);
      }
    }
  },

  deadline(state) {
    if (state.phase !== 'play' || state.turnStart === null) return null;
    const pos = fromSFEN(state.sfen);
    return state.turnStart + state.clock[moverId(state, pos)] + state.byo;
  },

  onDeadline(state, { now } = {}) {
    if (state.phase !== 'play') return state;
    const dl = game.deadline(state);
    if (typeof now === 'number' && Number.isFinite(now) && dl !== null && now < dl) return state;
    const s = clone(state);
    const id = moverId(s, fromSFEN(s.sfen));
    s.clock[id] = 0;
    return finish(s, other(s, id), 'timeout');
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
export { START_SFEN };
