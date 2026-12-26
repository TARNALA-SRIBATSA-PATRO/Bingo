// Rummy bot. It reads only its own view: its hand, the top of the discard pile, the wild rank and
// the public record of which cards each player took from the discard pile.
//
// Every decision runs the exhaustive grouping solver from index.js:
// - hand value = least deadwood over arrangements, plus a penalty while the hand still lacks a
//   pure sequence or a second sequence, minus a bonus for loose cards that are one card away from
//   a meld (pairs and near-runs);
// - discard: the card whose removal leaves the best hand value, plus a danger term for cards that
//   fit what the next player has been picking up from the discard pile;
// - draw: takes the open card when it improves the hand by more than a learned margin;
// - declares as soon as 13 of its 14 cards form a valid hand; drops a hopeless opening hand.
// The six weights are tuned by self-play in tools/train-rummy.mjs (policy.json). Medium plays
// them with noise, easy plays a rough heuristic with frequent slips.
import policy from './policy.json' with { type: 'json' };
import { solveHand, isWild } from './index.js';
import { rankOf, suitOf, rankValue, removeOne } from '../cards/deck.js';

export const PARAMS = ['noPure', 'noSeq', 'near', 'danger', 'takeGain', 'dropAt'];
export const DEFAULT_WEIGHTS = { noPure: 20, noSeq: 8, near: 3, danger: 4, takeGain: 2, dropAt: 110 };
let W = { ...DEFAULT_WEIGHTS, ...(policy && policy.weights ? policy.weights : {}) };
export function setWeights(w) { W = { ...DEFAULT_WEIGHTS, ...w }; }
export function getWeights() { return { ...W }; }

const CL = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2]];

function nearCount(loose, wildRank) {
  let n = 0;
  const cards = loose.filter((c) => !isWild(c, wildRank));
  for (let a = 0; a < cards.length; a++) {
    for (let b = a + 1; b < cards.length; b++) {
      const x = cards[a], y = cards[b];
      if (x === y) continue;
      if (rankOf(x) === rankOf(y)) n++;
      else if (suitOf(x) === suitOf(y)) {
        const d = Math.abs(rankValue(x) - rankValue(y));
        const d2 = Math.min(d, Math.abs((rankValue(x) % 14 || 1) - (rankValue(y) % 14 || 1)));
        if (d2 <= 2) n++;
      }
    }
  }
  return Math.min(n, 6);
}

// Lower is better.
export function handValue(hand, wildRank, w = W, memo) {
  const sol = solveHand(hand, wildRank, memo);
  let best = Infinity, bestK = 0;
  for (let k = 0; k < 5; k++) {
    if (sol.val[k] >= 1e9) continue;
    const [p, s] = CL[k];
    const v = sol.val[k] + (p ? 0 : w.noPure) + (2 - s) * w.noSeq;
    if (v < best) { best = v; bestK = k; }
  }
  if (w.near) {
    const a = sol.arrange(bestK);
    if (a) best -= w.near * nearCount(a.loose, wildRank);
  }
  return { value: best, sol };
}

function nextPlayer(view, me) {
  const order = view.seats || view.players;
  let i = order.indexOf(me);
  for (let k = 0; k < order.length; k++) {
    i = (i + 1) % order.length;
    const p = order[i];
    if (p !== me && view.status?.[p] === 'in') return p;
  }
  return null;
}

// How well `card` fits what `picks` (cards the next player took from the pile) suggest.
export function danger(card, picks, wildRank) {
  if (isWild(card, wildRank) || !picks || !picks.length) return 0;
  let d = 0;
  for (const q of picks) {
    if (isWild(q, wildRank)) continue;
    if (rankOf(q) === rankOf(card) && q !== card) d += 1;
    else if (suitOf(q) === suitOf(card)) {
      const gap = Math.abs(rankValue(q) - rankValue(card));
      if (gap === 1) d += 1; else if (gap === 2) d += 0.6;
    }
  }
  return Math.min(d, 2);
}

const uniq = (a) => [...new Set(a)];
const pickRand = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

// Best discard from a 14-card hand: { card, value, declare: groups | null }.
export function chooseDiscard(hand, view, me, w = W, opts = {}) {
  const wild = view.wildRank;
  const memo = new Map();
  const nxt = nextPlayer(view, me);
  const picks = nxt ? view.pickups?.[nxt] || [] : [];
  let best = null;
  for (const c of uniq(hand)) {
    if (view.mustKeep && c === view.mustKeep && hand.filter((x) => x === c).length < 2) continue;
    const rest = removeOne(hand, c);
    const { value, sol } = handValue(rest, wild, w, memo);
    if (sol.val[4] === 0) {
      return { card: c, value: -1e6, declare: sol.arrange(4).groups };
    }
    let v = value + (opts.noDanger ? 0 : w.danger * danger(c, picks, wild));
    if (opts.noise) v += (opts.rng() - 0.5) * opts.noise;
    if (!best || v < best.value) best = { card: c, value: v, declare: null };
  }
  return best;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !Array.isArray(view.hand)) return null;
  const hand = view.hand;
  const wild = view.wildRank;
  const think = (lo, hi) => Math.round(lo + rng() * (hi - lo));
  const easy = difficulty === 'easy';
  const medium = difficulty === 'medium';

  if (view.step === 'draw') {
    const now = handValue(hand, wild);
    if (!view.hasDrawn?.[botId] && !easy && now.value > W.dropAt) {
      return { move: { type: 'drop' }, thinkMs: think(900, 1800) };
    }
    const top = view.discardTop;
    // Never take back a card it threw away earlier (that only loops).
    const mine = view.discards?.[botId] || [];
    if (top && view.discardCount > 0 && !view.openBlocked && !mine.includes(top)) {
      const withTop = hand.concat(top);
      const alt = chooseDiscard(withTop, { ...view, mustKeep: top }, botId, W, { noDanger: true });
      const gain = now.value - (alt ? alt.value : Infinity);
      const margin = easy ? 6 : W.takeGain;
      const take = alt && (alt.declare || gain > margin) && !(easy && rng() < 0.4);
      if (take || view.stockCount === 0) return { move: { type: 'draw', from: 'discard' }, thinkMs: think(500, 1300) };
    }
    return { move: { type: 'draw', from: 'stock' }, thinkMs: think(400, 1100) };
  }

  // Discard step (14 cards).
  if (easy) {
    // Rough: declares when it sees it, otherwise throws a high loose card, often a random one.
    const best = chooseDiscard(hand, view, botId, W, { noDanger: true, noise: 14, rng });
    if (best.declare && rng() < 0.85) return { move: { type: 'declare', groups: best.declare }, thinkMs: think(1200, 2200) };
    if (rng() < 0.25) {
      const pool = uniq(hand).filter((c) => !isWild(c, wild) && !(view.mustKeep === c));
      if (pool.length) return { move: { type: 'discard', card: pickRand(pool, rng) }, thinkMs: think(600, 1500) };
    }
    const card = best.declare ? best.card : best.card;
    return { move: { type: 'discard', card }, thinkMs: think(600, 1500) };
  }
  const best = chooseDiscard(hand, view, botId, W, medium ? { noise: 5, rng, noDanger: rng() < 0.3 } : {});
  if (best.declare) return { move: { type: 'declare', groups: best.declare }, thinkMs: think(1200, 2400) };
  return { move: { type: 'discard', card: best.card }, thinkMs: think(600, 1600) };
}
