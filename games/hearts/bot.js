// Hearts bot. It reads only its own view: its hand, the cards it passed and received, and every
// card played.
//
// - Passing: each card gets a "how much do I want to lose it" score from weights tuned by
//   self-play (tools/train-hearts.mjs, saved in policy.json); the three highest go.
// - easy: a simple rule of thumb with many random legal cards.
// - medium: the heuristic below (duck, unload the queen and high hearts when void, stop a moon).
// - hard: determinized sampling. It deals the unseen cards to the other seats many times (never a
//   suit a seat has shown out of; the cards it passed stay with their new owner), plays each
//   candidate card out with the heuristic for every seat, and keeps the card with the best average
//   points result. Time budget about 60 ms per move.
import policy from './policy.json' with { type: 'json' };
import { toNum, toId, suit, rank, minBy, maxBy, pickOne, between, winnerAt, voidsFrom, sampleDeal } from '../tricks/common.js';

const QS = 10;           // queen of spades
const HEARTS = 1;
const points = c => (c === QS ? 13 : suit(c) === HEARTS ? 1 : 0);

export const WEIGHT_NAMES = ['queen', 'bigSpade', 'lowSpade', 'heartRank', 'sideRank', 'shortSuit', 'guard'];
const DEFAULT_WEIGHTS = [30, 22, -12, 1.3, 1, 6, 4];
let W = Array.isArray(policy?.weights) && policy.weights.length === WEIGHT_NAMES.length ? policy.weights.slice() : DEFAULT_WEIGHTS.slice();
export function setWeights(w) { W = w.slice(); }
export function getWeights() { return W.slice(); }

export function choosePass(handIds) {
  const hand = handIds.map(toNum);
  const count = [0, 0, 0, 0];
  for (const c of hand) count[suit(c)]++;
  const lowSpades = hand.filter(c => c < QS).length;
  const picked = [];
  const left = hand.slice();
  for (let k = 0; k < 3; k++) {
    const c = maxBy(left, x => {
      const s = suit(x);
      if (s === 0) {
        // Enough low spades guard the queen, king and ace.
        const guarded = Math.max(0, lowSpades - 2) * W[6];
        if (x === QS) return W[0] - guarded;
        if (x > QS) return W[1] - guarded;
        return W[2] + rank(x) * 0.1;
      }
      const base = s === HEARTS ? rank(x) * W[3] : rank(x) * W[4];
      return base + (s !== HEARTS && count[s] <= 3 ? W[5] * (4 - count[s]) / 3 : 0);
    });
    picked.push(c);
    left.splice(left.indexOf(c), 1);
    count[suit(c)]--;
  }
  return picked.map(toId);
}

// ---- play ----

function legalNum(hand, trick, first, broken, open) {
  if (!trick.length) {
    if (first && hand.includes(open)) return [open];
    if (broken) return hand;
    const other = hand.filter(c => suit(c) !== HEARTS);
    return other.length ? other : hand;
  }
  const led = suit(trick[0]);
  const follow = hand.filter(c => suit(c) === led);
  if (follow.length) return follow;
  if (first) {
    const safe = hand.filter(c => points(c) === 0);
    if (safe.length) return safe;
  }
  return hand;
}

// The seat that has every point taken so far (at least 6 of them), or -1.
function moonThreat(taken) {
  let who = -1;
  let total = 0;
  for (let i = 0; i < taken.length; i++) {
    if (!taken[i]) continue;
    if (who >= 0) return -1;
    who = i;
    total = taken[i];
  }
  return total >= 6 ? who : -1;
}

// How much a card is worth getting rid of.
const dumpValue = (c, queenOut) => (c === QS ? 100 : !queenOut && suit(c) === 0 && c > QS ? 60 + rank(c) : suit(c) === HEARTS ? 30 + rank(c) : rank(c));

// g = { legal, trick, seats (seat of each trick card), me, taken, played, n }
function heuristic(hand, legal, trick, seats, me, taken, played, n) {
  if (legal.length === 1) return legal[0];
  const queenOut = played[QS] === 1;
  const threat = moonThreat(taken);
  if (!trick.length) {
    // Fish for the queen with spades below it when it is not ours to worry about.
    if (!queenOut && !hand.includes(QS) && !hand.some(c => c > QS && c < 13)) {
      const low = legal.filter(c => c < QS);
      if (low.length) return maxBy(low, rank);
    }
    const len = [0, 0, 0, 0];
    for (const c of hand) len[suit(c)]++;
    return minBy(legal, c => rank(c) + len[suit(c)] * 0.6 + (c === QS ? 40 : !queenOut && suit(c) === 0 && c > QS ? 20 : 0) + (suit(c) === HEARTS ? 2 : 0));
  }
  const led = suit(trick[0]);
  const wi = winnerAt(trick, -1);
  const high = trick[wi];
  if (suit(legal[0]) !== led && hand.every(c => suit(c) !== led)) {
    // Void: unload, but never hand points to a player who may be shooting the moon.
    if (threat >= 0 && threat !== me && seats[wi] === threat) {
      const clean = legal.filter(c => points(c) === 0);
      if (clean.length) return maxBy(clean, rank);
    }
    return maxBy(legal, c => dumpValue(c, queenOut));
  }
  const under = legal.filter(c => rank(c) < rank(high));
  const over = legal.filter(c => rank(c) > rank(high));
  const inTrick = trick.reduce((a, c) => a + points(c), 0);
  const last = trick.length === n - 1;
  if (threat >= 0 && threat !== me && inTrick > 0 && over.length && seats[wi] === threat) return maxBy(over, rank);
  if (under.length) {
    if (under.includes(QS)) return QS;
    return maxBy(under, rank);
  }
  // Forced over the current winner.
  const notQueen = over.filter(c => c !== QS);
  const pool = notQueen.length ? notQueen : over;
  if (last && inTrick === 0) return maxBy(pool, rank);
  if (led === 0 && !queenOut && !last) {
    const below = pool.filter(c => c < QS);
    if (below.length) return maxBy(below, rank);
  }
  return last ? maxBy(pool, rank) : minBy(pool, rank);
}

function rollout(hands, trick, seats, turn, taken, played, broken, n) {
  let t = trick;
  let ts = seats;
  let seat = turn;
  for (let guard = 0; guard < 90; guard++) {
    if (t.length === n) {
      const w = ts[winnerAt(t, -1)];
      let pts = 0;
      for (const c of t) pts += points(c);
      taken[w] += pts;
      t = []; ts = []; seat = w;
      if (!hands[w].length) break;
      continue;
    }
    const h = hands[seat];
    if (!h.length) break;
    const legal = legalNum(h, t, false, broken, -1);
    const c = heuristic(h, legal, t, ts, seat, taken, played, n);
    h.splice(h.indexOf(c), 1);
    played[c] = 1;
    if (suit(c) === HEARTS) broken = true;
    t.push(c); ts.push(seat);
    seat = (seat + 1) % n;
  }
  return taken;
}

// My points for the hand relative to the others' average (lower is better).
function cost(taken, me, n) {
  const moon = taken.indexOf(26);
  let mine = 0;
  let others = 0;
  for (let i = 0; i < n; i++) {
    const p = moon >= 0 ? (i === moon ? 0 : 26) : taken[i];
    if (i === me) mine = p; else others += p;
  }
  return mine - others / (n - 1);
}

function table(view, botId) {
  const seats = view.players;
  const me = seats.indexOf(botId);
  const n = seats.length;
  const hand = view.hand.map(toNum);
  const trick = view.trick.map(t => toNum(t.c));
  const trickSeats = view.trick.map(t => seats.indexOf(t.p));
  const played = new Array(52).fill(0);
  for (const t of view.tricks) for (const x of t.cards) played[toNum(x.c)] = 1;
  for (const c of trick) played[c] = 1;
  const taken = seats.map(id => view.taken[id] || 0);
  const legal = legalNum(hand, trick, view.tricks.length === 0, view.broken, toNum(view.open));
  return { seats, me, n, hand, trick, trickSeats, played, taken, legal };
}

function monteCarlo(view, botId, rng, { samples = 600, budgetMs = 60, minSamples = 8 } = {}) {
  const g = table(view, botId);
  const { seats, me, n, hand, trick, trickSeats, played, taken, legal } = g;
  if (legal.length === 1) return legal[0];
  const mine = new Set(hand);
  // The deck of this player count.
  const out = new Set();
  if (n === 3 || n === 5) out.add(toNum('2D'));
  if (n === 5) out.add(toNum('2C'));
  const fixed = seats.map(() => []);
  if (view.passOffset && view.sent.length) {
    const to = (me + view.passOffset) % n;
    fixed[to] = view.sent.map(toNum).filter(c => !played[c] && !mine.has(c));
  }
  const known = new Set(fixed.flat());
  const unknown = [];
  for (let c = 0; c < 52; c++) if (!mine.has(c) && !played[c] && !known.has(c) && !out.has(c)) unknown.push(c);
  const others = seats.map((_, i) => i).filter(i => i !== me);
  const counts = seats.map((id, i) => view.handCounts[id] - fixed[i].length);
  const voids = voidsFrom(seats, view.tricks, view.trick);
  const total = new Array(legal.length).fill(0);
  const start = Date.now();
  for (let s = 0; s < samples; s++) {
    if (s >= minSamples && Date.now() - start > budgetMs) break;
    const deal = sampleDeal(unknown, others, counts, voids, rng);
    for (let i = 0; i < legal.length; i++) {
      const c = legal[i];
      const hands = seats.map((_, p) => (p === me ? hand.filter(x => x !== c) : [...deal[p], ...fixed[p]]));
      const pl = played.slice();
      pl[c] = 1;
      const end = rollout(hands, [...trick, c], [...trickSeats, me], (me + 1) % n, taken.slice(), pl, view.broken || suit(c) === HEARTS, n);
      total[i] += cost(end, me, n);
    }
  }
  let best = 0;
  for (let i = 1; i < legal.length; i++) if (total[i] < total[best]) best = i;
  return legal[best];
}

// `mc` overrides the hard search ({ samples, budgetMs }), for reproducible tests and training.
export function chooseCard(view, botId, difficulty, rng, mc) {
  const g = table(view, botId);
  if (g.legal.length === 1) return toId(g.legal[0]);
  if (difficulty === 'hard') return toId(monteCarlo(view, botId, rng, mc));
  if (difficulty === 'easy' && rng() < 0.45) return toId(pickOne(rng, g.legal));
  return toId(heuristic(g.hand, g.legal, g.trick, g.trickSeats, g.me, g.taken, g.played, g.n));
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, opts = {}) {
  if (!view || !Array.isArray(view.hand) || (view.left || []).includes(botId)) return null;
  if (view.phase === 'pass') {
    if (view.passed[botId] || view.hand.length < 3) return null;
    let cards;
    if (difficulty === 'easy') {
      const pool = view.hand.slice();
      cards = [];
      for (let i = 0; i < 3; i++) cards.push(pool.splice(Math.min(pool.length - 1, Math.floor(rng() * pool.length)), 1)[0]);
    } else cards = choosePass(view.hand);
    return { move: { type: 'pass', cards }, thinkMs: between(rng, 900, 2200) };
  }
  if (view.phase === 'play' && view.turn === botId && view.hand.length) {
    const card = chooseCard(view, botId, difficulty, rng, opts.mc);
    return { move: { type: 'play', card }, thinkMs: view.legal.length === 1 ? between(rng, 400, 700) : between(rng, 600, 1400) };
  }
  return null;
}

export default botMove;
