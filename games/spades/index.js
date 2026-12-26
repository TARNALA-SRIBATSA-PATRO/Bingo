// Spades: four players in two partnerships (seats 1 and 3 against seats 2 and 4), spades are
// always trumps. Pure rules module (see games/README.md). view() shows a player only their own hand.
//
// Rules as implemented:
// - 13 cards each. The dealer moves one seat every hand. Starting left of the dealer each player
//   bids once, 0 to 13; 0 is "nil" (I will take no trick).
// - The player left of the dealer leads. Follow the led suit; otherwise play anything. Spades
//   cannot be led until one has been played, unless you hold only spades.
// - A team's contract is the sum of its bids. Made: 10 per bid trick plus 1 per extra trick (a
//   "bag"). Missed: minus 10 per bid trick. Every 10th bag costs 100.
// - Nil: +100 if that player takes no trick, -100 otherwise. A failed nil's tricks do not help the
//   partner's contract; they count as bags.
// - Blind nil (off by default): a player whose team trails by 100 or more may bid nil before
//   looking at their cards, for +200 or -200.
// - The game ends after a hand in which a team reaches the target (250 or 500) or falls to -200;
//   the higher total wins, and while the totals are level another hand is played.
// - Timer: when it runs out a bid or card is chosen automatically (never nil). A player who leaves
//   keeps the seat and is played for.
import { makeDeck, shuffle, suitOf, rankValue, isCard, removeOne, sortCards } from '../cards/deck.js';
import { isObj, pickOption, trickWinnerIndex } from '../tricks/common.js';

export const TRICK_MS = 1100;
export const ROUND_MS = 6500;
export const FLOOR = -200;
export const MAX_HANDS = 60;

const OPTIONS = {
  target: { values: [250, 500], default: 500 },
  blindNil: { values: ['off', 'on'], default: 'off' },
  turnSeconds: { values: [15, 30], default: 30 },
};

export const teamOf = seat => seat % 2;

export function legalCards(hand, trick, broken = false) {
  if (!trick.length) {
    if (broken) return hand.slice();
    const other = hand.filter(c => suitOf(c) !== 'S');
    return other.length ? other : hand.slice();
  }
  const led = suitOf(trick[0].c);
  const follow = hand.filter(c => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

// Score of one team for a hand. `seats` are its two { bid, won, blind }; `bags` carried in.
export function teamHand(seats, bags = 0) {
  let contract = 0;
  let made = 0;
  let extra = 0;
  let nil = 0;
  for (const p of seats) {
    if (p.bid === 0) {
      const value = p.blind ? 200 : 100;
      if (p.won === 0) nil += value;
      else { nil -= value; extra += p.won; }
    } else {
      contract += p.bid;
      made += p.won;
    }
  }
  let points = nil;
  let newBags = extra;
  if (contract > 0) {
    if (made >= contract) { points += contract * 10; newBags += made - contract; }
    else points -= contract * 10;
  }
  points += newBags;
  let total = bags + newBags;
  let penalty = 0;
  while (total >= 10) { total -= 10; penalty += 100; }
  return { points: points - penalty, bags: total, newBags, penalty, contract, won: made, nil };
}

// Bid for a timed-out or absent player: a plain count of likely winners, never nil.
export function quickBid(hand) {
  let t = 0;
  const by = { S: [], H: [], D: [], C: [] };
  for (const c of hand) by[suitOf(c)].push(rankValue(c));
  for (const s of ['H', 'D', 'C']) {
    if (by[s].includes(14)) t += 1;
    if (by[s].includes(13) && by[s].length >= 2 && by[s].length <= 5) t += 0.6;
  }
  for (const v of by.S) if (v >= 13) t += 1; else if (v === 12 && by.S.length >= 3) t += 0.6;
  t += Math.max(0, by.S.length - 3) * 0.8;
  return Math.min(13, Math.max(1, Math.round(t)));
}

const lowestCard = cards => cards.slice().sort((a, b) => ((suitOf(a) === 'S') - (suitOf(b) === 'S')) || rankValue(a) - rankValue(b))[0];
const seatAfter = (i, k = 1) => (i + k) % 4;

function blindAllowed(state, seat) {
  if (state.blindNil !== 'on') return false;
  const t = teamOf(seat);
  return state.totals[1 - t] - state.totals[t] >= 100;
}

function startHand(state, round, dealer, rng, now) {
  const deck = shuffle(makeDeck(), rng);
  const hands = {};
  const zero = {};
  const bids = {};
  const looked = {};
  const blind = {};
  state.players.forEach((id, i) => {
    hands[id] = sortCards(deck.slice(i * 13, i * 13 + 13));
    zero[id] = 0;
    bids[id] = null;
    looked[id] = !blindAllowed(state, i);
    blind[id] = false;
  });
  const first = seatAfter(dealer);
  return settle({
    ...state, round, dealer, phase: 'bid', hands, bids, looked, blind, won: zero, turn: first, leader: first,
    trick: [], tricks: [], broken: false, trickWinner: null, deadlineAt: now + state.turnMs,
  }, now);
}

function addAuto(state, id, auto) {
  return auto ? { ...state.autoCount, [id]: (state.autoCount[id] || 0) + 1 } : state.autoCount;
}

function doBid(state, seat, n, blind, auto, now) {
  const id = state.players[seat];
  const bids = { ...state.bids, [id]: n };
  const base = {
    ...state, bids, autoCount: addAuto(state, id, auto),
    looked: { ...state.looked, [id]: true }, blind: { ...state.blind, [id]: blind },
  };
  if (state.players.every(p => bids[p] !== null)) return { ...base, phase: 'play', turn: state.leader, deadlineAt: now + state.turnMs };
  return { ...base, turn: seatAfter(seat), deadlineAt: now + state.turnMs };
}

function doPlay(state, seat, card, auto, now) {
  const id = state.players[seat];
  const hands = { ...state.hands, [id]: removeOne(state.hands[id], card) };
  const trick = [...state.trick, { p: id, c: card }];
  const base = { ...state, hands, trick, autoCount: addAuto(state, id, auto), broken: state.broken || suitOf(card) === 'S' };
  if (trick.length < 4) return { ...base, turn: seatAfter(seat), deadlineAt: now + state.turnMs };
  const w = trick[trickWinnerIndex(trick, 'S')].p;
  return { ...base, phase: 'trick', turn: null, trickWinner: w, deadlineAt: now + TRICK_MS };
}

function collectTrick(state, now) {
  const w = state.trickWinner;
  const won = { ...state.won, [w]: state.won[w] + 1 };
  const tricks = [...state.tricks, { leader: state.trick[0].p, cards: state.trick, winner: w }];
  if (tricks.length < 13) {
    const seat = state.players.indexOf(w);
    return settle({ ...state, won, tricks, trick: [], trickWinner: null, phase: 'play', leader: seat, turn: seat, deadlineAt: now + state.turnMs }, now);
  }
  const totals = state.totals.slice();
  const bags = state.bags.slice();
  const teams = [0, 1].map(t => {
    const seats = [t, t + 2].map(i => {
      const id = state.players[i];
      return { bid: state.bids[id], won: won[id], blind: state.blind[id] };
    });
    const r = teamHand(seats, bags[t]);
    totals[t] += r.points;
    bags[t] = r.bags;
    return { points: r.points, penalty: r.penalty, contract: r.contract, won: r.won, nil: r.nil, total: totals[t], bags: r.bags };
  });
  const history = [...state.history, { round: state.round, bids: { ...state.bids }, won, teams }];
  return { ...state, won, tricks, trick: [], trickWinner: null, phase: 'roundEnd', turn: null, totals, bags, history, deadlineAt: now + ROUND_MS };
}

function autoAct(state, now) {
  const seat = state.turn;
  const id = state.players[seat];
  if (state.phase === 'bid') return doBid(state, seat, quickBid(state.hands[id]), false, true, now);
  if (state.phase === 'play') return doPlay(state, seat, lowestCard(legalCards(state.hands[id], state.trick, state.broken)), true, now);
  return state;
}

function settle(state, now) {
  let s = state;
  for (let guard = 0; guard < 60; guard++) {
    if ((s.phase !== 'bid' && s.phase !== 'play') || !s.left.includes(s.players[s.turn])) return s;
    s = autoAct(s, now);
  }
  return s;
}

// Winning team index, or null while level.
function leadingTeam(state) {
  if (state.forcedTeam !== null) return state.forcedTeam;
  if (state.totals[0] === state.totals[1]) return null;
  return state.totals[0] > state.totals[1] ? 0 : 1;
}
function standing(state) {
  const t = leadingTeam(state);
  return t === null ? { winners: [], draw: true } : { winners: [state.players[t], state.players[t + 2]], draw: false };
}
const gameEnds = state => state.round >= MAX_HANDS
  || (state.totals.some(x => x >= state.target || x <= FLOOR) && state.totals[0] !== state.totals[1]);

const playerScores = state => Object.fromEntries(state.players.map((id, i) => [id, state.totals[teamOf(i)]]));

const rules = {
  id: 'spades',
  minPlayers: 4,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length !== 4 || new Set(ids).size !== 4) throw new Error('spades needs four distinct players');
    const autoCount = Object.fromEntries(ids.map(id => [id, 0]));
    const base = {
      players: ids,
      target: pickOption(OPTIONS, options, 'target'),
      blindNil: pickOption(OPTIONS, options, 'blindNil'),
      turnMs: pickOption(OPTIONS, options, 'turnSeconds') * 1000,
      totals: [0, 0],
      bags: [0, 0],
      autoCount,
      history: [],
      left: [],
      forcedTeam: null,
    };
    const dealer = Math.min(3, Math.floor(rng() * 4));
    return startHand(base, 1, dealer, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const seat = me ? state.players.indexOf(me) : -1;
    const handCounts = {};
    for (const id of state.players) handCounts[id] = state.hands[id].length;
    const myTurn = me !== null && state.turn !== null && state.players[state.turn] === me && !state.left.includes(me);
    // Until a player eligible for blind nil looks (or bids), their own cards stay face down.
    const hidden = me !== null && state.phase === 'bid' && !state.looked[me];
    return {
      players: [...state.players],
      phase: state.phase,
      round: state.round,
      target: state.target,
      blindNil: state.blindNil,
      turnMs: state.turnMs,
      dealer: state.players[state.dealer],
      turn: state.turn === null ? null : state.players[state.turn],
      leader: state.players[state.leader],
      hand: me ? (hidden ? [] : state.hands[me].slice()) : null,
      blindChoice: hidden && myTurn,
      handHidden: hidden,
      handCounts,
      bids: { ...state.bids },
      blind: { ...state.blind },
      won: { ...state.won },
      trick: state.trick.map(t => ({ p: t.p, c: t.c })),
      trickWinner: state.trickWinner,
      tricks: state.tricks.map(t => ({ leader: t.leader, winner: t.winner, cards: t.cards.map(x => ({ p: x.p, c: x.c })) })),
      broken: state.broken,
      legal: myTurn && state.phase === 'play' ? legalCards(state.hands[me], state.trick, state.broken) : [],
      teams: [0, 1].map(t => ({ ids: [state.players[t], state.players[t + 2]], total: state.totals[t], bags: state.bags[t] })),
      myTeam: seat >= 0 ? teamOf(seat) : null,
      scores: playerScores(state),
      history: state.history.map(h => ({ round: h.round, bids: { ...h.bids }, won: { ...h.won }, teams: h.teams.map(t => ({ ...t })) })),
      left: [...state.left],
      deadline: state.phase === 'over' ? null : state.deadlineAt,
      ...(state.phase === 'over' ? standing(state) : { winners: [], draw: false }),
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
    const seat = state.players.indexOf(playerId);
    const mine = state.turn === seat;
    if (move.type === 'look') {
      if (keys.length !== 1) return 'bad-move';
      if (state.phase !== 'bid') return 'wrong-phase';
      if (!mine) return 'not-your-turn';
      return state.looked[playerId] ? 'wrong-phase' : null;
    }
    if (move.type === 'bid') {
      const blind = move.blind === true;
      if (keys.length !== (blind ? 3 : 2) || !keys.includes('n')) return 'bad-move';
      if (state.phase !== 'bid') return 'wrong-phase';
      if (!mine) return 'not-your-turn';
      if (!Number.isInteger(move.n) || move.n < 0 || move.n > 13) return 'bad-bid';
      if (blind) return move.n !== 0 || state.looked[playerId] ? 'no-blind-nil' : null;
      return state.looked[playerId] ? null : 'look-first';
    }
    if (move.type === 'play') {
      if (keys.length !== 2 || !keys.includes('card')) return 'bad-move';
      if (state.phase !== 'play') return 'wrong-phase';
      if (!mine) return 'not-your-turn';
      if (!isCard(move.card) || move.card === 'JK') return 'bad-card';
      const hand = state.hands[playerId];
      if (!hand.includes(move.card)) return 'not-in-hand';
      if (legalCards(hand, state.trick, state.broken).includes(move.card)) return null;
      return state.trick.length ? 'must-follow-suit' : 'spades-not-broken';
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { now }) {
    const seat = state.players.indexOf(playerId);
    if (move.type === 'look') return { ...state, looked: { ...state.looked, [playerId]: true }, deadlineAt: now + state.turnMs };
    const s = move.type === 'bid' ? doBid(state, seat, move.n, move.blind === true, false, now) : doPlay(state, seat, move.card, false, now);
    return settle(s, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'bid' || state.phase === 'play') return settle(autoAct(state, now), now);
    if (state.phase === 'trick') return collectTrick(state, now);
    if (state.phase === 'roundEnd') {
      if (gameEnds(state)) return { ...state, phase: 'over', turn: null, deadlineAt: null };
      return startHand(state, state.round + 1, seatAfter(state.dealer), rng, now);
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { ...standing(state), scores: playerScores(state) };
  },

  // The seat stays (the game needs four hands) and is played automatically. A team with nobody
  // left loses at once; so does the table when only one player remains.
  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const left = [...state.left, playerId];
    const present = state.players.map((id, i) => ({ id, team: teamOf(i) })).filter(p => !left.includes(p.id));
    const teams = new Set(present.map(p => p.team));
    if (present.length <= 1 || teams.size === 1) {
      return { ...state, left, phase: 'over', turn: null, trick: [], deadlineAt: null, forcedTeam: present.length ? present[0].team : null };
    }
    return settle({ ...state, left }, now);
  },
};

export default rules;
