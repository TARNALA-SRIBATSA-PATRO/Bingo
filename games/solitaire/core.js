// Shared solitaire core: the card model, seeded deals, a pile machine with undo, move helpers and a
// generic "race" wrapper that turns a one-player solitaire into a 1-4 player rules module.
// Pure and dependency-free (apart from games/cards/deck.js); every function returns new objects
// and never mutates its input. See games/solitaire/README.md for the full contract.
//
// Card ids are the shared deck ids ('AS', '10H', 'KD'). A game that uses two decks (Spider) gives
// the second copy a suffix: 'AS#1'. face(card) drops the suffix for drawing; keys stay unique.

import { makeDeck, shuffle, SUITS } from '../cards/deck.js';

export { SUITS };

// ---- cards -----------------------------------------------------------------------------------
const RANK_NUM = { A: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13 };
export const RANK_NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const face = (c) => (typeof c === 'string' ? c.split('#')[0] : c);
// 1 (ace) .. 13 (king); 0 for an unknown (face-down) card.
export const rank = (c) => (c ? RANK_NUM[face(c).slice(0, -1)] || 0 : 0);
export const suit = (c) => (c ? face(c).slice(-1) : null);
export const isRed = (c) => { const s = suit(c); return s === 'H' || s === 'D'; };
export const cardId = (r, s) => RANK_NAMES[r] + s;

// Klondike / FreeCell build: one lower, other colour.
export function altBelow(card, onto) {
  return !!card && !!onto && rank(onto) === rank(card) + 1 && isRed(onto) !== isRed(card);
}
// Spider build: one lower, any suit.
export function anyBelow(card, onto) {
  return !!card && !!onto && rank(onto) === rank(card) + 1;
}
// True when every card is one lower than the one before it and alternates colour.
export function isAltRun(cards) {
  for (let i = 1; i < cards.length; i++) if (!altBelow(cards[i], cards[i - 1])) return false;
  return cards.every(Boolean);
}
// Same suit, descending (Spider's movable and removable runs).
export function isSuitRun(cards) {
  for (let i = 1; i < cards.length; i++) {
    if (!cards[i] || !cards[i - 1] || suit(cards[i]) !== suit(cards[i - 1]) || rank(cards[i - 1]) !== rank(cards[i]) + 1) return false;
  }
  return cards.every(Boolean);
}

// ---- seeded deals ----------------------------------------------------------------------------
// mulberry32: a small fast seeded generator. A deal number is any integer in 1..2^31-1.
export function seededRng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const MAX_DEAL = 2147483646;
export function newDealNumber(rng) {
  return 1 + Math.min(MAX_DEAL - 1, Math.floor(rng() * MAX_DEAL));
}
// The same deal number always gives the same order. decks > 1 suffixes the copies ('AS#1').
// suits limits the deck to some suits, repeated to keep 52 cards per deck (Spider one/two suits).
export function dealDeck(deal, { decks = 1, suits = SUITS } = {}) {
  let cards;
  if (decks === 1 && suits.length === 4) cards = makeDeck();
  else {
    cards = [];
    const reps = 4 / suits.length;
    const seen = new Map();
    for (let d = 0; d < decks; d++) {
      for (let r = 0; r < reps; r++) {
        for (const s of suits) for (let k = 1; k <= 13; k++) {
          const id = cardId(k, s);
          const n = seen.get(id) || 0;
          seen.set(id, n + 1);
          cards.push(n ? `${id}#${n}` : id);
        }
      }
    }
  }
  return shuffle(cards, seededRng(deal));
}

// ---- the pile machine ------------------------------------------------------------------------
// A board is { piles: { <id>: { c: [cards bottom..top], d: <face-down count from the bottom> } }, x: {} }.
// x holds a game's own counters (Klondike's recycles, for example) and travels with undo.
// In a view, face-down cards are null, so the same helpers work on what a player can see.
export const pile = (cards = [], down = 0) => ({ c: cards.slice(), d: Math.max(0, Math.min(down, cards.length)) });
export const top = (p) => (p && p.c.length ? p.c[p.c.length - 1] : null);
export const upCards = (p) => (p ? p.c.slice(p.d) : []);
export const topUp = (p) => (p && p.c.length > p.d ? p.c[p.c.length - 1] : null);
export const isEmpty = (p) => !p || p.c.length === 0;

// Ops are plain records, so a move is a list of them and undo replays the inverse in reverse.
//   { k: 'mv', f, t, n }  move the top n cards of f onto t (they stay face up)
//   { k: 'fl', p }        turn the top face-down card of p face up
//   { k: 'dl', f, t, n }  take n cards off f one at a time onto t, turning each face up (stock to waste)
//   { k: 'rc', f, t, n }  turn pile f over onto t face down (waste back to stock); n = cards moved
//   { k: 'dd', f, t, n }  like 'dl' but the cards stay face down (rarely needed)
function withPiles(board, ids) {
  const piles = { ...board.piles };
  for (const id of ids) piles[id] = { c: piles[id].c.slice(), d: piles[id].d };
  return { ...board, piles };
}

export function applyOp(board, op) {
  if (op.k === 'mv') {
    const b = withPiles(board, [op.f, op.t]);
    const f = b.piles[op.f], t = b.piles[op.t];
    const moved = f.c.splice(f.c.length - op.n, op.n);
    t.c.push(...moved);
    f.d = Math.min(f.d, f.c.length);
    return b;
  }
  if (op.k === 'fl') {
    const b = withPiles(board, [op.p]);
    const p = b.piles[op.p];
    if (p.d > 0 && p.d === p.c.length) p.d -= 1;
    return b;
  }
  if (op.k === 'dl' || op.k === 'dd') {
    const b = withPiles(board, [op.f, op.t]);
    const f = b.piles[op.f], t = b.piles[op.t];
    for (let i = 0; i < op.n; i++) {
      t.c.push(f.c.pop());
      if (op.k === 'dd') t.d = t.c.length;
    }
    f.d = Math.min(f.d, f.c.length);
    return b;
  }
  if (op.k === 'rc') {
    const b = withPiles(board, [op.f, op.t]);
    const f = b.piles[op.f], t = b.piles[op.t];
    const cards = f.c.splice(0).reverse();
    f.d = 0;
    t.c = cards.concat(t.c);
    t.d = t.c.length;
    return b;
  }
  throw new Error(`bad op ${op.k}`);
}

export function undoOp(board, op) {
  if (op.k === 'mv') {
    const b = withPiles(board, [op.f, op.t]);
    const f = b.piles[op.f], t = b.piles[op.t];
    f.c.push(...t.c.splice(t.c.length - op.n, op.n));
    t.d = Math.min(t.d, t.c.length);
    return b;
  }
  if (op.k === 'fl') {
    const b = withPiles(board, [op.p]);
    b.piles[op.p].d += 1;
    return b;
  }
  if (op.k === 'dl' || op.k === 'dd') {
    const b = withPiles(board, [op.f, op.t]);
    const f = b.piles[op.f], t = b.piles[op.t];
    for (let i = 0; i < op.n; i++) { f.c.push(t.c.pop()); f.d = f.c.length; }
    t.d = Math.min(t.d, t.c.length);
    return b;
  }
  if (op.k === 'rc') {
    const b = withPiles(board, [op.f, op.t]);
    const f = b.piles[op.f], t = b.piles[op.t];
    const cards = t.c.splice(0, op.n).reverse();
    t.d = Math.min(t.d, t.c.length);
    f.c = cards;
    f.d = 0;
    return b;
  }
  throw new Error(`bad op ${op.k}`);
}

export function runOps(board, ops) {
  let b = board;
  for (const op of ops) b = applyOp(b, op);
  return b;
}
export function unrunOps(board, ops) {
  let b = board;
  for (let i = ops.length - 1; i >= 0; i--) b = undoOp(b, ops[i]);
  return b;
}

// After cards leave pile `id`, turn its new top over if it is face down. Returns [op] or [].
export function flipIfNeeded(board, id) {
  const p = board.piles[id];
  return p && p.c.length > 0 && p.d === p.c.length ? [{ k: 'fl', p: id }] : [];
}

// Number of cards on piles whose id starts with 'f' (foundations), and face-down cards outside
// the piles listed in `except` (the stock).
export function foundationCount(board) {
  let n = 0;
  for (const id of Object.keys(board.piles)) if (id[0] === 'f') n += board.piles[id].c.length;
  return n;
}
export function hiddenCount(board, except = ['s']) {
  let n = 0;
  for (const id of Object.keys(board.piles)) if (!except.includes(id)) n += board.piles[id].d;
  return n;
}

// Foundations built up by suit from the ace. Any empty foundation takes any ace.
export function canFound(card, fpile) {
  if (!card) return false;
  const t = top(fpile);
  if (!t) return rank(card) === 1;
  return suit(t) === suit(card) && rank(card) === rank(t) + 1;
}
// The foundation (id) a card would go to: the one already holding its suit, else the first empty.
export function foundationFor(board, card, ids = ['f0', 'f1', 'f2', 'f3']) {
  if (!card) return null;
  let empty = null;
  for (const id of ids) {
    const p = board.piles[id];
    if (!p) continue;
    if (canFound(card, p) && p.c.length) return id;
    if (!p.c.length && empty === null) empty = id;
  }
  return empty !== null && rank(card) === 1 ? empty : null;
}

// What a player may see of a board: face-down cards become null (the count stays).
export function visibleBoard(board) {
  const piles = {};
  for (const [id, p] of Object.entries(board.piles)) {
    const c = p.c.slice();
    for (let i = 0; i < p.d; i++) c[i] = null;
    piles[id] = { c, d: p.d };
  }
  return { piles, x: { ...(board.x || {}) } };
}

// A short stable text for a board (bots use it to notice repeats).
export function boardKey(board) {
  return Object.keys(board.piles).sort().map((id) => `${id}:${board.piles[id].d}:${board.piles[id].c.join(',')}`).join('|');
}

// ---- moves: the shared shape -----------------------------------------------------------------
// { type: 'move', from: <pile id>, to: <pile id>, n: <cards> }  any game
// { type: 'draw' }                                              stock games (deal from the stock)
// { type: 'undo' } | { type: 'auto' } | { type: 'resign' }      handled by the race wrapper
const PILE_RE = /^[a-z][0-9]{0,2}$/;
export function readMove(move, keys) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
  for (const k of Object.keys(move)) if (!keys.includes(k)) return 'bad-move';
  return null;
}
export function readPileMove(board, move) {
  const err = readMove(move, ['type', 'from', 'to', 'n']);
  if (err) return err;
  const { from, to } = move;
  if (typeof from !== 'string' || typeof to !== 'string' || !PILE_RE.test(from) || !PILE_RE.test(to)) return 'bad-move';
  if (!Object.prototype.hasOwnProperty.call(board.piles, from) || !Object.prototype.hasOwnProperty.call(board.piles, to)) return 'bad-pile';
  if (from === to) return 'same-pile';
  const n = move.n === undefined ? 1 : move.n;
  if (!Number.isInteger(n) || n < 1 || n > 52) return 'bad-move';
  const f = board.piles[from];
  if (f.c.length - f.d < n) return 'not-face-up';
  return null;
}

// ---- helpers for boards and bots: where can these cards go ----------------------------------
// spec.check(board, move, opts) is the game's own validator; ids is the list of candidate piles.
// Order of preference: foundation (single card), a non-empty tableau pile, an empty tableau pile,
// a free cell. Returns a move or null.
export function findTarget(spec, board, from, n, opts, { foundation = true } = {}) {
  const ids = spec.pileIds(opts);
  const tries = [];
  if (n === 1 && foundation) for (const id of ids) if (id[0] === 'f') tries.push(id);
  const tabs = ids.filter((id) => id[0] === 't' && id !== from);
  for (const id of tabs) if (board.piles[id].c.length) tries.push(id);
  for (const id of tabs) if (!board.piles[id].c.length) tries.push(id);
  if (n === 1) for (const id of ids) if (id[0] === 'c' && id !== from) tries.push(id);
  for (const to of tries) {
    const mv = { type: 'move', from, to, n };
    if (!spec.check(board, mv, opts)) return mv;
  }
  return null;
}

// Every legal pile move on a board (all run lengths), for hints and bots.
export function allPileMoves(spec, board, opts) {
  const ids = spec.pileIds(opts);
  const out = [];
  for (const from of ids) {
    const p = board.piles[from];
    if (!p || p.c.length <= p.d) continue;
    const maxN = from[0] === 't' ? p.c.length - p.d : 1;
    for (let n = 1; n <= maxN; n++) {
      for (const to of ids) {
        if (to === from) continue;
        const mv = { type: 'move', from, to, n };
        if (!spec.check(board, mv, opts)) out.push(mv);
      }
    }
  }
  return out;
}

// ---- the race wrapper ------------------------------------------------------------------------
// Turns a one-player solitaire (spec) into a 1-4 player rules module (games/README.md contract).
// Everybody gets the same deal and plays their own copy at the same time. Alone there is no clock:
// clear the table or stop. In a race, the first to clear wins at once; otherwise, when the time
// runs out or everyone has stopped, the highest score wins (ties: more cards home, then a draw).
//
// spec = {
//   id, total: 52, options: { game options },
//   pileIds(opts) -> ['s', 'w', 'f0', ...]
//   deal(dealNumber, opts) -> board
//   check(board, move, opts) -> null | 'error-code'        move.type is anything but undo/auto/resign
//   play(board, move, opts) -> { ops, score, x? }         ops include automatic flips; score = delta
//   autoPlan(board, opts) -> [moves] | null               moves that finish the game, if they exist
//   cleared(board) -> bool
//   clearBonus(seconds, opts) -> points                   optional, added once on a clear
//   viewX(board, opts) -> {}                              optional extra facts for the player's view
//   pickDeal(rng, opts) -> dealNumber                     optional (FreeCell picks only solvable deals)
//   found(board) -> number                                 optional; cards sent home (default: f* piles)
//   progress(board) -> number                             optional; grows when the game moves forward
// }
export const RACE_TIMES = [5, 10, 15, 0];
export const UNDO_LIMIT = 500;

function pickOpt(spec, opts, key) {
  const o = spec.options[key];
  const v = opts ? opts[key] : undefined;
  if (v === undefined || v === null) return o.default;
  const n = typeof o.default === 'number' && typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (!o.values.includes(n)) throw new Error(`bad-option-${key}`);
  return n;
}

// Cards sent home; a game may count its own way (Pyramid and TriPeaks count cards cleared).
const foundOf = (spec, b) => (spec.found ? spec.found(b) : foundationCount(b));
const progressOf = (spec, b) => (spec.progress ? spec.progress(b) : foundationCount(b) * 2 - hiddenCount(b));

export function makeRace(spec) {
  const options = { ...spec.options, time: { values: RACE_TIMES, default: 10 } };
  const fullSpec = { ...spec, options };
  const solo = (s) => s.players.length === 1;
  const readOptions = (raw) => {
    const opts = {};
    for (const k of Object.keys(options)) opts[k] = pickOpt(fullSpec, raw, k);
    return opts;
  };

  function rankIds(state, ids) {
    return ids.slice().sort((a, b) => {
      const x = state.boards[a], y = state.boards[b];
      return y.score - x.score || y.found - x.found;
    });
  }

  function finish(state, reason, winnerId) {
    let winners;
    if (winnerId !== undefined) winners = winnerId ? [winnerId] : [];
    else {
      let cand = state.players.filter((id) => state.boards[id].done !== 'left');
      if (solo(state)) cand = cand.filter((id) => state.boards[id].done === 'clear');
      const ranked = rankIds(state, cand);
      const best = ranked[0];
      winners = best ? ranked.filter((id) => state.boards[id].score === state.boards[best].score && state.boards[id].found === state.boards[best].found) : [];
    }
    return { ...state, over: true, reason, winners };
  }

  function allDone(state) {
    return state.players.every((id) => state.boards[id].done);
  }

  function commitBoard(state, id, nb) {
    const next = { ...state, boards: { ...state.boards, [id]: nb } };
    if (nb.done === 'clear') return finish(next, 'clear', id);
    if (allDone(next)) return finish(next, 'stopped');
    return next;
  }

  const rules = {
    id: spec.id,
    minPlayers: 1,
    maxPlayers: 4,
    options,
    spec: fullSpec,

    setup({ players, options: raw = {}, rng = Math.random, now = 0 }) {
      const opts = readOptions(raw);
      const deal = spec.pickDeal ? spec.pickDeal(rng, opts) : newDealNumber(rng);
      return rules.setupDeal({ players, options: opts, deal, now });
    },

    // Same as setup with a chosen deal number (tests, tools, tutorials, a "replay this deal").
    setupDeal({ players, options: raw = {}, deal, now = 0 }) {
      if (!Array.isArray(players) || players.length < 1 || players.length > 4) throw new Error('bad-players');
      const ids = players.map(String);
      if (new Set(ids).size !== ids.length) throw new Error('bad-players');
      if (!Number.isInteger(deal) || deal < 1 || deal > MAX_DEAL) throw new Error('bad-deal');
      const opts = readOptions(raw);
      const start = spec.deal(deal, opts);
      const found = foundOf(spec, start);
      const boards = {};
      for (const id of ids) {
        boards[id] = { b: start, score: 0, moves: 0, found, undo: [], idle: 0, best: progressOf(spec, start), done: null, at: null, last: null, seq: 0 };
      }
      const timed = ids.length > 1 && opts.time > 0;
      return {
        game: spec.id,
        players: ids,
        opts,
        deal,
        startedAt: now,
        endsAt: timed ? now + opts.time * 60000 : null,
        boards,
        over: false,
        reason: null,
        winners: [],
      };
    },

    view(state, playerId) {
      const me = state.players.includes(playerId) ? playerId : null;
      const others = {};
      for (const id of state.players) {
        const pb = state.boards[id];
        others[id] = { found: pb.found, score: pb.score, moves: pb.moves, done: pb.done, at: pb.at };
      }
      let mine = null;
      if (me) {
        const pb = state.boards[me];
        const plan = !pb.done && !state.over ? spec.autoPlan(pb.b, state.opts) : null;
        mine = {
          ...visibleBoard(pb.b),
          score: pb.score,
          moves: pb.moves,
          found: pb.found,
          done: pb.done,
          at: pb.at,
          idle: pb.idle,
          canUndo: !pb.done && !state.over && pb.undo.length > 0,
          canAuto: !!(plan && plan.length),
          seq: pb.seq,
          last: pb.last ? { ...pb.last } : null,
          info: spec.viewX ? spec.viewX(pb.b, state.opts) : {},
        };
      }
      return {
        game: spec.id,
        players: state.players.slice(),
        me,
        opts: { ...state.opts },
        deal: state.deal,
        total: spec.total || 52,
        solo: solo(state),
        startedAt: state.startedAt,
        endsAt: state.endsAt,
        mine,
        progress: others,
        over: state.over,
        reason: state.reason,
        winners: state.winners.slice(),
        lastMove: mine && mine.last ? { ...mine.last } : null,
      };
    },

    actors(state) {
      if (state.over) return [];
      return state.players.filter((id) => !state.boards[id].done);
    },

    validate(state, playerId, move) {
      if (state.over) return 'game-over';
      if (typeof playerId !== 'string' || !state.players.includes(playerId)) return 'not-a-player';
      const pb = state.boards[playerId];
      if (pb.done) return 'finished';
      if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
      if (move.type === 'undo' || move.type === 'auto' || move.type === 'resign') {
        if (Object.keys(move).length !== 1) return 'bad-move';
        if (move.type === 'undo' && !pb.undo.length) return 'nothing-to-undo';
        if (move.type === 'auto') {
          const plan = spec.autoPlan(pb.b, state.opts);
          if (!plan || !plan.length) return 'not-solved-yet';
        }
        return null;
      }
      return spec.check(pb.b, move, state.opts);
    },

    apply(state, playerId, move, ctx = {}) {
      const err = rules.validate(state, playerId, move);
      if (err) throw new Error(err);
      const now = typeof ctx.now === 'number' ? ctx.now : 0;
      if (state.endsAt !== null && now >= state.endsAt) return finish(state, 'time');
      const pb = state.boards[playerId];
      const seq = pb.seq + 1;
      if (move.type === 'resign') {
        return commitBoard(state, playerId, { ...pb, done: 'resign', at: now - state.startedAt, seq, last: { type: 'resign', seq } });
      }
      if (move.type === 'undo') {
        const entry = pb.undo[pb.undo.length - 1];
        const b = { ...unrunOps(pb.b, entry.ops), x: entry.x };
        const nb = { ...pb, b, score: entry.sc, found: foundOf(spec, b), moves: pb.moves + 1, undo: pb.undo.slice(0, -1), idle: pb.idle + 1, seq, last: { type: 'undo', seq, ops: entry.ops } };
        return commitBoard(state, playerId, nb);
      }
      let b = pb.b;
      let score = pb.score;
      const ops = [];
      let x = b.x;
      const plays = move.type === 'auto' ? spec.autoPlan(pb.b, state.opts) : [move];
      for (const m of plays) {
        const e = spec.check(b, m, state.opts);
        if (e) throw new Error(e);
        const r = spec.play(b, m, state.opts);
        b = runOps(b, r.ops);
        if (r.x) b = { ...b, x: r.x };
        ops.push(...r.ops);
        score = Math.max(0, score + (r.score || 0));
      }
      const found = foundOf(spec, b);
      const cleared = spec.cleared(b);
      const elapsed = Math.max(0, now - state.startedAt);
      if (cleared && spec.clearBonus) score += spec.clearBonus(Math.round(elapsed / 1000), state.opts);
      const prog = progressOf(spec, b);
      const better = prog > pb.best;
      const undo = pb.undo.length >= UNDO_LIMIT ? pb.undo.slice(1) : pb.undo.slice();
      undo.push({ ops, sc: pb.score, x });
      const nb = {
        ...pb,
        b,
        score,
        found,
        moves: pb.moves + 1,
        undo: cleared ? [] : undo,
        idle: better ? 0 : pb.idle + 1,
        best: Math.max(pb.best, prog),
        done: cleared ? 'clear' : null,
        at: cleared ? elapsed : null,
        seq,
        last: { type: move.type, seq, ops },
      };
      return commitBoard(state, playerId, nb);
    },

    deadline(state) {
      return state.over ? null : state.endsAt;
    },

    onDeadline(state, ctx = {}) {
      if (state.over || state.endsAt === null) return state;
      if (typeof ctx.now === 'number' && ctx.now < state.endsAt) return state;
      return finish(state, 'time');
    },

    result(state) {
      if (!state.over) return null;
      const scores = {};
      for (const id of state.players) scores[id] = state.boards[id].score;
      return { winners: state.winners.slice(), draw: !solo(state) && state.winners.length !== 1, scores, reason: state.reason };
    },

    removePlayer(state, playerId, ctx = {}) {
      if (state.over || !state.players.includes(playerId)) return state;
      const pb = state.boards[playerId];
      if (pb.done === 'left') return state;
      const now = typeof ctx.now === 'number' ? ctx.now : 0;
      const next = { ...state, boards: { ...state.boards, [playerId]: { ...pb, done: 'left', at: pb.at ?? now - state.startedAt } } };
      const stay = next.players.filter((id) => next.boards[id].done !== 'left');
      if (next.players.length > 1 && stay.length === 1) return finish(next, 'left', stay[0]);
      if (!stay.length) return finish(next, 'left');
      if (allDone(next)) return finish(next, 'stopped');
      return next;
    },
  };
  return rules;
}

// ---- auto-complete helper --------------------------------------------------------------------
// Greedy: keep sending the lowest card that can go home; when nothing can, ask `refill` for one
// more move (Klondike draws from the stock). Returns the move list when it clears the table, else
// null. `sources` lists the piles whose top card may go home.
export function greedyFinish(spec, board, opts, { sources, refill = null, limit = 400 }) {
  let b = board;
  const out = [];
  const total = spec.total || 52;
  let guard = 0;
  while (foundationCount(b) < total && guard++ < limit) {
    let best = null;
    for (const from of sources) {
      const p = b.piles[from];
      const c = topUp(p);
      if (!c) continue;
      const to = foundationFor(b, c);
      if (!to) continue;
      if (!best || rank(c) < best.r) best = { r: rank(c), mv: { type: 'move', from, to, n: 1 } };
    }
    let mv = best ? best.mv : refill ? refill(b) : null;
    if (!mv || spec.check(b, mv, opts)) return null;
    const r = spec.play(b, mv, opts);
    b = runOps(b, r.ops);
    if (r.x) b = { ...b, x: r.x };
    out.push(mv);
  }
  return foundationCount(b) >= total ? out : null;
}
