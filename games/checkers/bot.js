// Checkers bot: iterative-deepening alpha-beta with a learned linear evaluation.
// The weights in policy.json come from self-play evolution (tools/train-checkers.mjs); features:
// men, kings, advancement, back rank, mobility, centre, edges (all as own minus opponent).
// Easy searches one ply and often plays a random legal move; medium searches three plies with
// slips; hard searches deep within a node budget (no wall-clock reads, so it is deterministic).

import policy from './policy.json' with { type: 'json' };
import { genMoves, applyToBoard } from './index.js';

export const FEATURES = 7;
export const DEFAULT_W = policy.w;

// Own minus opponent feature vector from `side`'s point of view.
export function features(board, side, withMobility = true, variant = 'english') {
  const f = new Array(FEATURES).fill(0);
  for (let sq = 0; sq < 64; sq++) {
    const v = board[sq];
    if (!v) continue;
    const s = Math.sign(v) === side ? 1 : -1;
    const r = sq >> 3, c = sq & 7;
    const king = Math.abs(v) === 2;
    if (king) f[1] += s; else f[0] += s;
    if (!king) {
      const adv = Math.sign(v) === 1 ? 7 - r : r; // rows advanced toward promotion
      f[2] += s * adv;
      if (adv === 0) f[3] += s; // still on its own back rank
    }
    if (r >= 2 && r <= 5 && c >= 2 && c <= 5) f[5] += s;
    if (c === 0 || c === 7) f[6] += s;
  }
  if (withMobility) {
    f[4] = genMoves(board, side, false, variant).length - genMoves(board, -side, false, variant).length;
  }
  return f;
}

export function evaluate(board, side, w = DEFAULT_W, variant = 'english') {
  const f = features(board, side, true, variant);
  let e = 0;
  for (let i = 0; i < FEATURES; i++) e += w[i] * f[i];
  return e;
}

const WIN = 100000;

// Search returning { move, score } for `side`. forced = capture rule in force.
export function search(board, side, forced, w, maxDepth, budget, rng, noise = 0, variant = 'english') {
  const rootMoves = genMoves(board, side, forced, variant);
  if (!rootMoves.length) return null;
  if (rootMoves.length === 1) return { mv: rootMoves[0], score: 0 };
  let nodes = 0;
  let aborted = false;

  function nega(b, s, depth, alpha, beta, ply) {
    nodes++;
    const moves = genMoves(b, s, forced, variant);
    if (!moves.length) return -WIN + ply;
    const jumping = moves[0].caps.length > 0;
    if (depth <= 0 && !(jumping && ply < maxDepth + 4)) return evaluate(b, s, w, variant);
    if (nodes > budget) { aborted = true; return evaluate(b, s, w, variant); }
    // Captures first, longer chains first.
    moves.sort((x, y) => y.caps.length - x.caps.length);
    let best = -Infinity;
    for (const m of moves) {
      const v = -nega(applyToBoard(b, m), -s, depth - 1, -beta, -alpha, ply + 1);
      if (aborted) return v;
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  let bestMove = rootMoves[0], bestScore = -Infinity;
  const order = rootMoves.slice().sort((x, y) => y.caps.length - x.caps.length);
  for (let d = 1; d <= maxDepth; d++) {
    let cur = null, curScore = -Infinity;
    let alpha = -Infinity;
    aborted = false;
    // Previous best first.
    order.sort((x, y) => (y === bestMove) - (x === bestMove));
    for (const m of order) {
      let v = -nega(applyToBoard(board, m), -side, d - 1, -Infinity, -alpha, 1);
      if (aborted) break;
      if (noise) v += (rng() - 0.5) * noise;
      if (v > curScore) { curScore = v; cur = m; }
      if (curScore > alpha) alpha = curScore;
    }
    if (aborted) break;
    bestMove = cur; bestScore = curScore;
    if (Math.abs(bestScore) > WIN / 2) break;
  }
  return { mv: bestMove, score: bestScore };
}

const LEVEL = {
  easy: { depth: 1, budget: 400, noise: 120 },
  medium: { depth: 3, budget: 2500, noise: 25 },
  hard: { depth: 12, budget: 14000, noise: 0 },
};

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const legal = view.legal;
  if (!legal || !legal.length) return null;
  const side = view.players[0] === botId ? 1 : -1;
  const lv = LEVEL[difficulty] || LEVEL.medium;
  const variant = view.variant || 'english';
  let path, jump = false;
  if (difficulty === 'easy' && rng() < 0.4) {
    path = legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  } else if (difficulty === 'medium' && rng() < 0.08) {
    path = legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  } else {
    const r = search(view.board, side, view.forced, DEFAULT_W, lv.depth, lv.budget, rng, lv.noise, variant);
    path = r ? r.mv.path : legal[0];
    jump = !!(r && r.mv.caps && r.mv.caps.length);
  }
  if (!jump) jump = path.length > 2 || !!view.capture;
  const base = legal.length === 1 ? 500 : jump ? 800 : 900;
  const thinkMs = Math.round(Math.min(2200, Math.max(450, base + rng() * 900 + (difficulty === 'hard' ? 250 : 0))));
  return { move: { type: 'move', path: path.slice() }, thinkMs };
}
