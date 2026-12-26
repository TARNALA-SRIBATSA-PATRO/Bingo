// Rang Rush bot. Uses only its own view (own hand, the table, hand counts) and never peeks at
// hidden cards. Every legal action (each playable card, with each colour for a wild; draw; pass)
// gets a linear score from hand-shaped features; hard plays the weights learned by self-play
// (tools/train-rangrush.mjs -> policy.json, a cross-entropy search against the previous champion).
// Medium plays the same scorer with noise and slips; easy mostly plays at random, sometimes forgets
// to call its last card and is slow to catch others.
//
// Calls and catches come first: a bot about to leave itself one card calls with the play (easy
// forgets now and then), and a bot whose turn it is catches anyone who forgot to call.

import policy from './policy.json' with { type: 'json' };
import { cardPoints, isWild, colorOf, faceOf, COLORS } from './index.js';

export const FEATURES = [
  'pts', 'wild', 'toofan', 'colorLeft', 'faceLeft', 'skip', 'rev', 'plus2', 'shield',
  'atkLow', 'wildSmall', 'stack', 'block', 'shieldIdle', 'drawBias', 'takePenalty', 'passBias',
  'stranded', 'colorMajor', 'oppLowColor', 'nextBig',
];
export const DEFAULT_W = {
  pts: 1.0, wild: -2.5, toofan: -1.0, colorLeft: 0.8, faceLeft: 0.3, skip: 0.3, rev: 0.2, plus2: 0.3, shield: -1.0,
  atkLow: 2.0, wildSmall: 4.0, stack: 2.0, block: 3.0, shieldIdle: -1.0, drawBias: -2.5, takePenalty: -0.8, passBias: -1.0,
  stranded: -1.0, colorMajor: 1.0, oppLowColor: 0, nextBig: 0,
};
export const HARD_W = { ...DEFAULT_W, ...((policy && policy.w) || {}) };

function nextPlayer(view, id, k = 1) {
  const ps = view.players, n = ps.length, i = ps.indexOf(id);
  return ps[(((i + view.dir * k) % n) + n) % n];
}

// Score of every legal turn action, as [{ move, score }]. Needs view.turn === botId.
export function scoreActions(view, botId, w) {
  const hand = view.hand || [];
  const nxt = nextPlayer(view, botId);
  const nCount = view.counts[nxt] ?? 9;
  const low = nCount <= 2 ? 1 : 0;
  const out = [];
  const seen = new Set();
  const colCount = (cards, c) => cards.filter((x) => colorOf(x) === c).length;
  for (const card of view.playable || []) {
    if (seen.has(card)) continue;
    seen.add(card);
    const rest = hand.slice();
    rest.splice(rest.indexOf(card), 1);
    const face = faceOf(card);
    const colors = isWild(card) ? COLORS : [colorOf(card)];
    for (const col of colors) {
      const colorLeft = colCount(rest, col) / 7;
      const wildsLeft = rest.filter(isWild).length;
      const f = {
        pts: cardPoints(card) / 10,
        wild: card === 'W' ? 1 : 0,
        toofan: card === 'T' ? 1 : 0,
        colorLeft,
        faceLeft: isWild(card) ? 0 : rest.filter((x) => faceOf(x) === face).length / 3,
        skip: face === 'S' ? 1 : 0,
        rev: face === 'U' ? 1 : 0,
        plus2: face === 'D' ? 1 : 0,
        shield: face === 'H' ? 1 : 0,
        atkLow: (face === 'S' || face === 'U' || face === 'D' || card === 'T') ? low : 0,
        wildSmall: isWild(card) && rest.length <= 2 ? 1 : 0,
        stack: view.pending > 0 && (face === 'D' || card === 'T') ? 1 : 0,
        block: view.pending > 0 && face === 'H' ? view.pending / 4 : 0,
        shieldIdle: view.pending === 0 && face === 'H' ? 1 : 0,
        stranded: rest.filter((x) => !isWild(x) && colorOf(x) !== col && faceOf(x) !== face).length / 7,
        colorMajor: isWild(card) ? colorLeft : 0,
        oppLowColor: isWild(card) ? low * (1 - colorLeft) : 0,
        nextBig: (face === 'D' || card === 'T') ? Math.min(1, nCount / 10) : 0,
      };
      let score = rest.length === 0 ? 1000 : 0;
      // A wild without a colour to follow, or a held wild when anything else fits, is a waste.
      if (rest.length && wildsLeft === rest.length && isWild(card)) score += 0.5;
      for (const k of FEATURES) if (f[k]) score += w[k] * f[k];
      out.push({ move: isWild(card) ? { type: 'play', card, color: col } : { type: 'play', card }, score });
    }
  }
  if (view.canDraw) {
    const score = view.pending > 0 ? w.takePenalty * view.pending : w.drawBias;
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

// Add the last-card call to a play that leaves one card.
function withCall(view, move, difficulty, rng) {
  if (move.type !== 'play' || (view.hand || []).length !== 2) return move;
  const forget = difficulty === 'easy' ? 0.35 : difficulty === 'medium' ? 0.08 : 0;
  return rng() < forget ? move : { ...move, call: true };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || !view.hand) return null;
  // Forgot to call: call now (the engine asks a bot only on its own turn).
  if (view.canCall) return { move: { type: 'call' }, thinkMs: Math.round(350 + rng() * 300) };
  if (view.turn !== botId) return null;
  if (view.canCatch) {
    const chance = difficulty === 'easy' ? 0.4 : difficulty === 'medium' ? 0.85 : 1;
    if (rng() < chance) return { move: { type: 'catch' }, thinkMs: Math.round(500 + rng() * 400) };
  }
  const acts = scoreActions(view, botId, HARD_W);
  if (!acts.length) return null;
  let move;
  if (difficulty === 'easy') {
    // Random among the plays, now and then drawing instead; no sense of what matters.
    const plays = acts.filter((a) => a.move.type === 'play');
    const others = acts.filter((a) => a.move.type !== 'play');
    move = (plays.length && (!others.length || rng() < 0.8) ? pick(plays, rng) : pick(others.length ? others : plays, rng)).move;
  } else if (difficulty === 'medium') {
    move = rng() < 0.22 ? pick(acts, rng).move : chooseMove(view, botId, HARD_W, rng, 3);
  } else {
    move = chooseMove(view, botId, HARD_W, rng, 0);
  }
  move = withCall(view, move, difficulty, rng);
  const base = move.type === 'play' ? 700 : 850;
  const thinkMs = Math.round(Math.min(1900, Math.max(450, base + rng() * 700 + (view.hand.length > 6 ? 150 : 0))));
  return { move, thinkMs };
}
