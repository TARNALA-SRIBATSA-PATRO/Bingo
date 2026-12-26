// Crazy Eights rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// Standard 52-card deck (games/cards/deck.js). Play a card that matches the suit in force or the
// rank of the top card; 8s are wild and name the next suit. Cannot or will not play: draw one card
// (option: draw until one is playable) and you may play that card, otherwise the turn passes.
// Optional power cards: 2 = next player draws two (stackable with another 2), Q = skip the next
// player, A = reverse direction (with two players it skips, like Q).
// Round winner scores the cards left in the other hands: 8 = 50, J/Q/K/10 = 10, A = 1, others pip.

import { SUITS, makeDeck, shuffle, rankOf, suitOf, isCard, removeOne } from '../cards/deck.js';

export const ROUND_PAUSE_MS = 4500;

const OPTIONS = {
  rounds: { values: [1, 3], default: 1 },
  turnTime: { values: [15, 30], default: 15 },
  power: { values: [0, 1], default: 1 },
  drawUntil: { values: [0, 1], default: 0 },
  // With power cards on: may a 2 be played on a pending draw-two to pass it on (default yes)?
  stack: { values: [0, 1], default: 1 },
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

export function cardPoints(card) {
  const r = rankOf(card);
  if (r === '8') return 50;
  if (r === 'J' || r === 'Q' || r === 'K' || r === '10') return 10;
  if (r === 'A') return 1;
  return Number(r);
}

// Is `card` a legal play on a table showing `top` with `suit` in force (ignores penalty and draw state)?
export function matches(card, top, suit) {
  const r = rankOf(card);
  return r === '8' || suitOf(card) === suit || r === rankOf(top);
}

// Cards of `hand` that may be played right now, given the public table facts.
export function playableCards(hand, { top, suit, pending = 0, drew = false, drawnCard = null, stack = 1 }) {
  if (drew) return drawnCard && hand.includes(drawnCard) && fits(drawnCard, top, suit, pending, stack) ? [drawnCard] : [];
  return [...new Set(hand.filter((c) => fits(c, top, suit, pending, stack)))];
}
function fits(card, top, suit, pending, stack = 1) {
  if (pending > 0) return !!stack && rankOf(card) === '2';
  return matches(card, top, suit);
}

// Older saved states have no stack option: stacking was always on.
const stackOn = (state) => (state.options.stack === undefined ? 1 : state.options.stack);

function next(state, from, k = 1) {
  const n = state.players.length;
  const i = state.players.indexOf(from);
  return state.players[(((i + state.dir * k) % n) + n) % n];
}

function supply(state) {
  return state.stock.length + Math.max(0, state.discard.length - 1);
}

// Take one card from the stock (reshuffling the discard pile under the top card when it runs out).
function drawOne(state, rng) {
  if (!state.stock.length && state.discard.length > 1) {
    const top = state.discard.pop();
    state.stock = shuffle(state.discard, rng);
    state.discard = [top];
  }
  return state.stock.length ? state.stock.pop() : null;
}

function startTurn(state, id, now) {
  state.turn = id;
  state.drew = false;
  state.drawnCard = null;
  state.deadline = now + state.options.turnTime * 1000;
}

function startRound(state, round, rng, now) {
  const n = state.players.length;
  const handSize = n >= 5 ? 5 : 7;
  let stock = shuffle(makeDeck(), rng);
  state.hands = {};
  for (const p of state.players) state.hands[p] = [];
  for (let k = 0; k < handSize; k++) for (const p of state.players) state.hands[p].push(stock.pop());
  // The starter card is never an 8: any 8 on top goes back under the stock.
  const buried = [];
  while (stock.length && rankOf(stock[stock.length - 1]) === '8') buried.push(stock.pop());
  const top = stock.pop();
  stock = buried.concat(stock);
  state.stock = stock;
  state.discard = [top];
  state.suit = suitOf(top);
  state.dir = 1;
  state.pending = 0;
  state.stall = 0;
  state.round = round;
  state.phase = 'play';
  state.roundWinner = null;
  state.roundPoints = 0;
  state.reveal = null;
  state.lastMove = null;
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
  if (state.roundsPlayed >= state.options.rounds) return finishMatch(state);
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

function endTurn(state, from, now, skip = 0) {
  startTurn(state, next(state, from, 1 + skip), now);
  return state;
}

// Play a validated card.
function doPlay(state, pid, card, suit, now, auto) {
  state.hands[pid] = removeOne(state.hands[pid], card);
  state.discard.push(card);
  const rank = rankOf(card);
  state.suit = rank === '8' ? suit : suitOf(card);
  state.stall = 0;
  state.moves += 1;
  state.lastMove = { type: 'play', by: pid, card, suit: state.suit, auto: !!auto, seq: state.moves };
  if (!state.hands[pid].length) return endRound(state, pid, now);
  let skip = 0;
  if (state.options.power) {
    if (rank === '2') state.pending += 2;
    else if (rank === 'Q') skip = 1;
    else if (rank === 'A') {
      if (state.players.length === 2) skip = 1;
      else state.dir = -state.dir;
    }
  }
  return endTurn(state, pid, now, skip);
}

function doDraw(state, pid, rng, now, auto) {
  state.moves += 1;
  state.stall = 0;
  if (state.pending > 0) {
    let got = 0;
    for (let k = 0; k < state.pending; k++) {
      const c = drawOne(state, rng);
      if (c === null) break;
      state.hands[pid].push(c);
      got++;
    }
    state.pending = 0;
    state.lastMove = { type: 'draw', by: pid, count: got, penalty: true, auto: !!auto, seq: state.moves };
    return endTurn(state, pid, now);
  }
  let got = 0, found = null;
  const limit = state.options.drawUntil ? 60 : 1;
  for (let k = 0; k < limit; k++) {
    const c = drawOne(state, rng);
    if (c === null) break;
    state.hands[pid].push(c);
    got++;
    if (matches(c, state.discard[state.discard.length - 1], state.suit)) { found = c; break; }
  }
  state.lastMove = { type: 'draw', by: pid, count: got, penalty: false, auto: !!auto, seq: state.moves };
  if (!found || auto) return endTurn(state, pid, now);
  // The drawn card may be played now (or the turn passed).
  state.drew = true;
  state.drawnCard = found;
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

function doPass(state, pid, now, auto) {
  state.moves += 1;
  const cannotDraw = !state.drew && supply(state) === 0;
  if (cannotDraw) state.stall += 1; else state.stall = 0;
  state.lastMove = { type: 'pass', by: pid, auto: !!auto, seq: state.moves };
  if (state.stall >= state.players.length) return endRound(state, blockedWinner(state), now, true);
  return endTurn(state, pid, now);
}

const game = {
  id: 'crazy8',
  minPlayers: 2,
  maxPlayers: 5,
  options: OPTIONS,

  setup({ players, options = {}, rng = Math.random, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 5) throw new Error('bad-players');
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
      timeouts: Object.fromEntries(ids.map((p) => [p, 0])),
      winner: null,
      draw: false,
      left: [],
      blocked: false,
    };
    return startRound(state, 1, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const top = state.discard[state.discard.length - 1];
    const myHand = me && state.hands[me] ? state.hands[me].slice() : null;
    const myTurn = state.phase === 'play' && me && state.turn === me;
    const ctx = { top, suit: state.suit, pending: state.pending, drew: state.drew, drawnCard: state.drawnCard, stack: stackOn(state) };
    const counts = {};
    for (const p of state.players) counts[p] = state.hands[p].length;
    const v = {
      phase: state.phase,
      players: state.players.slice(),
      turn: state.turn,
      dir: state.dir,
      round: state.round,
      rounds: state.options.rounds,
      options: { ...state.options },
      turnTime: state.options.turnTime,
      counts,
      stockCount: state.stock.length,
      discardCount: state.discard.length,
      top,
      recent: state.discard.slice(-3),
      suit: state.suit,
      pending: state.pending,
      drew: !!state.drew,
      hand: myHand,
      drawnCard: myTurn ? state.drawnCard : null,
      playable: myTurn ? playableCards(myHand, ctx) : [],
      canDraw: !!(myTurn && !state.drew && (supply(state) > 0 || state.pending > 0)),
      canPass: !!(myTurn && (state.drew || supply(state) === 0)),
      scores: { ...state.scores },
      history: state.history.map((h) => ({ ...h })),
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      roundWinner: state.roundWinner,
      roundPoints: state.roundPoints,
      blocked: !!state.blocked,
      // Once a round is over nothing is secret any more: show everyone's leftover cards.
      reveal: state.phase !== 'play' && state.reveal ? clone(state.reveal) : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      left: state.left.slice(),
    };
    return v;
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
    const top = state.discard[state.discard.length - 1];
    if (move.type === 'draw' || move.type === 'pass') {
      if (keys.length !== 1) return 'bad-move';
      if (move.type === 'draw') {
        if (state.drew) return 'already-drew';
        if (state.pending === 0 && supply(state) === 0) return 'nothing-to-draw';
        return null;
      }
      if (state.pending > 0) return stackOn(state) ? 'must-draw-or-stack' : 'must-draw';
      if (!state.drew && supply(state) > 0) return 'draw-first';
      return null;
    }
    if (move.type !== 'play') return 'bad-move';
    for (const k of keys) if (k !== 'type' && k !== 'card' && k !== 'suit') return 'bad-move';
    if (!isCard(move.card) || move.card === 'JK') return 'bad-card';
    if (!state.hands[playerId].includes(move.card)) return 'not-in-hand';
    if (state.drew && move.card !== state.drawnCard) return 'only-drawn-card';
    if (state.pending > 0) {
      if (!stackOn(state)) return 'must-draw';
      if (rankOf(move.card) !== '2') return 'must-draw-or-stack';
    }
    else if (!matches(move.card, top, state.suit)) return 'no-match';
    if (rankOf(move.card) === '8') {
      if (!SUITS.includes(move.suit)) return 'need-suit';
    } else if ('suit' in move) return 'bad-move';
    return null;
  },

  apply(state, playerId, move, { rng = Math.random, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    if (move.type === 'play') return doPlay(s, playerId, move.card, move.suit, now, false);
    if (move.type === 'draw') return doDraw(s, playerId, rng, now, false);
    return doPass(s, playerId, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Turn timeout: the player draws (the penalty, or one card / until playable) and loses the turn;
  // after drawing a playable card the turn simply passes. A cleared stock means a plain pass.
  onDeadline(state, { rng = Math.random, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startRound(s, s.round + 1, rng, now);
    const pid = s.turn;
    s.timeouts[pid] += 1;
    if (s.pending > 0 || (!s.drew && supply(s) > 0)) return doDraw(s, pid, rng, now, true);
    return doPass(s, pid, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const top = Math.max(...state.players.map((p) => state.scores[p]));
    return {
      winners: state.winner ? [state.winner] : state.players.filter((p) => state.scores[p] === top && !state.left.includes(p)),
      draw: state.draw,
      scores: { ...state.scores },
    };
  },

  removePlayer(state, playerId, { rng = Math.random, now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const wasTurn = s.turn === playerId;
    const after = s.players.length > 1 ? next(s, playerId, 1) : null;
    // Their cards go back under the stock so nothing disappears.
    s.stock = s.hands[playerId].concat(s.stock);
    delete s.hands[playerId];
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
