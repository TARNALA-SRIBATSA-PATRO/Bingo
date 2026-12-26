// Rang Rush rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// An original colour-matching shedding game (the Crazy Eights / Mau-Mau family) with its own deck,
// names and twists. 112 cards:
//   four colours: M marigold, P peacock, R rose, L leaf
//   per colour: numbers 1-9 twice (no zero), and twice each of
//     S Ruko (skip the next player), U Ulta (reverse; a skip with two players),
//     D +2 (next player draws two), H Dhaal (shield: blocks any draw penalty aimed at you)
//   wilds: W Rang Badlo x4 (choose the colour), T Toofan x4 (choose the colour, next player draws four)
// Card ids are short strings: colour + face ('M7', 'PS', 'RU', 'LD', 'MH'), and 'W' / 'T' for wilds.
//
// A turn: play a card of the colour in force or with the same face as the top card, or a wild.
// Facing a draw penalty you may only answer with a Dhaal (always) or, with stacking on, another
// +2 or Toofan (the total passes on); otherwise you draw the penalty and your turn ends.
// Nothing to play: draw one card; if it fits you may play it, otherwise the turn passes.
// Last card: a play that leaves you one card must be called (tap the Last card key with the play,
// or right after it). Until you call, any other player can catch you, and the next move by anyone
// else (a play, a draw, a pass, a timeout) catches you too: you draw two.
// The first empty hand wins the round and scores everyone else's cards.

export const ROUND_PAUSE_MS = 5000;
export const COLORS = ['M', 'P', 'R', 'L'];
export const HAND_SIZE = 7;
export const CALL_PENALTY = 2;
export const MAX_ROUNDS = 15;
const FACES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'U', 'D', 'H'];

const OPTIONS = {
  target: { values: [0, 100, 200], default: 0 }, // 0 = a single round
  stacking: { values: [0, 1], default: 1 },
  turnTime: { values: [15, 20, 30], default: 20 },
};

const clone = (s) => JSON.parse(JSON.stringify(s));

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (typeof raw === 'boolean') raw = raw ? 1 : 0;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

// ---- cards -------------------------------------------------------------------------------------
export const isWild = (c) => c === 'W' || c === 'T';
export const colorOf = (c) => (isWild(c) ? null : c[0]);
export const faceOf = (c) => (isWild(c) ? c : c[1]);
export const isDrawCard = (c) => c === 'T' || (!isWild(c) && c[1] === 'D');
export const drawValue = (c) => (c === 'T' ? 4 : !isWild(c) && c[1] === 'D' ? 2 : 0);
export function isCard(c) {
  if (c === 'W' || c === 'T') return true;
  return typeof c === 'string' && c.length === 2 && COLORS.includes(c[0]) && FACES.includes(c[1]);
}

// The full ordered deck: per colour 1-9 twice, then two each of S, U, D, H; then 4 W and 4 T.
export function makeDeck() {
  const out = [];
  for (const col of COLORS) {
    for (let n = 1; n <= 9; n++) out.push(col + n, col + n);
    for (const f of ['S', 'U', 'D', 'H']) out.push(col + f, col + f);
  }
  for (let k = 0; k < 4; k++) out.push('W');
  for (let k = 0; k < 4; k++) out.push('T');
  return out;
}

const pickIndex = (rng, n) => Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));
export function shuffle(cards, rng) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = pickIndex(rng, i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function removeOne(hand, card) {
  const i = hand.indexOf(card);
  if (i < 0) return null;
  return hand.slice(0, i).concat(hand.slice(i + 1));
}

// Points a card is worth in the winner's count.
export function cardPoints(c) {
  if (c === 'T') return 50;
  if (c === 'W') return 40;
  const f = c[1];
  if (f === 'S' || f === 'U' || f === 'D' || f === 'H') return 20;
  return Number(f);
}

// Is `card` a legal play given the table (top card, colour in force, pending penalty, stacking)?
export function fits(card, { top, color, pending = 0, stacking = 1 }) {
  if (pending > 0) return faceOf(card) === 'H' || (!!stacking && isDrawCard(card));
  if (isWild(card)) return true;
  return colorOf(card) === color || (!isWild(top) && faceOf(card) === faceOf(top));
}

// Cards of `hand` that may be played right now (unique ids).
export function playableCards(hand, ctx) {
  if (!hand) return [];
  if (ctx.drew) return ctx.drawnCard && hand.includes(ctx.drawnCard) && fits(ctx.drawnCard, ctx) ? [ctx.drawnCard] : [];
  return [...new Set(hand.filter((c) => fits(c, ctx)))];
}

// ---- state helpers -----------------------------------------------------------------------------
function next(state, from, k = 1) {
  const n = state.players.length;
  const i = state.players.indexOf(from);
  return state.players[(((i + state.dir * k) % n) + n) % n];
}
const tableCtx = (state) => ({
  top: state.discard[state.discard.length - 1],
  color: state.color,
  pending: state.pending,
  stacking: state.options.stacking,
  drew: state.drew,
  drawnCard: state.drawnCard,
});
const supply = (state) => state.stock.length + Math.max(0, state.discard.length - 1);

// One card from the stock; when it runs out the discard pile (all but the top card) is shuffled in.
function drawOne(state, rng) {
  if (!state.stock.length && state.discard.length > 1) {
    const top = state.discard.pop();
    state.stock = shuffle(state.discard, rng);
    state.discard = [top];
    state.reshuffles += 1;
  }
  return state.stock.length ? state.stock.pop() : null;
}
function drawInto(state, pid, n, rng) {
  let got = 0;
  for (let k = 0; k < n; k++) {
    const c = drawOne(state, rng);
    if (c === null) break;
    state.hands[pid].push(c);
    got++;
  }
  return got;
}
// A player's "last card" call only stands while they hold exactly one card.
function tidyCalls(state) {
  for (const p of Object.keys(state.called)) if (!state.hands[p] || state.hands[p].length !== 1) delete state.called[p];
}

function startTurn(state, id, now) {
  state.turn = id;
  state.drew = false;
  state.drawnCard = null;
  state.deadline = now + state.options.turnTime * 1000;
}

function startRound(state, round, rng, now) {
  const n = state.players.length;
  let stock = shuffle(makeDeck(), rng);
  state.hands = {};
  for (const p of state.players) state.hands[p] = [];
  for (let k = 0; k < HAND_SIZE; k++) for (const p of state.players) state.hands[p].push(stock.pop());
  // The first card is always a number card: anything else goes back under the stock.
  const buried = [];
  while (stock.length && (isWild(stock[stock.length - 1]) || !/[1-9]/.test(stock[stock.length - 1][1]))) buried.push(stock.pop());
  const top = stock.pop();
  stock = buried.concat(stock);
  state.stock = stock;
  state.discard = [top];
  state.color = colorOf(top);
  state.dir = 1;
  state.pending = 0;
  state.stall = 0;
  state.round = round;
  state.phase = 'play';
  state.roundWinner = null;
  state.roundPoints = 0;
  state.blocked = false;
  state.reveal = null;
  state.lastMove = null;
  state.exposed = null;
  state.called = {};
  startTurn(state, state.players[(round - 1) % n], now);
  return state;
}

function finishMatch(state) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  const top = Math.max(...state.players.map((p) => state.scores[p]));
  const tied = state.players.filter((p) => state.scores[p] === top);
  if (tied.length === 1) { state.winner = tied[0]; state.draw = false; }
  else { state.winner = null; state.draw = true; }
  return state;
}

function endRound(state, winner, now, blocked = false) {
  let points = 0;
  for (const p of state.players) if (p !== winner) points += state.hands[p].reduce((a, c) => a + cardPoints(c), 0);
  state.scores[winner] += points;
  state.roundWinner = winner;
  state.roundPoints = points;
  state.blocked = blocked;
  state.reveal = clone(state.hands);
  state.history.push({ round: state.round, winner, points, blocked });
  state.roundsPlayed += 1;
  state.turn = null;
  state.drew = false;
  state.drawnCard = null;
  state.exposed = null;
  state.pending = 0;
  const target = state.options.target;
  if (!target || state.scores[winner] >= target || state.roundsPlayed >= MAX_ROUNDS) return finishMatch(state);
  state.phase = 'between';
  state.deadline = now + ROUND_PAUSE_MS;
  return state;
}

function blockedWinner(state) {
  const total = (p) => state.hands[p].reduce((a, c) => a + cardPoints(c), 0);
  let best = state.players[0];
  for (const p of state.players) {
    const a = state.hands[p].length, b = state.hands[best].length;
    if (a < b || (a === b && total(p) < total(best))) best = p;
  }
  return best;
}

// Any move other than a call or a catch closes the window: an uncalled last card draws two first.
function settleExposure(state, rng) {
  const x = state.exposed;
  if (!x) return null;
  state.exposed = null;
  if (state.called[x] || !state.hands[x]) return null;
  const got = drawInto(state, x, CALL_PENALTY, rng);
  tidyCalls(state);
  return { id: x, count: got };
}

function doPlay(state, pid, move, rng, now) {
  const forgot = settleExposure(state, rng);
  const { card } = move;
  // The penalty may have been the player's own (they had to call first); the card is still in hand.
  state.hands[pid] = removeOne(state.hands[pid], card);
  state.discard.push(card);
  state.color = isWild(card) ? move.color : colorOf(card);
  state.stall = 0;
  state.moves += 1;
  const face = faceOf(card);
  let blockedN = 0;
  if (face === 'H' && state.pending > 0) { blockedN = state.pending; state.pending = 0; }
  const stacked = state.pending > 0 && isDrawCard(card);
  state.pending += drawValue(card);
  const left = state.hands[pid].length;
  if (left === 1 && move.call === true) state.called[pid] = true;
  tidyCalls(state);
  state.lastMove = { type: 'play', by: pid, card, color: state.color, call: left === 1 && move.call === true, blockedN, stacked, auto: false, seq: state.moves };
  if (forgot) state.lastMove.forgot = forgot;
  if (left === 0) {
    // A +2 or Toofan as the last card still lands: the next player draws before the count.
    if (state.pending > 0) {
      const victim = next(state, pid, 1);
      const got = drawInto(state, victim, state.pending, rng);
      state.lastMove.finalHit = { id: victim, count: got };
      state.pending = 0;
    }
    return endRound(state, pid, now);
  }
  if (left === 1 && !state.called[pid]) state.exposed = pid;
  let skip = 0;
  if (face === 'S') skip = 1;
  else if (face === 'U') {
    if (state.players.length === 2) skip = 1;
    else state.dir = -state.dir;
  }
  startTurn(state, next(state, pid, 1 + skip), now);
  return state;
}

function doDraw(state, pid, rng, now, auto) {
  const forgot = settleExposure(state, rng);
  state.moves += 1;
  state.stall = 0;
  if (state.pending > 0) {
    const got = drawInto(state, pid, state.pending, rng);
    state.pending = 0;
    tidyCalls(state);
    state.lastMove = { type: 'draw', by: pid, count: got, penalty: true, auto: !!auto, seq: state.moves };
    if (forgot) state.lastMove.forgot = forgot;
    startTurn(state, next(state, pid, 1), now);
    return state;
  }
  const c = drawOne(state, rng);
  if (c !== null) state.hands[pid].push(c);
  tidyCalls(state);
  state.lastMove = { type: 'draw', by: pid, count: c === null ? 0 : 1, penalty: false, auto: !!auto, seq: state.moves };
  if (forgot) state.lastMove.forgot = forgot;
  if (c === null || auto || !fits(c, tableCtx(state))) {
    startTurn(state, next(state, pid, 1), now);
    return state;
  }
  // The drawn card may be played now, or the turn passed.
  state.drew = true;
  state.drawnCard = c;
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

function doPass(state, pid, rng, now, auto) {
  const forgot = settleExposure(state, rng);
  state.moves += 1;
  const cannotDraw = !state.drew && supply(state) === 0;
  if (cannotDraw) state.stall += 1; else state.stall = 0;
  state.lastMove = { type: 'pass', by: pid, auto: !!auto, seq: state.moves };
  if (forgot) state.lastMove.forgot = forgot;
  if (state.stall >= state.players.length) return endRound(state, blockedWinner(state), now, true);
  startTurn(state, next(state, pid, 1), now);
  return state;
}

function doCall(state, pid) {
  state.moves += 1;
  state.called[pid] = true;
  state.exposed = null;
  state.lastMove = { type: 'call', by: pid, seq: state.moves };
  return state;
}

function doCatch(state, pid, rng) {
  const target = state.exposed;
  state.exposed = null;
  state.moves += 1;
  const got = drawInto(state, target, CALL_PENALTY, rng);
  tidyCalls(state);
  state.lastMove = { type: 'catch', by: pid, target, count: got, seq: state.moves };
  return state;
}

const game = {
  id: 'rangrush',
  minPlayers: 2,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options = {}, rng = Math.random, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 6) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options[k]);
    const state = {
      players: ids,
      options: opts,
      scores: Object.fromEntries(ids.map((p) => [p, 0])),
      roundsPlayed: 0,
      history: [],
      moves: 0,
      reshuffles: 0,
      timeouts: Object.fromEntries(ids.map((p) => [p, 0])),
      winner: null,
      draw: false,
      left: [],
    };
    return startRound(state, 1, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const top = state.discard[state.discard.length - 1];
    const myHand = me && state.hands[me] ? state.hands[me].slice() : null;
    const playing = state.phase === 'play';
    const myTurn = playing && me && state.turn === me;
    const counts = {};
    for (const p of state.players) counts[p] = state.hands[p].length;
    return {
      phase: state.phase,
      players: state.players.slice(),
      turn: state.turn,
      dir: state.dir,
      round: state.round,
      target: state.options.target,
      options: { ...state.options },
      turnTime: state.options.turnTime,
      counts,
      stockCount: state.stock.length,
      discardCount: state.discard.length,
      top,
      recent: state.discard.slice(-3),
      color: state.color,
      pending: state.pending,
      drew: !!(myTurn && state.drew),
      hand: myHand,
      drawnCard: myTurn ? state.drawnCard : null,
      playable: myTurn ? playableCards(myHand, tableCtx(state)) : [],
      canDraw: !!(myTurn && !state.drew && (supply(state) > 0 || state.pending > 0)),
      canPass: !!(myTurn && state.pending === 0 && (state.drew || supply(state) === 0)),
      exposed: playing ? state.exposed : null,
      canCall: !!(playing && me && state.exposed === me),
      canCatch: !!(playing && me && state.exposed && state.exposed !== me),
      called: Object.keys(state.called).filter((p) => state.called[p]),
      scores: { ...state.scores },
      history: state.history.map((h) => ({ ...h })),
      lastMove: state.lastMove ? clone(state.lastMove) : null,
      roundWinner: state.roundWinner,
      roundPoints: state.roundPoints,
      blocked: !!state.blocked,
      // Once a round is over nothing is secret any more: everyone's leftover cards are shown.
      reveal: state.phase !== 'play' && state.reveal ? clone(state.reveal) : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      left: state.left.slice(),
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'play') return 'round-over';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    // A last-card call and a catch may come from anyone at any moment of the round.
    if (move.type === 'call' || move.type === 'catch') {
      if (keys.length !== 1) return 'bad-move';
      if (move.type === 'call') return state.exposed === playerId ? null : 'cannot-call';
      return state.exposed && state.exposed !== playerId ? null : 'nothing-to-catch';
    }
    if (state.turn !== playerId) return 'not-your-turn';
    if (move.type === 'draw' || move.type === 'pass') {
      if (keys.length !== 1) return 'bad-move';
      if (move.type === 'draw') {
        if (state.drew) return 'already-drew';
        if (state.pending === 0 && supply(state) === 0) return 'nothing-to-draw';
        return null;
      }
      if (state.pending > 0) return 'must-take-penalty';
      if (!state.drew && supply(state) > 0) return 'draw-first';
      return null;
    }
    if (move.type !== 'play') return 'bad-move';
    for (const k of keys) if (k !== 'type' && k !== 'card' && k !== 'color' && k !== 'call') return 'bad-move';
    if (!isCard(move.card)) return 'bad-card';
    if (!state.hands[playerId].includes(move.card)) return 'not-in-hand';
    if ('call' in move) {
      if (typeof move.call !== 'boolean') return 'bad-move';
      if (move.call && state.hands[playerId].length !== 2) return 'cannot-call';
    }
    if (state.drew && move.card !== state.drawnCard) return 'only-drawn-card';
    if (state.pending > 0) { if (!fits(move.card, tableCtx(state))) return 'must-take-penalty'; }
    else if (!fits(move.card, tableCtx(state))) return 'no-match';
    if (isWild(move.card)) {
      if (!COLORS.includes(move.color)) return 'need-color';
    } else if ('color' in move) return 'bad-move';
    return null;
  },

  apply(state, playerId, move, { rng = Math.random, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    if (move.type === 'call') return doCall(s, playerId);
    if (move.type === 'catch') return doCatch(s, playerId, rng);
    if (move.type === 'play') return doPlay(s, playerId, move, rng, now);
    if (move.type === 'draw') return doDraw(s, playerId, rng, now, false);
    return doPass(s, playerId, rng, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Turn timeout: the player takes the penalty, or draws one card and loses the turn; after drawing
  // a playable card the turn simply passes. Nothing left to draw: a plain pass.
  onDeadline(state, { rng = Math.random, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startRound(s, s.round + 1, rng, now);
    const pid = s.turn;
    s.timeouts[pid] = (s.timeouts[pid] || 0) + 1;
    if (s.pending > 0 || (!s.drew && supply(s) > 0)) return doDraw(s, pid, rng, now, true);
    return doPass(s, pid, rng, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const top = Math.max(...state.players.map((p) => state.scores[p]));
    return {
      winners: state.winner ? [state.winner] : state.players.filter((p) => state.scores[p] === top),
      draw: state.draw,
      scores: { ...state.scores },
    };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const wasTurn = s.turn === playerId;
    const after = s.players.length > 1 ? next(s, playerId, 1) : null;
    // Their cards go back under the stock so nothing disappears.
    s.stock = (s.hands[playerId] || []).concat(s.stock);
    delete s.hands[playerId];
    delete s.called[playerId];
    if (s.exposed === playerId) s.exposed = null;
    s.players = s.players.filter((p) => p !== playerId);
    if (s.reveal) delete s.reveal[playerId];
    if (s.players.length < 2) {
      s.phase = 'over';
      s.turn = null;
      s.deadline = null;
      s.winner = s.players[0] || null;
      s.draw = false;
      return s;
    }
    if (s.phase === 'play' && wasTurn) {
      s.pending = 0;
      startTurn(s, after, now);
    }
    return s;
  },
};

export default game;
