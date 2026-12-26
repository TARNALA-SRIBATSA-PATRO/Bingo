// Call Break bot. It reads only its own view (its hand, the public bids and every card played).
//
// Bidding is learned: a linear estimate of the tricks a hand takes, from hand features (aces,
// guarded kings, spade length and top spades, voids, singletons). tools/train-callbreak.mjs fits
// the weights by self-play (least squares on tricks actually taken) and also learns the rounding
// offset that maximises the round score, since falling short costs the whole bid while an extra
// trick is only worth 0.1. The result lives in policy.json.
//
// Play:
// - easy: a simple heuristic with frequent random legal cards, rough bids.
// - medium: the heuristic (cash sure winners while it still needs tricks, win as cheaply as
//   possible, dump high cards once the bid is made) and the learned bid.
// - hard: the learned estimate with its own (bolder) rounding offset, since it takes more tricks
//   than the heuristic, plus Monte-Carlo determinization. It samples the opponents' hidden hands
//   consistent with everything public (cards played, suits a player has shown out of, cards a
//   player could not beat), weights each sample by how well it explains the bids made, plays
//   each candidate card out to the end of the round with the medium heuristic for every seat,
//   and keeps the card with the best weighted average result. It runs as many samples as fit in
//   ~100 ms (at least 12), so per-move time stays under 150 ms.
import policy from './policy.json' with { type: 'json' };

const SUIT_IX = { S: 0, H: 1, D: 2, C: 3 };
const SUIT_CH = ['S', 'H', 'D', 'C'];
const RANK_CH = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
// Numeric card: suit * 13 + (rank - 2). Rank 0..12 (2..A). Spades are suit 0.
const toNum = c => SUIT_IX[c.slice(-1)] * 13 + RANK_CH.indexOf(c.slice(0, -1));
const toId = n => RANK_CH[n % 13] + SUIT_CH[(n / 13) | 0];
const suit = n => (n / 13) | 0;
const rank = n => n % 13;

export const FEATURES = ['bias', 'sideAces', 'sideKingsGuarded', 'sideKingsBare', 'sideQueensGuarded', 'spades',
  'spadeA', 'spadeK', 'spadeQ', 'spadeJT', 'voids', 'singletons', 'longSpades'];
export const F = FEATURES.length;
const DEFAULT_WEIGHTS = [0.1, 0.9, 0.7, 0.3, 0.3, 0.2, 0.9, 0.7, 0.4, 0.15, 0.3, 0.15, 0.5];
let W = Array.isArray(policy?.weights) && policy.weights.length === F ? policy.weights.slice() : DEFAULT_WEIGHTS.slice();
let OFFSET = Number.isFinite(policy?.offset) ? policy.offset : -0.2;
// Hard plays its cards better than the medium heuristic the estimate was fitted on, so it takes
// about a trick more per hand; it bids with its own rounding offset, learned from hard-vs-medium games.
let HARD_OFFSET = Number.isFinite(policy?.hardOffset) ? policy.hardOffset : OFFSET + 0.5;
export function setBidModel(weights, offset, hardOffset = HARD_OFFSET) { W = weights.slice(); OFFSET = offset; HARD_OFFSET = hardOffset; }
export function getBidModel() { return { weights: W.slice(), offset: OFFSET, hardOffset: HARD_OFFSET }; }

export function features(hand) {
  const nums = hand.map(toNum);
  const by = [[], [], [], []];
  for (const n of nums) by[suit(n)].push(rank(n));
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

export function estimateTricks(hand) {
  const f = features(hand);
  let e = 0;
  for (let i = 0; i < F; i++) e += W[i] * f[i];
  return e;
}

// Same estimate on numeric cards.
function estimateNum(nums) { return estimateTricks(nums.map(toId)); }
// How strongly hard trusts that an opponent's bid matches its hand (Gaussian, 1 / (2 sigma^2)).
export let BID_WEIGHT = 1;
export function setBidWeight(x) { BID_WEIGHT = x; }

export function learnedBid(hand, offset = OFFSET) {
  return Math.min(8, Math.max(1, Math.round(estimateTricks(hand) + offset)));
}

// ---- numeric play rules (mirror of index.js legalCards) ----

function legalNum(hand, trick) {
  if (!trick.length) return hand.slice();
  const led = suit(trick[0]);
  let highLed = -1;
  let highTrump = -1;
  for (const c of trick) {
    if (suit(c) === led && rank(c) > highLed) highLed = rank(c);
    if (suit(c) === 0 && rank(c) > highTrump) highTrump = rank(c);
  }
  const trumped = led !== 0 && highTrump >= 0;
  const follow = hand.filter(c => suit(c) === led);
  if (follow.length) {
    if (trumped) return follow;
    const higher = follow.filter(c => rank(c) > highLed);
    return higher.length ? higher : follow;
  }
  const spades = hand.filter(c => suit(c) === 0);
  if (spades.length) {
    if (!trumped) return spades;
    const over = spades.filter(c => rank(c) > highTrump);
    if (over.length) return over;
  }
  return hand.slice();
}

// Does card a beat card b, with `led` the led suit?
function beats(a, b, led) {
  const sa = suit(a);
  const sb = suit(b);
  if (sa === sb) return rank(a) > rank(b);
  if (sa === 0) return true;
  if (sb === 0) return false;
  return sa === led && sb !== led;
}
function winnerIx(trick) {
  const led = suit(trick[0]);
  let w = 0;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i], trick[w], led)) w = i;
  return w;
}

// Is `c` the highest card of its suit still out (every higher card played or held by `hand`)?
function isTop(c, hand, played) {
  const s = suit(c);
  for (let r = rank(c) + 1; r < 13; r++) {
    const x = s * 13 + r;
    if (!played[x] && !hand.includes(x)) return false;
  }
  return true;
}

const lowest = cards => cards.reduce((a, b) => ((suit(a) === 0) - (suit(b) === 0) || rank(a) - rank(b)) <= 0 ? a : b);
const highest = cards => cards.reduce((a, b) => (rank(a) >= rank(b) ? a : b));

// The shared heuristic. need = tricks still wanted for the bid.
function heuristic(hand, trick, need, played) {
  const legal = legalNum(hand, trick);
  if (legal.length === 1) return legal[0];
  if (!trick.length) {
    if (need > 0) {
      const sideTop = legal.filter(c => suit(c) !== 0 && isTop(c, hand, played));
      if (sideTop.length) return highest(sideTop);
      const spTop = legal.filter(c => suit(c) === 0 && isTop(c, hand, played));
      if (spTop.length) return spTop[0];
    }
    return lowest(legal);
  }
  const led = suit(trick[0]);
  const cur = trick[winnerIx(trick)];
  const winning = legal.filter(c => beats(c, cur, led));
  const losing = legal.filter(c => !beats(c, cur, led));
  if (need > 0 && winning.length) {
    if (trick.length === 3) return winning.reduce((a, b) => (suit(a) === suit(b) ? (rank(a) < rank(b) ? a : b) : (suit(a) === 0 ? b : a)));
    const safe = winning.filter(c => isTop(c, hand, played) || suit(c) === 0 && suit(cur) !== 0 && led !== 0);
    if (safe.length) return safe.reduce((a, b) => (rank(a) <= rank(b) ? a : b));
    return winning.reduce((a, b) => (rank(a) >= rank(b) ? a : b));
  }
  if (losing.length) return need > 0 ? lowest(losing) : highest(losing);
  return lowest(legal);
}

// ---- determinization ----

// Per seat and suit, the highest rank (exclusive, 0..13) the seat may still hold.
function constraintsFrom(seats, tricks, current) {
  const max = seats.map(() => [13, 13, 13, 13]);
  const all = [...tricks.map(t => t.cards), current].filter(c => c && c.length);
  for (const cards of all) {
    const led = suit(toNum(cards[0].c));
    let highLed = rank(toNum(cards[0].c));
    let highTrump = led === 0 ? highLed : -1;
    for (let i = 1; i < cards.length; i++) {
      const p = seats.indexOf(cards[i].p);
      const c = toNum(cards[i].c);
      const trumped = led !== 0 && highTrump >= 0;
      if (p >= 0) {
        if (suit(c) === led) {
          if (!trumped && rank(c) < highLed) max[p][led] = Math.min(max[p][led], highLed + 1);
        } else {
          max[p][led] = 0;
          if (suit(c) !== 0) max[p][0] = Math.min(max[p][0], trumped ? highTrump + 1 : 0);
          else if (rank(c) < highTrump) max[p][0] = Math.min(max[p][0], highTrump + 1);
        }
      }
      if (suit(c) === led && rank(c) > highLed) highLed = rank(c);
      if (suit(c) === 0 && rank(c) > highTrump) highTrump = rank(c);
    }
  }
  return max;
}

// Deal `unknown` to seats `who` with `counts`, honouring `max`. Falls back to ignoring constraints.
function sampleDeal(unknown, who, counts, max, rng) {
  const elig = unknown.map(c => who.filter(p => rank(c) < max[p][suit(c)]));
  const order = unknown.map((_, i) => i).sort((a, b) => elig[a].length - elig[b].length);
  for (let attempt = 0; attempt < 8; attempt++) {
    const left = {};
    const out = {};
    for (const p of who) { left[p] = counts[p]; out[p] = []; }
    let ok = true;
    for (const i of order) {
      const opts = elig[i].filter(p => left[p] > 0);
      if (!opts.length) { ok = false; break; }
      const p = opts[Math.min(opts.length - 1, Math.floor(rng() * opts.length))];
      out[p].push(unknown[i]); left[p]--;
    }
    if (ok) return out;
  }
  const out = {};
  const pool = unknown.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  let k = 0;
  for (const p of who) { out[p] = pool.slice(k, k + counts[p]); k += counts[p]; }
  return out;
}

// Play the round out with the heuristic. Returns tricks won per seat.
function rollout(hands, trick, trickSeats, leaderSeat, turnSeat, won, bids, played) {
  const h = hands.map(x => x.slice());
  const w = won.slice();
  const pl = played.slice();
  let t = trick.slice();
  let ts = trickSeats.slice();
  let seat = turnSeat;
  let lead = leaderSeat;
  for (let guard = 0; guard < 60; guard++) {
    if (t.length === 4) {
      const win = ts[winnerIx(t)];
      w[win]++;
      t = []; ts = []; lead = win; seat = win;
      if (!h[seat].length) break;
      continue;
    }
    if (!h[seat].length) break;
    const c = heuristic(h[seat], t, bids[seat] - w[seat], pl);
    h[seat].splice(h[seat].indexOf(c), 1);
    pl[c] = 1;
    t.push(c); ts.push(seat);
    seat = (seat + 1) % 4;
  }
  void lead;
  return w;
}

const pts10 = (bid, won) => (won >= bid ? bid * 10 + (won - bid) : -bid * 10);

function monteCarlo(view, botId, rng, { samples = 2000, budgetMs = 100, bidWeight = BID_WEIGHT } = {}) {
  const seats = view.players;
  const me = seats.indexOf(botId);
  const hand = view.hand.map(toNum);
  const trick = view.trick.map(t => toNum(t.c));
  const legal = legalNum(hand, trick);
  if (legal.length === 1) return legal[0];
  const played = new Array(52).fill(0);
  for (const t of view.tricks) for (const x of t.cards) played[toNum(x.c)] = 1;
  for (const c of trick) played[c] = 1;
  const known = new Set([...hand, ...played.map((v, i) => (v ? i : -1)).filter(i => i >= 0)]);
  const unknown = [];
  for (let c = 0; c < 52; c++) if (!known.has(c)) unknown.push(c);
  const others = [0, 1, 2, 3].filter(s => s !== me);
  const counts = {};
  for (const s of others) counts[s] = view.handCounts[seats[s]];
  const max = constraintsFrom(seats, view.tricks, view.trick);
  const bids = seats.map(id => view.bids[id] || 1);
  const won = seats.map(id => view.won[id] || 0);
  const trickSeats = view.trick.map(t => seats.indexOf(t.p));
  const leaderSeat = trickSeats.length ? trickSeats[0] : me;
  const total = new Array(legal.length).fill(0);
  const start = Date.now();
  let n = 0;
  // Cards each opponent has already played this round: with its sampled hand that gives the hand
  // it held when it bid, which should roughly match the bid it made.
  const playedBy = seats.map(() => []);
  for (const t of [...view.tricks.map(x => x.cards), view.trick]) for (const x of t) { const p = seats.indexOf(x.p); if (p >= 0) playedBy[p].push(toNum(x.c)); }
  const bidSeen = seats.map(id => Number.isInteger(view.bids[id]) && view.bids[id] > 0);
  for (; n < samples; n++) {
    if (n >= 12 && Date.now() - start > budgetMs) break;
    const deal = sampleDeal(unknown, others, counts, max, rng);
    const hands = [[], [], [], []];
    hands[me] = hand;
    let weight = 1;
    for (const s of others) {
      hands[s] = deal[s];
      if (bidWeight > 0 && bidSeen[s]) {
        const d = estimateNum([...deal[s], ...playedBy[s]]) + OFFSET - bids[s];
        weight *= Math.exp(-bidWeight * d * d);
      }
    }
    for (let i = 0; i < legal.length; i++) {
      const c = legal[i];
      const h2 = hands.slice();
      h2[me] = hand.filter(x => x !== c);
      const pl = played.slice(); pl[c] = 1;
      const w = rollout(h2, [...trick, c], [...trickSeats, me], leaderSeat, (me + 1) % 4, won, bids, pl);
      let u = pts10(bids[me], w[me]);
      for (const s of others) u -= 0.25 * pts10(bids[s], w[s]);
      total[i] += weight * u;
    }
  }
  let best = 0;
  for (let i = 1; i < legal.length; i++) if (total[i] > total[best]) best = i;
  return legal[best];
}

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));

export function chooseCard(view, botId, difficulty, rng, mc) {
  const seats = view.players;
  const me = seats.indexOf(botId);
  const hand = view.hand.map(toNum);
  const trick = view.trick.map(t => toNum(t.c));
  const legal = legalNum(hand, trick);
  if (difficulty === 'easy' && rng() < 0.4) return toId(legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))]);
  if (difficulty === 'hard') return toId(monteCarlo(view, botId, rng, mc));
  const played = new Array(52).fill(0);
  for (const t of view.tricks) for (const x of t.cards) played[toNum(x.c)] = 1;
  for (const c of trick) played[c] = 1;
  const need = (view.bids[botId] || 0) - (view.won[botId] || 0);
  void me;
  return toId(heuristic(hand, trick, need, played));
}

export function chooseBid(hand, difficulty, rng) {
  if (difficulty === 'easy') {
    // Rough count of high cards, often off by one.
    const est = hand.filter(c => /^[AK]/.test(c)).length + Math.max(0, hand.filter(c => c.endsWith('S')).length - 4);
    const noise = rng() < 0.5 ? (rng() < 0.5 ? -1 : 1) : 0;
    return Math.min(8, Math.max(1, est + noise));
  }
  if (difficulty === 'hard') return learnedBid(hand, HARD_OFFSET);
  return learnedBid(hand);
}

// opts.mc overrides the hard search ({ samples, budgetMs }), e.g. a fixed sample count for
// reproducible tests and training.
export function botMove(view, botId, difficulty = 'medium', rng = Math.random, opts = {}) {
  if (!view || view.turn !== botId || !Array.isArray(view.hand) || (view.left || []).includes(botId)) return null;
  if (view.phase === 'bid') {
    return { move: { type: 'bid', n: chooseBid(view.hand, difficulty, rng) }, thinkMs: between(rng, 900, 2000) };
  }
  if (view.phase === 'play' && view.hand.length) {
    const card = chooseCard(view, botId, difficulty, rng, opts.mc);
    const quick = view.legal && view.legal.length === 1;
    return { move: { type: 'play', card }, thinkMs: quick ? between(rng, 400, 700) : between(rng, 600, 1500) };
  }
  return null;
}

export default botMove;
