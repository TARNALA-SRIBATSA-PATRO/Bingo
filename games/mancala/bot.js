// Mancala bot. Alpha-beta (negamax) search over the Kalah rules. The leaf evaluation is a weighted sum
// of four features whose weights were tuned by self-play (tools/train-mancala.mjs -> policy.json):
// store difference, seeds on own side, extra-turn moves available, capture threats.
// easy: depth 1 with 30% random moves. medium: depth 4. hard: iterative deepening to depth 8 within 60 ms.
// Uses only the bot's own view (nothing is hidden in this game anyway).

import policy from './policy.json' with { type: 'json' };
import { sowInPlace, sweepIfDone, legalPits, storeOf } from './index.js';

export const WEIGHTS = policy.w;

// Features for one side, relative to its own pits: [seeds on side, extra-turn moves, best capture threat].
function sideFeatures(p, side) {
  const o = side * 7, opp = 12 - 2 * 0; // opposite of slot i is 12 - i
  let seeds = 0, extras = 0, threat = 0;
  for (let k = 0; k < 6; k++) {
    const n = p[o + k];
    seeds += n;
    if (n === 0) continue;
    if (n === 6 - k) extras++;
    else if (n < 13) {
      const t = k + n;
      if (t <= 5 && p[o + t] === 0) {
        const v = p[12 - (o + t)];
        if (v + 1 > threat) threat = v + 1;
      }
    }
  }
  return [seeds, extras, threat];
}

// Evaluation from `side`'s point of view.
export function evaluate(p, side, w = WEIGHTS) {
  const a = sideFeatures(p, side), b = sideFeatures(p, 1 - side);
  return w[0] * (p[storeOf(side)] - p[storeOf(1 - side)])
    + w[1] * (a[0] - b[0]) + w[2] * (a[1] - b[1]) + w[3] * (a[2] - b[2]);
}

function ordered(p, side) {
  const out = [];
  for (const k of legalPits(p, side)) {
    const q = p.slice();
    const r = sowInPlace(q, side, k);
    out.push({ k, key: (r.extra ? 100 : 0) + (r.capture ? 50 + r.capture.amount : 0) + k });
  }
  out.sort((x, y) => y.key - x.key);
  return out.map((x) => x.k);
}

class Abort extends Error {}

function negamax(p, side, depth, alpha, beta, ctx) {
  if (++ctx.nodes % 512 === 0 && ctx.deadline && performance.now() > ctx.deadline) throw new Abort();
  if (depth === 0) return evaluate(p, side, ctx.w);
  let best = -Infinity;
  for (const k of ordered(p, side)) {
    const q = p.slice();
    const r = sowInPlace(q, side, k);
    let v;
    if (sweepIfDone(q)) {
      const d = q[storeOf(side)] - q[storeOf(1 - side)];
      v = d > 0 ? 1000 + d : d < 0 ? -1000 + d : 0;
    } else if (r.extra) v = negamax(q, side, depth - 1, alpha, beta, ctx);
    else v = -negamax(q, 1 - side, depth - 1, -beta, -alpha, ctx);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

// Best pit for `side` searching to `depth` (or iteratively up to depth within timeMs). Returns { pit, depth }.
export function search(pits, side, depth, { w = WEIGHTS, timeMs = 0 } = {}) {
  const legal = legalPits(pits, side);
  if (legal.length === 1) return { pit: legal[0], depth: 0 };
  const ctx = { nodes: 0, w, deadline: timeMs ? performance.now() + timeMs : 0 };
  let best = { pit: ordered(pits, side)[0], depth: 0 };
  const from = timeMs ? 1 : depth;
  for (let d = from; d <= depth; d++) {
    try {
      let alpha = -Infinity, pit = -1, bestV = -Infinity;
      for (const k of ordered(pits, side)) {
        const q = pits.slice();
        const r = sowInPlace(q, side, k);
        let v;
        if (sweepIfDone(q)) {
          const dd = q[storeOf(side)] - q[storeOf(1 - side)];
          v = dd > 0 ? 1000 + dd : dd < 0 ? -1000 + dd : 0;
        } else if (r.extra) v = negamax(q, side, d - 1, alpha, Infinity, ctx);
        else v = -negamax(q, 1 - side, d - 1, -Infinity, -alpha, ctx);
        if (v > bestV) { bestV = v; pit = k; }
        if (v > alpha) alpha = v;
      }
      best = { pit, depth: d };
    } catch (e) {
      if (e instanceof Abort) break;
      throw e;
    }
  }
  return best;
}

// Simple opponent for tests and training: maximises the immediate store gain (extra turn and capture
// get a bonus).
export function greedyPit(pits, side, rng = Math.random) {
  let bestV = -Infinity, cands = [];
  for (const k of legalPits(pits, side)) {
    const q = pits.slice();
    const r = sowInPlace(q, side, k);
    const v = q[storeOf(side)] - pits[storeOf(side)] + (r.extra ? 0.5 : 0);
    if (v > bestV) { bestV = v; cands = [k]; } else if (v === bestV) cands.push(k);
  }
  return cands[Math.min(cands.length - 1, Math.floor(rng() * cands.length))];
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const side = view.players.indexOf(botId);
  if (side < 0) return null;
  const legal = legalPits(view.pits, side);
  if (!legal.length) return null;
  let pit;
  if (difficulty === 'easy') {
    pit = rng() < 0.3 ? legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))] : search(view.pits, side, 1).pit;
  } else if (difficulty === 'medium') {
    pit = search(view.pits, side, 4).pit;
  } else {
    pit = search(view.pits, side, 8, { timeMs: 60 }).pit;
  }
  const thinkMs = Math.round(Math.min(1500, Math.max(450, 600 + rng() * 700 + (legal.length > 3 ? 100 : 0))));
  return { move: { type: 'sow', pit }, thinkMs };
}
