// Crazy Eights bot. Uses only its own view (own hand, table, hand counts) and never peeks at hidden
// cards. Every legal action (each playable card, with each suit for an 8; draw; pass) gets a linear
// score from a handful of hand-shaped features; hard plays the weights learned by self-play
// (tools/train-crazy8.mjs -> policy.json, a cross-entropy search over the weights against the
// previous champion). Medium plays the same scorer with deliberate slips; easy mostly plays at random.
// The features encode: hold 8s for later, shed high points, keep control of a long suit, and punish a
// next player who is nearly out with 2s, skips and reversals.

import policy from './policy.json' with { type: 'json' };
import { cardPoints } from './index.js';

export const FEATURES = [
  'pts', 'is8', 'suitLeft', 'rankLeft', 'is2', 'isQ', 'isA',
  'atk2Low', 'atkQLow', 'atkALow', 'is8Small', 'stack', 'drawBias', 'takePenalty', 'passBias', 'long8Suit', 'stranded', 'oppLow8',
];
export const DEFAULT_W = {
  pts: 1.0, is8: -3.0, suitLeft: 0.8, rankLeft: 0.3, is2: 0.3, isQ: 0.3, isA: 0.2,
  atk2Low: 2.0, atkQLow: 2.0, atkALow: 1.0, is8Small: 4.0, stack: 3.0,
  drawBias: -2.5, takePenalty: -1.0, passBias: -1.0, long8Suit: 0.5, stranded: -1.0, oppLow8: 0,
};
export const HARD_W = { ...DEFAULT_W, ...(policy.w || {}) };

const rankOf = (c) => c.slice(0, -1);
const suitOf = (c) => c.slice(-1);

function nextPlayer(view, id) {
  const ps = view.players, n = ps.length, i = ps.indexOf(id);
  return ps[(((i + view.dir) % n) + n) % n];
}

// Score of every legal action, as [{ move, score }].
export function scoreActions(view, botId, w) {
  const hand = view.hand || [];
  const power = !!(view.options && view.options.power);
  const nxt = nextPlayer(view, botId);
  const low = (view.counts[nxt] || 9) <= 2 ? 1 : 0;
  const out = [];
  const seen = new Set();
  for (const c of view.playable || []) {
    if (seen.has(c)) continue;
    seen.add(c);
    const r = rankOf(c);
    const rest = hand.slice();
    rest.splice(rest.indexOf(c), 1);
    const suits = r === '8' ? ['S', 'H', 'D', 'C'] : [suitOf(c)];
    for (const s of suits) {
      const suitLeft = rest.filter((x) => suitOf(x) === s && rankOf(x) !== '8').length / 7;
      const rankLeft = rest.filter((x) => rankOf(x) === r).length / 3;
      const f = {
        pts: r === '8' ? 0 : cardPoints(c) / 10,
        is8: r === '8' ? 1 : 0,
        suitLeft,
        rankLeft,
        is2: power && r === '2' ? 1 : 0,
        isQ: power && r === 'Q' ? 1 : 0,
        isA: power && r === 'A' ? 1 : 0,
        atk2Low: power && r === '2' ? low : 0,
        atkQLow: power && r === 'Q' ? low : 0,
        atkALow: power && r === 'A' ? low : 0,
        is8Small: r === '8' && rest.length <= 2 ? 1 : 0,
        stack: view.pending > 0 && r === '2' ? 1 : 0,
        long8Suit: r === '8' ? suitLeft : 0,
        stranded: rest.filter((x) => rankOf(x) !== '8' && suitOf(x) !== s && rankOf(x) !== r).length / 7,
        oppLow8: r === '8' ? low : 0,
      };
      let score = rest.length === 0 ? 1000 : 0;
      for (const k of FEATURES) if (f[k]) score += w[k] * f[k];
      // An 8 with no cards to follow in the chosen suit is a poor choice; keep a tiny tie-break by suit order.
      out.push({ move: r === '8' ? { type: 'play', card: c, suit: s } : { type: 'play', card: c }, score });
    }
  }
  if (view.canDraw) {
    const score = view.pending > 0 ? w.takePenalty * view.pending : w.drawBias + (hand.some((x) => rankOf(x) === '8') ? 0 : 0);
    out.push({ move: { type: 'draw' }, score });
  }
  if (view.canPass) out.push({ move: { type: 'pass' }, score: w.passBias });
  return out;
}

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

export function chooseMove(view, botId, w, rng = Math.random, noise = 0) {
  const acts = scoreActions(view, botId, w);
  if (!acts.length) return null;
  let best = acts[0], bs = -Infinity;
  for (const a of acts) {
    const s = a.score + (noise ? (rng() - 0.5) * noise : 0) + rng() * 1e-6;
    if (s > bs) { bs = s; best = a; }
  }
  return best.move;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !view.hand) return null;
  const acts = scoreActions(view, botId, HARD_W);
  if (!acts.length) return null;
  let move;
  if (difficulty === 'easy') {
    // Random among the plays, now and then drawing instead; no sense of what matters.
    const plays = acts.filter((a) => a.move.type === 'play');
    const others = acts.filter((a) => a.move.type !== 'play');
    move = (plays.length && (!others.length || rng() < 0.8) ? pick(plays, rng) : pick(others.length ? others : plays, rng)).move;
  } else if (difficulty === 'medium') {
    move = rng() < 0.25 ? pick(acts, rng).move : chooseMove(view, botId, HARD_W, rng, 3);
  } else {
    move = chooseMove(view, botId, HARD_W, rng, 0);
  }
  const hand = view.hand.length;
  const base = move.type === 'play' ? 650 : 800;
  const thinkMs = Math.round(Math.min(1900, Math.max(450, base + rng() * 700 + (hand > 5 ? 150 : 0))));
  return { move, thinkMs };
}
