// Call Break: four players, 13 cards each from one deck, spades are always trumps.
// Pure rules module (see games/README.md). view() shows a player only their own hand.
//
// Rules as implemented (the common Indian / Nepali table rules):
// - Deal: the dealer moves one seat to the left every round. A deal where any hand has no spade,
//   or no card above 10 (J, Q, K, A), is thrown in and dealt again.
// - Bidding: starting left of the dealer, each player calls once, 1 to 8 tricks (room option: 1 to 13,
//   as many apps allow). Bids are public.
// - Play: the player left of the dealer leads the first trick; the winner of a trick leads the next.
//   Spades may be led at any time.
//   1. If you hold the led suit you must play it. If the trick has not been trumped, you must also
//      play a card higher than the highest card of the led suit so far, when you hold one.
//   2. If you hold none of the led suit you must play a spade when you hold one. If spades are
//      already in the trick, you must beat the highest spade when you can; if you cannot beat it,
//      you may play any card.
//   3. The highest spade wins the trick; with no spade, the highest card of the led suit wins.
// - Scoring per round: made your bid = bid + 0.1 for every extra trick (bid 3, took 5 = 3.2).
//   Fell short = minus the bid. Scores are kept in tenths internally (integers), shown as decimals.
// - After the last round the highest total wins; a shared top total is a draw.
// - Turn timer: when it runs out a bid or a card is chosen automatically (a simple estimate for the
//   bid, the lowest legal card for play). A player who leaves keeps the seat and plays this way.
import { SUITS, makeDeck, shuffle, suitOf, rankValue, isCard, removeOne, sortCards } from '../cards/deck.js';

export const TRICK_MS = 1400;  // a finished trick stays on the table this long (the gather animation ends at ~1.37 s)
export const ROUND_MS = 5500;  // round summary before the next deal
export const MIN_BID = 1;
export const MAX_BID = 8;      // default highest call
export const MAX_BID_HIGH = 13; // option

const OPTIONS = {
  rounds: { values: [3, 5], default: 5 },
  turnSeconds: { values: [15, 30], default: 30 },
  maxBid: { values: [8, 13], default: 8 },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};

// ---- card rules (exported for the bot and tests) ----

// Cards in `hand` that may be played onto `trick` ([{ p, c }]).
export function legalCards(hand, trick) {
  if (!trick || trick.length === 0) return hand.slice();
  const led = suitOf(trick[0].c);
  let highLed = 0;
  let highTrump = 0;
  for (const t of trick) {
    const s = suitOf(t.c);
    const v = rankValue(t.c);
    if (s === led && v > highLed) highLed = v;
    if (s === 'S' && v > highTrump) highTrump = v;
  }
  const trumped = led !== 'S' && highTrump > 0;
  const follow = hand.filter(c => suitOf(c) === led);
  if (follow.length) {
    if (trumped) return follow;
    const higher = follow.filter(c => rankValue(c) > highLed);
    return higher.length ? higher : follow;
  }
  const spades = hand.filter(c => suitOf(c) === 'S');
  if (spades.length) {
    if (!trumped) return spades;
    const over = spades.filter(c => rankValue(c) > highTrump);
    if (over.length) return over;
  }
  return hand.slice();
}

// Why `card` is not legal (assumes it is in hand and not in legalCards).
function illegalReason(hand, trick, card) {
  const led = suitOf(trick[0].c);
  const s = suitOf(card);
  if (hand.some(c => suitOf(c) === led)) return s === led ? 'must-play-higher' : 'must-follow-suit';
  const trumped = led !== 'S' && trick.some(t => suitOf(t.c) === 'S');
  if (s === 'S') return 'must-overtrump';
  return trumped ? 'must-overtrump' : 'must-trump';
}

// Index in `trick` of the winning card.
export function trickWinnerIndex(trick) {
  const led = suitOf(trick[0].c);
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    const a = trick[i].c;
    const b = trick[best].c;
    const sa = suitOf(a);
    const sb = suitOf(b);
    if (sa === sb) { if (rankValue(a) > rankValue(b)) best = i; }
    else if (sa === 'S') best = i;
    else if (sa === led && sb !== 'S' && sb !== led) best = i;
  }
  return best;
}

// Round points in tenths: made = bid*10 + overtricks, short = -bid*10.
export const roundPoints10 = (bid, won) => (won >= bid ? bid * 10 + (won - bid) : -bid * 10);

// Simple trick estimate used for timed-out or absent players (the bot has its own learned one).
export function quickBid(hand) {
  let t = 0;
  const bySuit = { S: [], H: [], D: [], C: [] };
  for (const c of hand) bySuit[suitOf(c)].push(rankValue(c));
  for (const s of ['H', 'D', 'C']) {
    const r = bySuit[s];
    if (r.includes(14)) t += 1;
    if (r.includes(13) && r.length >= 2 && r.length <= 5) t += 0.6;
  }
  const sp = bySuit.S;
  for (const v of sp) if (v >= 13) t += 1; else if (v === 12 && sp.length >= 3) t += 0.6;
  t += Math.max(0, sp.length - 3) * 0.8;
  return Math.min(MAX_BID, Math.max(MIN_BID, Math.round(t)));
}

function lowestCard(cards) {
  // Prefer a non-spade, then the lowest rank.
  return cards.slice().sort((a, b) => ((suitOf(a) === 'S') - (suitOf(b) === 'S')) || rankValue(a) - rankValue(b))[0];
}

// ---- state transitions ----

const seatAfter = (i, k = 1) => (i + k) % 4;

function dealHands(players, rng) {
  for (let tries = 0; tries < 60; tries++) {
    const deck = shuffle(makeDeck(), rng);
    const hands = {};
    players.forEach((id, i) => { hands[id] = sortCards(deck.slice(i * 13, i * 13 + 13)); });
    const ok = players.every(id => hands[id].some(c => suitOf(c) === 'S') && hands[id].some(c => rankValue(c) > 10));
    if (ok) return hands;
  }
  // Practically unreachable; fall back to the last deal.
  const deck = shuffle(makeDeck(), rng);
  const hands = {};
  players.forEach((id, i) => { hands[id] = sortCards(deck.slice(i * 13, i * 13 + 13)); });
  return hands;
}

function startRound(state, round, dealer, rng, now) {
  const zero = {};
  const bids = {};
  for (const id of state.players) { zero[id] = 0; bids[id] = null; }
  const first = seatAfter(dealer);
  return settle({
    ...state,
    round,
    dealer,
    phase: 'bid',
    hands: dealHands(state.players, rng),
    bids,
    won: zero,
    turn: first,
    leader: first,
    trick: [],
    tricks: [],
    deadlineAt: now + state.turnMs,
  }, now);
}

function doBid(state, seat, n, auto, now) {
  const id = state.players[seat];
  const bids = { ...state.bids, [id]: n };
  const autos = auto ? { ...state.autoCount, [id]: (state.autoCount[id] || 0) + 1 } : state.autoCount;
  const next = seatAfter(seat);
  const done = state.players.every(p => bids[p] !== null);
  if (done) {
    return { ...state, bids, autoCount: autos, phase: 'play', turn: state.leader, trick: [], deadlineAt: now + state.turnMs };
  }
  return { ...state, bids, autoCount: autos, turn: next, deadlineAt: now + state.turnMs };
}

function doPlay(state, seat, card, auto, now) {
  const id = state.players[seat];
  const hands = { ...state.hands, [id]: removeOne(state.hands[id], card) };
  const trick = [...state.trick, { p: id, c: card }];
  const autos = auto ? { ...state.autoCount, [id]: (state.autoCount[id] || 0) + 1 } : state.autoCount;
  if (trick.length < 4) {
    return { ...state, hands, trick, autoCount: autos, turn: seatAfter(seat), deadlineAt: now + state.turnMs };
  }
  const w = trick[trickWinnerIndex(trick)].p;
  return { ...state, hands, trick, autoCount: autos, phase: 'trick', turn: null, trickWinner: w, deadlineAt: now + TRICK_MS };
}

function collectTrick(state, now) {
  const w = state.trickWinner;
  const leaderId = state.trick[0].p;
  const won = { ...state.won, [w]: state.won[w] + 1 };
  const tricks = [...state.tricks, { leader: leaderId, cards: state.trick, winner: w }];
  if (tricks.length < 13) {
    const seat = state.players.indexOf(w);
    return settle({ ...state, won, tricks, trick: [], trickWinner: null, phase: 'play', leader: seat, turn: seat, deadlineAt: now + state.turnMs }, now);
  }
  // Round over: score it.
  const points10 = {};
  const totals10 = { ...state.totals10 };
  for (const id of state.players) {
    points10[id] = roundPoints10(state.bids[id], won[id]);
    totals10[id] += points10[id];
  }
  const history = [...state.history, { round: state.round, bids: { ...state.bids }, won, points10 }];
  return { ...state, won, tricks, trick: [], trickWinner: null, phase: 'roundEnd', turn: null, totals10, history, deadlineAt: now + ROUND_MS };
}

// Automatic action for the seat to move (timeout or a player who left).
function autoAct(state, now) {
  const seat = state.turn;
  const id = state.players[seat];
  if (state.phase === 'bid') return doBid(state, seat, quickBid(state.hands[id]), true, now);
  if (state.phase === 'play') {
    const legal = legalCards(state.hands[id], state.trick);
    return doPlay(state, seat, lowestCard(legal), true, now);
  }
  return state;
}

// Players who left are played for at once, so the table never waits on an empty seat.
function settle(state, now) {
  let s = state;
  for (let guard = 0; guard < 60; guard++) {
    if ((s.phase !== 'bid' && s.phase !== 'play') || s.turn === null) return s;
    if (!s.left.includes(s.players[s.turn])) return s;
    s = autoAct(s, now);
  }
  return s;
}

function winnersOf(state) {
  if (state.forcedWinner) return { winners: [state.forcedWinner], draw: false, top: [state.forcedWinner] };
  const best = Math.max(...state.players.map(id => state.totals10[id]));
  const top = state.players.filter(id => state.totals10[id] === best);
  return top.length === 1 ? { winners: top, draw: false, top } : { winners: [], draw: true, top };
}

const toScore = t10 => Math.round(t10) / 10;

const rules = {
  id: 'callbreak',
  minPlayers: 4,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.slice(0, 4).map(String) : [];
    if (ids.length !== 4 || new Set(ids).size !== 4) throw new Error('callbreak needs four distinct players');
    const totals10 = {};
    const autoCount = {};
    for (const id of ids) { totals10[id] = 0; autoCount[id] = 0; }
    const base = {
      players: ids,
      rounds: pickOpt(options, 'rounds'),
      turnMs: pickOpt(options, 'turnSeconds') * 1000,
      maxBid: pickOpt(options, 'maxBid'),
      totals10,
      autoCount,
      history: [],
      left: [],
      forcedWinner: null,
      trickWinner: null,
    };
    // The first dealer is drawn with the rng; it then moves one seat each round.
    const dealer = Math.min(3, Math.floor(rng() * 4));
    return startRound(base, 1, dealer, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const handCounts = {};
    for (const id of state.players) handCounts[id] = state.hands[id].length;
    const myTurn = me !== null && state.turn !== null && state.players[state.turn] === me && !state.left.includes(me);
    const scores = {};
    for (const id of state.players) scores[id] = toScore(state.totals10[id]);
    return {
      players: [...state.players],
      rounds: state.rounds,
      round: state.round,
      phase: state.phase,
      turnMs: state.turnMs,
      maxBid: state.maxBid || MAX_BID,
      dealer: state.players[state.dealer],
      leader: state.players[state.leader],
      turn: state.turn === null ? null : state.players[state.turn],
      hand: me ? state.hands[me].slice() : null,
      handCounts,
      bids: { ...state.bids },
      won: { ...state.won },
      trick: state.trick.map(t => ({ p: t.p, c: t.c })),
      trickWinner: state.trickWinner,
      tricks: state.tricks.map(t => ({ leader: t.leader, winner: t.winner, cards: t.cards.map(x => ({ p: x.p, c: x.c })) })),
      legal: myTurn && state.phase === 'play' ? legalCards(state.hands[me], state.trick) : [],
      scores,
      history: state.history.map(h => {
        const points = {};
        for (const id of state.players) points[id] = toScore(h.points10[id]);
        return { round: h.round, bids: { ...h.bids }, won: { ...h.won }, points };
      }),
      left: [...state.left],
      deadline: state.phase === 'over' ? null : state.deadlineAt,
      ...(state.phase === 'over' ? winnersOf(state) : { winners: [], draw: false }),
    };
  },

  actors(state) {
    if ((state.phase !== 'bid' && state.phase !== 'play') || state.turn === null) return [];
    const id = state.players[state.turn];
    return state.left.includes(id) ? [] : [id];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const keys = Object.keys(move);
    const mine = state.turn !== null && state.players[state.turn] === playerId;
    if (move.type === 'bid') {
      if (keys.length !== 2 || !keys.includes('n')) return 'bad-move';
      if (state.phase !== 'bid') return 'wrong-phase';
      if (!mine) return 'not-your-turn';
      if (!Number.isInteger(move.n) || move.n < MIN_BID || move.n > (state.maxBid || MAX_BID)) return 'bad-bid';
      return null;
    }
    if (move.type === 'play') {
      if (keys.length !== 2 || !keys.includes('card')) return 'bad-move';
      if (state.phase !== 'play') return 'wrong-phase';
      if (!mine) return 'not-your-turn';
      if (!isCard(move.card) || move.card === 'JK') return 'bad-card';
      const hand = state.hands[playerId];
      if (!hand.includes(move.card)) return 'not-in-hand';
      if (!legalCards(hand, state.trick).includes(move.card)) return illegalReason(hand, state.trick, move.card);
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { now }) {
    const seat = state.players.indexOf(playerId);
    const s = move.type === 'bid' ? doBid(state, seat, move.n, false, now) : doPlay(state, seat, move.card, false, now);
    return settle(s, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'bid' || state.phase === 'play') return settle(autoAct(state, now), now);
    if (state.phase === 'trick') return collectTrick(state, now);
    if (state.phase === 'roundEnd') {
      if (state.round >= state.rounds) return { ...state, phase: 'over', turn: null, deadlineAt: null };
      return startRound(state, state.round + 1, seatAfter(state.dealer), rng, now);
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const { winners, draw } = winnersOf(state);
    const scores = {};
    for (const id of state.players) scores[id] = toScore(state.totals10[id]);
    return { winners, draw, scores };
  },

  // The seat stays (Call Break needs four hands) and is played automatically. When only one
  // player is still at the table, the game ends and that player wins.
  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const left = [...state.left, playerId];
    const stay = state.players.filter(id => !left.includes(id));
    if (stay.length <= 1) {
      return { ...state, left, phase: 'over', turn: null, trick: [], deadlineAt: null, forcedWinner: stay[0] || null };
    }
    return settle({ ...state, left }, now);
  },
};

export { SUITS };
export default rules;
