// Hearts: 3 to 5 players (4 is the usual table), lowest score wins. Pure rules module
// (see games/README.md). view() shows a player only their own hand and their own pass.
//
// Rules as implemented:
// - Deck: 4 players use all 52 cards (13 each); 3 players drop the 2 of diamonds (17 each);
//   5 players drop the 2 of diamonds and the 2 of clubs (10 each).
// - Passing: before each hand everyone picks 3 cards at once, without seeing anyone else's pick.
//   4 players: left, right, across, no pass, and round again. 3 players: left, right, none.
//   5 players: left, right, two left, two right, none.
// - The holder of the lowest club in the deck (the 2, or the 3 with five players) leads it.
// - Follow the led suit. No heart and no queen of spades on the first trick unless you hold
//   nothing else. Hearts cannot be led until a heart has been played, unless you hold only hearts.
// - Each heart is 1 point, the queen of spades 13. Taking all 26 (shooting the moon) scores you 0
//   and everyone else 26, or with moon: 'subtract', takes 26 off your total instead.
// - When someone reaches the target (50 or 100) the lowest total wins; while the lowest total is
//   shared, another hand is played.
// - Timer: when it runs out the pass or card is chosen automatically. A player who leaves keeps
//   the seat and is played for.
import { makeDeck, shuffle, suitOf, rankValue, isCard, removeOne, sortCards, containsAll } from '../cards/deck.js';
import { isObj, pickOption, trickWinnerIndex } from '../tricks/common.js';

export const TRICK_MS = 1100;
export const ROUND_MS = 6500;
export const PASS_EXTRA_MS = 15000;
export const MAX_HANDS = 60; // safety stop for a table that never ends
export const QUEEN = 'QS';

const OPTIONS = {
  target: { values: [50, 100], default: 100 },
  turnSeconds: { values: [15, 30], default: 30 },
  moon: { values: ['add', 'subtract'], default: 'add' },
};

const PASS_CYCLE = { 3: [1, 2, 0], 4: [1, 3, 2, 0], 5: [1, 4, 2, 3, 0] };

// Seats to the left the pass goes in hand number `round` (from 1); 0 means no pass.
export const passOffset = (n, round) => PASS_CYCLE[n][(round - 1) % PASS_CYCLE[n].length];
export const deckFor = n => makeDeck().filter(c => !((n === 3 && c === '2D') || (n === 5 && (c === '2D' || c === '2C'))));
export const openCard = n => (n === 5 ? '3C' : '2C');
export const pointsOf = c => (c === QUEEN ? 13 : suitOf(c) === 'H' ? 1 : 0);

// Cards of `hand` playable onto `trick`. `ctx` = { first, broken, open }.
export function legalCards(hand, trick, { first = false, broken = false, open = '2C' } = {}) {
  if (!trick.length) {
    if (first) return hand.includes(open) ? [open] : hand.slice();
    if (broken) return hand.slice();
    const other = hand.filter(c => suitOf(c) !== 'H');
    return other.length ? other : hand.slice();
  }
  const led = suitOf(trick[0].c);
  const follow = hand.filter(c => suitOf(c) === led);
  if (follow.length) return follow;
  if (first) {
    const safe = hand.filter(c => pointsOf(c) === 0);
    if (safe.length) return safe;
  }
  return hand.slice();
}

// Points added to the totals for one hand: `taken` is each player's points this hand.
export function handScores(players, taken, rule = 'add') {
  const moon = players.find(id => taken[id] === 26) || null;
  const out = {};
  for (const id of players) {
    if (!moon) out[id] = taken[id];
    else if (rule === 'subtract') out[id] = id === moon ? -26 : 0;
    else out[id] = id === moon ? 0 : 26;
  }
  return { points: out, moon };
}

// The three most awkward cards: the automatic pass for a timeout or an absent player.
export function quickPass(hand) {
  const spades = hand.filter(c => suitOf(c) === 'S' && rankValue(c) < 12).length;
  const danger = c => {
    const s = suitOf(c);
    const v = rankValue(c);
    if (s === 'S') return v >= 12 && spades < 4 ? 40 + v : v >= 12 ? v - 6 : 0;
    return v + (s === 'H' ? 3 : 0);
  };
  return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3);
}

const lowestCard = cards => cards.slice().sort((a, b) => pointsOf(a) - pointsOf(b) || rankValue(a) - rankValue(b))[0];

const ctxOf = state => ({ first: state.tricks.length === 0, broken: state.broken, open: openCard(state.players.length) });
const nextSeat = (state, seat, k = 1) => (seat + k) % state.players.length;

const zeros = players => Object.fromEntries(players.map(id => [id, 0]));

function startPlay(state, hands, now) {
  const open = openCard(state.players.length);
  const lead = state.players.findIndex(id => hands[id].includes(open));
  return { ...state, hands, phase: 'play', turn: lead, leader: lead, trick: [], deadlineAt: now + state.turnMs };
}

function startHand(state, round, rng, now) {
  const n = state.players.length;
  const deck = shuffle(deckFor(n), rng);
  const each = deck.length / n;
  const hands = {};
  const sent = {};
  const received = {};
  state.players.forEach((id, i) => {
    hands[id] = sortCards(deck.slice(i * each, (i + 1) * each));
    sent[id] = null;
    received[id] = [];
  });
  const base = {
    ...state, round, hands, sent, received, taken: zeros(state.players), trick: [], tricks: [],
    broken: false, trickWinner: null,
  };
  if (passOffset(n, round) === 0) return settle(startPlay(base, hands, now), now);
  return settle({ ...base, phase: 'pass', turn: null, leader: null, deadlineAt: now + state.turnMs + PASS_EXTRA_MS }, now);
}

function addAuto(state, id, auto) {
  return auto ? { ...state.autoCount, [id]: (state.autoCount[id] || 0) + 1 } : state.autoCount;
}

function doPass(state, id, cards, auto, now) {
  const sent = { ...state.sent, [id]: cards.slice() };
  const autoCount = addAuto(state, id, auto);
  if (!state.players.every(p => sent[p])) return { ...state, sent, autoCount };
  // Everyone has chosen: exchange all at once.
  const off = passOffset(state.players.length, state.round);
  const hands = {};
  const received = {};
  state.players.forEach((p, i) => {
    let h = state.hands[p];
    for (const c of sent[p]) h = removeOne(h, c);
    hands[p] = h;
    received[p] = sent[state.players[nextSeat(state, i, state.players.length - off)]].slice();
  });
  for (const p of state.players) hands[p] = sortCards([...hands[p], ...received[p]]);
  return startPlay({ ...state, sent, received, autoCount }, hands, now);
}

function doPlay(state, seat, card, auto, now) {
  const id = state.players[seat];
  const hands = { ...state.hands, [id]: removeOne(state.hands[id], card) };
  const trick = [...state.trick, { p: id, c: card }];
  const autoCount = addAuto(state, id, auto);
  const broken = state.broken || suitOf(card) === 'H';
  const base = { ...state, hands, trick, autoCount, broken };
  if (trick.length < state.players.length) return { ...base, turn: nextSeat(state, seat), deadlineAt: now + state.turnMs };
  const w = trick[trickWinnerIndex(trick)].p;
  return { ...base, phase: 'trick', turn: null, trickWinner: w, deadlineAt: now + TRICK_MS };
}

function collectTrick(state, now) {
  const w = state.trickWinner;
  const taken = { ...state.taken, [w]: state.taken[w] + state.trick.reduce((a, t) => a + pointsOf(t.c), 0) };
  const tricks = [...state.tricks, { leader: state.trick[0].p, cards: state.trick, winner: w }];
  if (state.hands[w].length) {
    const seat = state.players.indexOf(w);
    return settle({ ...state, taken, tricks, trick: [], trickWinner: null, phase: 'play', leader: seat, turn: seat, deadlineAt: now + state.turnMs }, now);
  }
  const { points, moon } = handScores(state.players, taken, state.moon);
  const totals = { ...state.totals };
  for (const id of state.players) totals[id] += points[id];
  const history = [...state.history, { round: state.round, points, moon }];
  return { ...state, taken, tricks, trick: [], trickWinner: null, phase: 'roundEnd', turn: null, totals, history, deadlineAt: now + ROUND_MS };
}

// Automatic action for `id` (timeout or a player who left).
function autoAct(state, id, now) {
  if (state.phase === 'pass') return doPass(state, id, quickPass(state.hands[id]), true, now);
  const seat = state.turn;
  const legal = legalCards(state.hands[id], state.trick, ctxOf(state));
  return doPlay(state, seat, lowestCard(legal), true, now);
}

// Seats whose player left act at once, so the table never waits on an empty chair.
function settle(state, now) {
  let s = state;
  for (let guard = 0; guard < 80; guard++) {
    if (!s.left.length) return s;
    if (s.phase === 'pass') {
      const id = s.left.find(p => !s.sent[p]);
      if (!id) return s;
      s = autoAct(s, id, now);
    } else if (s.phase === 'play' && s.left.includes(s.players[s.turn])) {
      s = autoAct(s, s.players[s.turn], now);
    } else return s;
  }
  return s;
}

function standing(state) {
  if (state.forcedWinner) return { winners: [state.forcedWinner], draw: false };
  const best = Math.min(...state.players.map(id => state.totals[id]));
  const top = state.players.filter(id => state.totals[id] === best);
  return top.length === 1 ? { winners: top, draw: false } : { winners: [], draw: true };
}

const gameEnds = state => {
  if (state.round >= MAX_HANDS) return true;
  if (!state.players.some(id => state.totals[id] >= state.target)) return false;
  return !standing(state).draw;
};

const rules = {
  id: 'hearts',
  minPlayers: 3,
  maxPlayers: 5,
  defaultPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 3 || ids.length > 5 || new Set(ids).size !== ids.length) throw new Error('hearts needs 3 to 5 distinct players');
    const base = {
      players: ids,
      target: pickOption(OPTIONS, options, 'target'),
      turnMs: pickOption(OPTIONS, options, 'turnSeconds') * 1000,
      moon: pickOption(OPTIONS, options, 'moon'),
      totals: zeros(ids),
      autoCount: zeros(ids),
      history: [],
      left: [],
      forcedWinner: null,
    };
    return startHand(base, 1, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const n = state.players.length;
    const off = passOffset(n, state.round);
    const seat = me ? state.players.indexOf(me) : -1;
    const handCounts = {};
    const passed = {};
    for (const id of state.players) { handCounts[id] = state.hands[id].length; passed[id] = Boolean(state.sent[id]); }
    const inPlay = state.phase === 'play' || state.phase === 'trick';
    const myTurn = me !== null && state.phase === 'play' && state.players[state.turn] === me && !state.left.includes(me);
    return {
      players: [...state.players],
      phase: state.phase,
      round: state.round,
      target: state.target,
      moon: state.moon,
      turnMs: state.turnMs,
      open: openCard(n),
      passOffset: off,
      passTo: me && off ? state.players[(seat + off) % n] : null,
      passed,
      sent: me && state.sent[me] ? state.sent[me].slice() : [],
      // New cards are only ever shown to their new owner, and only once the exchange happened.
      received: me && state.phase !== 'pass' ? state.received[me].slice() : [],
      hand: me ? state.hands[me].slice() : null,
      handCounts,
      turn: state.phase === 'play' ? state.players[state.turn] : null,
      leader: inPlay && state.leader !== null ? state.players[state.leader] : null,
      trick: state.trick.map(t => ({ p: t.p, c: t.c })),
      trickWinner: state.trickWinner,
      tricks: state.tricks.map(t => ({ leader: t.leader, winner: t.winner, cards: t.cards.map(x => ({ p: x.p, c: x.c })) })),
      broken: state.broken,
      legal: myTurn ? legalCards(state.hands[me], state.trick, ctxOf(state)) : [],
      taken: { ...state.taken },
      scores: { ...state.totals },
      history: state.history.map(h => ({ round: h.round, points: { ...h.points }, moon: h.moon })),
      left: [...state.left],
      deadline: state.phase === 'over' ? null : state.deadlineAt,
      ...(state.phase === 'over' ? standing(state) : { winners: [], draw: false }),
    };
  },

  actors(state) {
    if (state.phase === 'pass') return state.players.filter(id => !state.sent[id] && !state.left.includes(id));
    if (state.phase !== 'play') return [];
    const id = state.players[state.turn];
    return state.left.includes(id) ? [] : [id];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const keys = Object.keys(move);
    const hand = state.hands[playerId];
    if (move.type === 'pass') {
      if (keys.length !== 2 || !keys.includes('cards')) return 'bad-move';
      if (state.phase !== 'pass') return 'wrong-phase';
      if (state.sent[playerId]) return 'already-passed';
      const c = move.cards;
      if (!Array.isArray(c) || c.length !== 3 || !c.every(x => isCard(x) && x !== 'JK') || new Set(c).size !== 3) return 'pick-three';
      if (!containsAll(hand, c)) return 'not-in-hand';
      return null;
    }
    if (move.type === 'play') {
      if (keys.length !== 2 || !keys.includes('card')) return 'bad-move';
      if (state.phase !== 'play') return 'wrong-phase';
      if (state.players[state.turn] !== playerId) return 'not-your-turn';
      if (!isCard(move.card) || move.card === 'JK') return 'bad-card';
      if (!hand.includes(move.card)) return 'not-in-hand';
      const ctx = ctxOf(state);
      if (legalCards(hand, state.trick, ctx).includes(move.card)) return null;
      if (state.trick.length) {
        const led = suitOf(state.trick[0].c);
        return hand.some(c => suitOf(c) === led) ? 'must-follow-suit' : 'no-points-first';
      }
      return ctx.first ? 'lead-open-card' : 'hearts-not-broken';
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { now }) {
    const s = move.type === 'pass'
      ? doPass(state, playerId, move.cards, false, now)
      : doPlay(state, state.players.indexOf(playerId), move.card, false, now);
    return settle(s, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'pass') {
      let s = state;
      for (const id of state.players) if (s.phase === 'pass' && !s.sent[id]) s = autoAct(s, id, now);
      return settle(s, now);
    }
    if (state.phase === 'play') return settle(autoAct(state, state.players[state.turn], now), now);
    if (state.phase === 'trick') return collectTrick(state, now);
    if (state.phase === 'roundEnd') {
      if (gameEnds(state)) return { ...state, phase: 'over', turn: null, deadlineAt: null };
      return startHand(state, state.round + 1, rng, now);
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { ...standing(state), scores: { ...state.totals } };
  },

  // The seat stays (the deal needs every hand) and is played automatically. When only one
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

export default rules;
