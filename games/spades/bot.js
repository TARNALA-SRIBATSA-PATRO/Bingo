// Spades bot. It reads only its own view: its hand, the public bids and every card played.
//
// - Bidding: a linear estimate of the tricks a hand takes plus a rounding offset, and a "nil risk"
//   score compared with a threshold; all fitted by self-play (tools/train-spades.mjs, policy.json).
// - easy: rough bids and many random legal cards.
// - medium: the heuristic below (cover or protect a nil, attack the other side's nil, stop taking
//   tricks once the contract is made to avoid bags).
// - hard: determinized sampling. It deals the unseen cards to the other seats many times (never a
//   suit a seat has shown out of), plays each candidate card out with the heuristic for every
//   seat and keeps the card with the best average score difference between the teams. About 60 ms.
import policy from './policy.json' with { type: 'json' };
import { toNum, toId, suit, rank, minBy, maxBy, pickOne, between, beats, winnerAt, voidsFrom, sampleDeal } from '../tricks/common.js';
import { teamHand } from './index.js';

const SPADE = 0;
export const FEATURES = ['bias', 'sideAces', 'sideKingsGuarded', 'sideKingsBare', 'sideQueensGuarded', 'spades',
  'spadeA', 'spadeK', 'spadeQ', 'spadeJT', 'voids', 'singletons', 'longSpades'];
const F = FEATURES.length;
const DEFAULT = { weights: [-1, 0.9, 0.6, 0.15, 0.25, 0.7, 1, 0.8, 0.45, 0.25, 0.5, 0.3, 0.3], offset: -0.4, nilMax: 0.35 };
let M = {
  weights: Array.isArray(policy?.weights) && policy.weights.length === F ? policy.weights.slice() : DEFAULT.weights,
  offset: Number.isFinite(policy?.offset) ? policy.offset : DEFAULT.offset,
  nilMax: Number.isFinite(policy?.nilMax) ? policy.nilMax : DEFAULT.nilMax,
};
export function setModel(m) { M = { ...M, ...m }; }
export function getModel() { return { ...M }; }

export function features(handIds) {
  const by = [[], [], [], []];
  for (const n of handIds.map(toNum)) by[suit(n)].push(rank(n));
  const f = new Array(F).fill(0);
  f[0] = 1;
  for (let s = 1; s < 4; s++) {
    const r = by[s];
    if (r.includes(12)) f[1]++;
    if (r.includes(11)) { if (r.length >= 2) f[2]++; else f[3]++; }
    if (r.includes(10) && r.length >= 3) f[4]++;
    if (r.length === 0) f[10]++;
    if (r.length === 1) f[11]++;
  }
  const sp = by[0];
  f[5] = sp.length;
  f[6] = sp.includes(12) ? 1 : 0;
  f[7] = sp.includes(11) ? 1 : 0;
  f[8] = sp.includes(10) ? 1 : 0;
  f[9] = (sp.includes(9) ? 1 : 0) + (sp.includes(8) ? 1 : 0);
  f[12] = Math.max(0, sp.length - 4);
  return f;
}
export const estimateTricks = hand => features(hand).reduce((a, x, i) => a + x * M.weights[i], 0);

// Rough chance-like measure that a nil fails: high cards with little low cover.
export function nilRisk(handIds) {
  const by = [[], [], [], []];
  for (const n of handIds.map(toNum)) by[suit(n)].push(rank(n));
  let risk = 0;
  for (let s = 0; s < 4; s++) {
    const r = by[s].sort((a, b) => a - b);
    if (s === SPADE) {
      risk += Math.max(0, r.length - 3) * 0.35;
      for (const v of r) if (v >= 9) risk += 0.7;
      else if (v >= 7) risk += 0.15;
      continue;
    }
    // Each card must have room to duck under: the k-th lowest is safe when it is small enough.
    r.forEach((v, k) => { if (k < 4 && v > 3 + 3 * k) risk += Math.min(0.5, (v - 3 - 3 * k) * 0.08) * (r.length > 4 ? 0.5 : 1); });
  }
  return risk;
}

export function chooseBid(view, botId, difficulty, rng) {
  const hand = view.hand;
  if (difficulty === 'easy') {
    const est = hand.filter(c => /^[AK]/.test(c)).length + Math.max(0, hand.filter(c => c.endsWith('S')).length - 4);
    const noise = rng() < 0.5 ? (rng() < 0.5 ? -1 : 1) : 0;
    return Math.min(13, Math.max(1, est + noise));
  }
  const seats = view.players;
  const partner = seats[(seats.indexOf(botId) + 2) % 4];
  const pb = view.bids[partner];
  const est = estimateTricks(hand);
  if (pb !== 0 && est < 3.5 && nilRisk(hand) <= M.nilMax) return 0;
  let bid = Math.min(13, Math.max(1, Math.round(est + M.offset)));
  if (pb !== null && pb !== undefined) bid = Math.max(1, Math.min(bid, 13 - pb));
  return bid;
}

// ---- play ----

function legalNum(hand, trick, broken) {
  if (!trick.length) {
    if (broken) return hand;
    const other = hand.filter(c => suit(c) !== SPADE);
    return other.length ? other : hand;
  }
  const led = suit(trick[0]);
  const follow = hand.filter(c => suit(c) === led);
  return follow.length ? follow : hand;
}

// Highest card of its suit still out (every higher one played or in `hand`)?
function isTop(c, hand, played) {
  for (let x = c + 1; x < (suit(c) + 1) * 13; x++) if (!played[x] && !hand.includes(x)) return false;
  return true;
}
// Spades last when cheapest is wanted.
const cheap = c => rank(c) + (suit(c) === SPADE ? 13 : 0);

function heuristic(hand, legal, trick, seats, me, bids, won, played) {
  if (legal.length === 1) return legal[0];
  const mate = (me + 2) % 4;
  const nilLive = p => bids[p] === 0 && won[p] === 0;
  const contract = bids[me] + bids[mate];
  const have = (bids[me] ? won[me] : 0) + (bids[mate] ? won[mate] : 0);
  const need = contract - have;
  const oppNil = [(me + 1) % 4, (me + 3) % 4].find(nilLive);

  if (!trick.length) {
    if (nilLive(me)) return minBy(legal, cheap);
    if (nilLive(mate)) return maxBy(legal, c => rank(c) + (suit(c) === SPADE ? 0 : 2) + (isTop(c, hand, played) ? 20 : 0));
    if (need > 0) {
      const top = legal.filter(c => isTop(c, hand, played));
      const side = top.filter(c => suit(c) !== SPADE);
      if (side.length) return maxBy(side, rank);
      if (top.length) return top[0];
      return minBy(legal, cheap);
    }
    return minBy(legal, cheap);
  }

  const led = suit(trick[0]);
  const wi = winnerAt(trick, SPADE);
  const cur = trick[wi];
  const winSeat = seats[wi];
  const winning = legal.filter(c => beats(c, cur, led, SPADE));
  const losing = legal.filter(c => !beats(c, cur, led, SPADE));
  const last = trick.length === 3;

  if (nilLive(me)) return losing.length ? maxBy(losing, cheap) : last ? maxBy(winning, cheap) : minBy(winning, cheap);
  if (nilLive(mate)) {
    const mateAt = seats.indexOf(mate);
    // Cover: take the trick off a partner who is winning it, or win before they have to play high.
    if (winning.length && (mateAt < 0 || winSeat === mate)) return mateAt < 0 ? maxBy(winning, cheap) : minBy(winning, cheap);
  }
  if (oppNil !== undefined && winSeat === oppNil && losing.length) return maxBy(losing, cheap);

  const mateSafe = winSeat === mate && !nilLive(mate) && (last || isTop(cur, hand, played));
  if (need > 0) {
    if (mateSafe && losing.length) return minBy(losing, cheap);
    if (winning.length) {
      if (last) return minBy(winning, cheap);
      const top = winning.filter(c => isTop(c, hand, played) || (suit(c) === SPADE && led !== SPADE && suit(cur) !== SPADE));
      if (top.length) return minBy(top, cheap);
      return trick.length === 2 ? maxBy(winning, cheap) : minBy(losing.length ? losing : winning, cheap);
    }
    return minBy(legal, cheap);
  }
  // Contract made: shed the most dangerous card that still loses.
  if (losing.length) return maxBy(losing, cheap);
  return last ? maxBy(winning, cheap) : minBy(winning, cheap);
}

function rollout(hands, trick, seats, turn, bids, won, played, broken) {
  let t = trick;
  let ts = seats;
  let seat = turn;
  for (let guard = 0; guard < 72; guard++) {
    if (t.length === 4) {
      const w = ts[winnerAt(t, SPADE)];
      won[w]++;
      t = []; ts = []; seat = w;
      if (!hands[w].length) break;
      continue;
    }
    const h = hands[seat];
    if (!h.length) break;
    const c = heuristic(h, legalNum(h, t, broken), t, ts, seat, bids, won, played);
    h.splice(h.indexOf(c), 1);
    played[c] = 1;
    if (suit(c) === SPADE) broken = true;
    t.push(c); ts.push(seat);
    seat = (seat + 1) % 4;
  }
  return won;
}

function table(view, botId) {
  const seats = view.players;
  const me = seats.indexOf(botId);
  const hand = view.hand.map(toNum);
  const trick = view.trick.map(t => toNum(t.c));
  const trickSeats = view.trick.map(t => seats.indexOf(t.p));
  const played = new Array(52).fill(0);
  for (const t of view.tricks) for (const x of t.cards) played[toNum(x.c)] = 1;
  for (const c of trick) played[c] = 1;
  const bids = seats.map(id => (Number.isInteger(view.bids[id]) ? view.bids[id] : 3));
  const won = seats.map(id => view.won[id] || 0);
  return { seats, me, hand, trick, trickSeats, played, bids, won, legal: legalNum(hand, trick, view.broken) };
}

function monteCarlo(view, botId, rng, { samples = 600, budgetMs = 60, minSamples = 8 } = {}) {
  const { seats, me, hand, trick, trickSeats, played, bids, won, legal } = table(view, botId);
  if (legal.length === 1) return legal[0];
  const mine = new Set(hand);
  const unknown = [];
  for (let c = 0; c < 52; c++) if (!mine.has(c) && !played[c]) unknown.push(c);
  const others = [0, 1, 2, 3].filter(i => i !== me);
  const counts = seats.map(id => view.handCounts[id]);
  const voids = voidsFrom(seats, view.tricks, view.trick);
  const blind = seats.map(id => Boolean(view.blind?.[id]));
  const myTeam = me % 2;
  const value = end => {
    let v = 0;
    for (let t = 0; t < 2; t++) {
      const r = teamHand([t, t + 2].map(i => ({ bid: bids[i], won: end[i], blind: blind[i] })), view.teams[t].bags);
      // A bag now is a step towards the 100 point penalty, so it costs more than the point it gives.
      const x = r.points - r.newBags * 6;
      v += t === myTeam ? x : -x;
    }
    return v;
  };
  const total = new Array(legal.length).fill(0);
  const start = Date.now();
  for (let s = 0; s < samples; s++) {
    if (s >= minSamples && Date.now() - start > budgetMs) break;
    const deal = sampleDeal(unknown, others, counts, voids, rng);
    for (let i = 0; i < legal.length; i++) {
      const c = legal[i];
      const hands = seats.map((_, p) => (p === me ? hand.filter(x => x !== c) : deal[p].slice()));
      const pl = played.slice();
      pl[c] = 1;
      const end = rollout(hands, [...trick, c], [...trickSeats, me], (me + 1) % 4, bids, won.slice(), pl, view.broken || suit(c) === SPADE);
      total[i] += value(end);
    }
  }
  let best = 0;
  for (let i = 1; i < legal.length; i++) if (total[i] > total[best]) best = i;
  return legal[best];
}

export function chooseCard(view, botId, difficulty, rng, mc) {
  const g = table(view, botId);
  if (g.legal.length === 1) return toId(g.legal[0]);
  if (difficulty === 'hard') return toId(monteCarlo(view, botId, rng, mc));
  if (difficulty === 'easy' && rng() < 0.4) return toId(pickOne(rng, g.legal));
  return toId(heuristic(g.hand, g.legal, g.trick, g.trickSeats, g.me, g.bids, g.won, g.played));
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, opts = {}) {
  if (!view || view.turn !== botId || !Array.isArray(view.hand) || (view.left || []).includes(botId)) return null;
  if (view.phase === 'bid') {
    if (view.blindChoice) return { move: { type: 'look' }, thinkMs: between(rng, 500, 900) };
    return { move: { type: 'bid', n: chooseBid(view, botId, difficulty, rng) }, thinkMs: between(rng, 900, 2000) };
  }
  if (view.phase === 'play' && view.hand.length) {
    const card = chooseCard(view, botId, difficulty, rng, opts.mc);
    return { move: { type: 'play', card }, thinkMs: view.legal.length === 1 ? between(rng, 400, 700) : between(rng, 600, 1400) };
  }
  return null;
}

export default botMove;
