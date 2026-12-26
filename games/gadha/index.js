// Gadha (Donkey), also played as Gadha Laut or Bhabhi Thulla: the traditional Indian follow-suit
// game where nobody wants to be left holding cards. 3 to 6 players, one 52-card deck dealt out
// completely. Pure rules module (see games/README.md). view() shows a player only their own hand.
//
// Rules as implemented:
// - Deal: every card is dealt, one at a time, starting left of the dealer, so with 5 or 6 players
//   some hands hold one card more. The dealer moves one seat to the left every round.
// - The holder of the ace of spades leads it to open the round. After that the leader may lead any card.
// - Every player who still holds cards plays once to a trick, in seat order from the leader, and
//   must follow the led suit when they can.
// - Everyone followed suit: the trick is complete and its cards are set aside, out of play for the
//   round. The player of the highest card of the led suit leads next.
// - First trick (option "firstTrick", default safe): there is no thulla on the opening trick of a
//   round. Someone with no spades throws any card, the trick is set aside and the ace of spades
//   holder leads again. With "thulla" the opening trick is cut like any other.
// - A player with none of the led suit plays any card: a thulla (a cut). The trick stops at once and
//   the player who played the highest card of the led suit so far picks up every card of that trick
//   into their hand, then leads next.
// - A player with no cards left is safe and takes no further part in the round. The last player
//   still holding cards is the Gadha for that round and gets one gadha point.
// - After the last round the fewest gadha points win; a shared lowest total is shared by everyone on it.
//
// Edge cases (decided here, tested in gadha.test.mjs):
// - Who plays to a trick is fixed when it is led: every player still holding cards at that moment.
//   A player who plays their last card into a trick stays in it until it is resolved; if a thulla
//   then makes them the one to pick up, they take the cards back and are not safe.
// - Players become safe when a trick is resolved and their hand is empty, in the order they played.
// - After a complete trick, if the player of the highest card has just gone out, the lead passes to
//   the next player on their left who still holds cards.
// - If the last two players both empty their hands on the same complete trick, nobody is the Gadha
//   for that round.
// - A thulla on the very first follow: the leader is the only one with the led suit and picks up.
// - Turn timer: when it runs out a card is played automatically (the lowest card of the led suit
//   when you can follow, the highest card in your hand for a thulla, the lowest card for a lead).
// - A player who leaves: their hand is taken out of play (face down, never shown), cards they have
//   already played to the current trick stay. If they were the one to pick up a thulla, those
//   cards are set aside instead and the thulla player leads next (or the next player who holds
//   cards). They cannot win. When only one player is left at the table, that player wins.
// - Safety net: a round is stopped after MAX_TRICKS tricks (picked-up cards can, in theory, keep a
//   round going a very long time). The player holding the most cards is then the Gadha (on a tie,
//   the one whose turn comes first from the current leader).
// - Scores for the platform (higher is better): the number of rounds a player was not the Gadha.
import { makeDeck, shuffle, suitOf, rankValue, isCard, removeOne, sortCards } from '../cards/deck.js';

export const TRICK_MS = 1300;   // a resolved trick stays on the table this long
export const ROUND_MS = 6000;   // round summary before the next deal
export const MAX_TRICKS = 400;  // per round, see the header
export const FIRST_CARD = 'AS';

const OPTIONS = {
  rounds: { values: [1, 3, 5], default: 3 },
  turnSeconds: { values: [15, 30], default: 30 },
  firstTrick: { values: ['safe', 'thulla'], default: 'safe' },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};

// ---- card rules (exported for the bot and tests) ----

// Cards in `hand` that may be played onto `trick` ([{ p, c }]). `first`: the opening lead of a round.
export function legalCards(hand, trick, first = false) {
  if (!trick || trick.length === 0) {
    if (first && hand.includes(FIRST_CARD)) return [FIRST_CARD];
    return hand.slice();
  }
  const led = suitOf(trick[0].c);
  const follow = hand.filter(c => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

// Index in `trick` of the highest card of the led suit (the leader's card at least).
export function highIndex(trick, skip = null) {
  const led = suitOf(trick[0].c);
  let best = -1;
  for (let i = 0; i < trick.length; i++) {
    const t = trick[i];
    if (suitOf(t.c) !== led || (skip && skip.includes(t.p))) continue;
    if (best < 0 || rankValue(t.c) > rankValue(trick[best].c)) best = i;
  }
  return best;
}

// The card played for a player whose time ran out.
export function autoCard(hand, trick, first) {
  const legal = legalCards(hand, trick, first);
  const byRank = legal.slice().sort((a, b) => rankValue(a) - rankValue(b) || (a < b ? -1 : 1));
  if (!trick.length) return byRank[0];
  const led = suitOf(trick[0].c);
  return suitOf(byRank[0]) === led ? byRank[0] : byRank[byRank.length - 1];
}

// ---- helpers on state ----

// True on a round's opening trick when it cannot be cut.
const safeTrick = s => s.firstTrick !== 'thulla' && s.tricksPlayed === 0;

const holding = (s, id) => !s.left.includes(id) && !s.out.includes(id) && s.hands[id].length > 0;

// Players still in the round, in seat order starting at `id` (inclusive).
function activeFrom(s, id) {
  const n = s.players.length;
  const at = Math.max(0, s.players.indexOf(id));
  const out = [];
  for (let k = 0; k < n; k++) {
    const p = s.players[(at + k) % n];
    if (holding(s, p)) out.push(p);
  }
  return out;
}

// The next player after `id` (exclusive, clockwise) still holding cards, or null.
function nextActiveAfter(s, id) {
  const n = s.players.length;
  const at = s.players.indexOf(id);
  for (let k = 1; k <= n; k++) {
    const p = s.players[(at + k) % n];
    if (holding(s, p)) return p;
  }
  return null;
}

const remainingIn = s => s.trickSeats.filter(p => !s.left.includes(p) && !s.trick.some(t => t.p === p));

function startTrick(s, leader, now) {
  return {
    ...s,
    phase: 'play',
    leader,
    turn: leader,
    trick: [],
    trickSeats: activeFrom(s, leader),
    resolved: null,
    deadlineAt: now + s.turnMs,
  };
}

function dealRound(s, round, dealerSeat, rng, now) {
  const seated = s.players.filter(id => !s.left.includes(id));
  const n = s.players.length;
  // Deal order: left of the dealer, round the table, skipping empty seats.
  const order = [];
  for (let k = 1; k <= n; k++) {
    const id = s.players[(dealerSeat + k) % n];
    if (!s.left.includes(id)) order.push(id);
  }
  const deck = shuffle(makeDeck(), rng);
  const hands = {};
  for (const id of s.players) hands[id] = [];
  deck.forEach((c, i) => { hands[order[i % order.length]].push(c); });
  for (const id of seated) hands[id] = sortCards(hands[id]);
  const voids = {};
  const known = {};
  for (const id of s.players) { voids[id] = []; known[id] = []; }
  const opener = seated.find(id => hands[id].includes(FIRST_CARD));
  const base = {
    ...s,
    round,
    dealer: dealerSeat,
    hands,
    out: [],
    gone: [],
    removed: 0,
    voids,
    known,
    first: true,
    tricksPlayed: 0,
    lastTrick: null,
  };
  return startTrick(base, opener, now);
}

function doPlay(s, id, card, now) {
  const hands = { ...s.hands, [id]: removeOne(s.hands[id], card) };
  const known = s.known[id].includes(card) ? { ...s.known, [id]: removeOne(s.known[id], card) } : s.known;
  const trick = [...s.trick, { p: id, c: card }];
  const next = { ...s, hands, known, trick, first: false };
  const led = suitOf(trick[0].c);
  if (trick.length > 1 && suitOf(card) !== led && !safeTrick(s)) return resolve(next, 'thulla', now);
  const rest = remainingIn(next);
  if (!rest.length) return resolve(next, 'clear', now);
  return { ...next, turn: rest[0], deadlineAt: now + s.turnMs };
}

// Decide what happens to the trick; the cards move when the pause ends (collect).
function resolve(s, kind, now) {
  let to = null;
  if (kind === 'clear') {
    const i = highIndex(s.trick);
    to = s.trick[i].p;
  } else {
    // Only a player still at the table can pick up.
    const i = highIndex(s.trick, s.left);
    to = i >= 0 ? s.trick[i].p : null;
  }
  const by = kind === 'thulla' ? s.trick[s.trick.length - 1].p : null;
  return { ...s, phase: 'trick', turn: null, resolved: { kind, to, by }, deadlineAt: now + TRICK_MS };
}

function collect(s, now) {
  const { kind, by } = s.resolved;
  let { to } = s.resolved;
  const cards = s.trick.map(t => t.c);
  const led = suitOf(cards[0]);
  let hands = s.hands;
  let gone = s.gone;
  let voids = s.voids;
  let known = s.known;
  if (kind === 'thulla' && to && s.left.includes(to)) to = null; // the picker left during the pause
  if (kind === 'thulla') voids = { ...voids, [by]: voids[by].includes(led) ? voids[by] : [...voids[by], led] };
  // A safe first trick: whoever threw another suit showed they have none of the led one.
  if (kind === 'clear') {
    for (const t of s.trick) {
      if (suitOf(t.c) !== led && !voids[t.p].includes(led)) voids = { ...voids, [t.p]: [...voids[t.p], led] };
    }
  }
  let pickedUp = false;
  if (kind === 'thulla' && to) {
    hands = { ...hands, [to]: sortCards([...hands[to], ...cards]) };
    known = { ...known, [to]: sortCards([...known[to], ...cards]) };
    const got = new Set(cards.map(suitOf));
    voids = { ...voids, [to]: voids[to].filter(x => !got.has(x)) };
    pickedUp = true;
  } else {
    gone = [...gone, ...cards];
  }
  const out = [...s.out];
  for (const t of s.trick) {
    if (!out.includes(t.p) && !s.left.includes(t.p) && hands[t.p].length === 0) out.push(t.p);
  }
  const lastTrick = { cards: s.trick.map(t => ({ p: t.p, c: t.c })), kind, to: pickedUp ? to : null, by };
  let next = { ...s, hands, gone, voids, known, out, trick: [], resolved: null, lastTrick, tricksPlayed: s.tricksPlayed + 1 };
  const active = next.players.filter(p => holding(next, p));
  if (active.length <= 1) return endRound(next, active[0] || null, now);
  if (next.tricksPlayed >= MAX_TRICKS) {
    const order = activeFrom(next, s.leader);
    const most = order.reduce((a, b) => (next.hands[b].length > next.hands[a].length ? b : a));
    return endRound(next, most, now);
  }
  // Who leads: the picker, else the highest card of the led suit, else the thulla player;
  // if that player is out of cards (or left), the next player on their left who holds cards.
  const want = pickedUp ? to : kind === 'clear' ? to : by;
  const leader = want && holding(next, want) ? want : nextActiveAfter(next, want || s.leader);
  return startTrick(next, leader, now);
}

function endRound(s, gadhaId, now) {
  const gadha = gadhaId ? { ...s.gadha, [gadhaId]: s.gadha[gadhaId] + 1 } : s.gadha;
  // Safe players in the order they went out, then the Gadha (if any).
  const history = [...s.history, { round: s.round, gadha: gadhaId, order: [...s.out] }];
  return { ...s, gadha, history, phase: 'roundEnd', turn: null, trick: [], trickSeats: [], resolved: null, deadlineAt: now + ROUND_MS };
}

function nextRound(s, rng, now) {
  const seated = s.players.filter(id => !s.left.includes(id));
  if (s.round >= s.rounds || seated.length < 2) return { ...s, phase: 'over', turn: null, deadlineAt: null };
  const n = s.players.length;
  let d = s.dealer;
  for (let k = 1; k <= n; k++) {
    const id = s.players[(s.dealer + k) % n];
    if (!s.left.includes(id)) { d = (s.dealer + k) % n; break; }
  }
  return dealRound(s, s.round + 1, d, rng, now);
}

function winnersOf(s) {
  if (s.forcedWinner) return { winners: [s.forcedWinner], draw: false };
  const stay = s.players.filter(id => !s.left.includes(id));
  if (!stay.length) return { winners: [], draw: true };
  const best = Math.min(...stay.map(id => s.gadha[id]));
  const top = stay.filter(id => s.gadha[id] === best);
  if (top.length === stay.length && stay.length > 1) return { winners: [], draw: true };
  return { winners: top, draw: false };
}

// Higher is better for the platform: rounds survived without being the Gadha.
function safeScores(s) {
  const scores = {};
  for (const id of s.players) scores[id] = s.history.length - s.gadha[id];
  return scores;
}

const rules = {
  id: 'gadha',
  minPlayers: 3,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.slice(0, 6).map(String) : [];
    if (ids.length < 3 || new Set(ids).size !== ids.length) throw new Error('gadha needs 3 to 6 distinct players');
    const gadha = {};
    for (const id of ids) gadha[id] = 0;
    const base = {
      players: ids,
      rounds: pickOpt(options, 'rounds'),
      turnMs: pickOpt(options, 'turnSeconds') * 1000,
      firstTrick: pickOpt(options, 'firstTrick'),
      gadha,
      history: [],
      left: [],
      forcedWinner: null,
    };
    const dealer = Math.min(ids.length - 1, Math.floor(rng() * ids.length));
    return dealRound(base, 1, dealer, rng, now);
  },

  view(state, playerId) {
    const s = state;
    const me = s.players.includes(playerId) ? playerId : null;
    const handCounts = {};
    const voids = {};
    const known = {};
    const gadha = {};
    for (const id of s.players) {
      handCounts[id] = s.hands[id].length;
      voids[id] = s.voids[id].slice();
      known[id] = id === me ? [] : s.known[id].slice();
      gadha[id] = s.gadha[id];
    }
    const myTurn = me !== null && s.phase === 'play' && s.turn === me && !s.left.includes(me);
    const over = s.phase === 'over';
    return {
      players: [...s.players],
      rounds: s.rounds,
      round: s.round,
      phase: s.phase,
      turnMs: s.turnMs,
      dealer: s.players[s.dealer],
      leader: s.leader,
      turn: s.turn,
      first: s.first,
      safeTrick: safeTrick(s),
      hand: me ? s.hands[me].slice() : null,
      handCounts,
      out: [...s.out],
      trick: s.trick.map(t => ({ p: t.p, c: t.c })),
      trickSeats: [...s.trickSeats],
      resolved: s.resolved ? { ...s.resolved } : null,
      lastTrick: s.lastTrick ? { ...s.lastTrick, cards: s.lastTrick.cards.map(t => ({ p: t.p, c: t.c })) } : null,
      gone: s.gone.slice(),
      removed: s.removed,
      voids,
      known,
      tricksPlayed: s.tricksPlayed,
      legal: myTurn ? legalCards(s.hands[me], s.trick, s.first) : [],
      gadha,
      scores: safeScores(s),
      history: s.history.map(h => ({ round: h.round, gadha: h.gadha, order: [...h.order] })),
      left: [...s.left],
      deadline: over ? null : s.deadlineAt,
      ...(over ? winnersOf(s) : { winners: [], draw: false }),
    };
  },

  actors(state) {
    if (state.phase !== 'play' || !state.turn || state.left.includes(state.turn)) return [];
    return [state.turn];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (typeof playerId !== 'string' || !state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    if (move.type !== 'play') return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 2 || !Object.prototype.hasOwnProperty.call(move, 'card')) return 'bad-move';
    if (state.phase !== 'play') return 'wrong-phase';
    if (state.out.includes(playerId)) return 'already-safe';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!isCard(move.card) || move.card === 'JK') return 'bad-card';
    const hand = state.hands[playerId];
    if (!hand.includes(move.card)) return 'not-in-hand';
    if (!legalCards(hand, state.trick, state.first).includes(move.card)) {
      return state.trick.length ? 'must-follow-suit' : 'must-lead-ace-spades';
    }
    return null;
  },

  apply(state, playerId, move, { now }) {
    return doPlay(state, playerId, move.card, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    const s = state;
    if (s.phase === 'play') {
      if (!s.turn) return s;
      return doPlay(s, s.turn, autoCard(s.hands[s.turn], s.trick, s.first), now);
    }
    if (s.phase === 'trick') return collect(s, now);
    if (s.phase === 'roundEnd') return nextRound(s, rng, now);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const { winners, draw } = winnersOf(state);
    return { winners, draw, scores: safeScores(state) };
  },

  removePlayer(state, playerId, { now }) {
    const s0 = state;
    if (s0.phase === 'over' || !s0.players.includes(playerId) || s0.left.includes(playerId)) return s0;
    const left = [...s0.left, playerId];
    const stay = s0.players.filter(id => !left.includes(id));
    const removed = s0.removed + s0.hands[playerId].length;
    let s = {
      ...s0,
      left,
      removed,
      hands: { ...s0.hands, [playerId]: [] },
      known: { ...s0.known, [playerId]: [] },
    };
    if (stay.length <= 1) {
      return { ...s, phase: 'over', turn: null, trick: [], trickSeats: [], resolved: null, deadlineAt: null, forcedWinner: stay[0] || null };
    }
    if (s.phase !== 'play') return s; // 'trick': collect() handles a picker who left; 'roundEnd': next deal skips them
    if (s.trick.length) {
      const rest = remainingIn(s);
      if (!rest.length) return resolve(s, 'clear', now);
      return s.turn === playerId ? { ...s, turn: rest[0], deadlineAt: now + s.turnMs } : s;
    }
    // Nothing played yet in this trick.
    const active = s.players.filter(p => holding(s, p));
    if (active.length <= 1) return endRound(s, active[0] || null, now);
    const leader = s.leader === playerId ? nextActiveAfter(s, playerId) : s.leader;
    // The opening ace may have left with the hand: then any card may open.
    const first = s.first && active.some(p => s.hands[p].includes(FIRST_CARD));
    return { ...startTrick(s, leader, now), first, deadlineAt: s.leader === playerId ? now + s.turnMs : s.deadlineAt };
  },
};

export default rules;
