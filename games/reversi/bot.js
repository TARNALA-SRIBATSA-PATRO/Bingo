// Reversi bot: negamax alpha-beta with a learned linear evaluation in three phases (opening,
// midgame, endgame). Weights in policy.json come from self-play evolution (tools/train-reversi.mjs).
// Features (own minus opponent): mobility, corners, X squares, C squares, frontier, discs, edges,
// plus a parity term. Hard also solves the last few empty squares exactly.

import policy from './policy.json' with { type: 'json' };
import { flipsFor, legalCells, playOn } from './index.js';

export const NF = 8;
export const DEFAULT_W = policy.w; // [phase][feature]

const CORNERS = [0, 7, 56, 63];
const XSQ = [[9, 0], [14, 7], [49, 56], [54, 63]];
const CSQ = [[1, 0], [8, 0], [6, 7], [15, 7], [48, 56], [57, 56], [55, 63], [62, 63]];
export const TABLE = [
  100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, -1, -1, -1, -1, -2, 10, 5, -2, -1, -1, -1, -1, -2, 5,
  5, -2, -1, -1, -1, -1, -2, 5, 10, -2, -1, -1, -1, -1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100,
];

export function features(board, me) {
  const op = 3 - me;
  const f = new Array(NF).fill(0);
  let empties = 0;
  for (let i = 0; i < 64; i++) {
    const v = board[i];
    if (v === 0) { empties++; continue; }
    const s = v === me ? 1 : -1;
    f[5] += s;
    const r = i >> 3, c = i & 7;
    if (r === 0 || r === 7 || c === 0 || c === 7) f[6] += s;
    // frontier: touches an empty square
    let front = false;
    for (let dr = -1; dr <= 1 && !front; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr, nc = c + dc;
      if ((dr || dc) && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === 0) { front = true; break; }
    }
    if (front) f[4] += s;
  }
  for (const q of CORNERS) if (board[q]) f[1] += board[q] === me ? 1 : -1;
  for (const [q, k] of XSQ) if (board[k] === 0 && board[q]) f[2] += board[q] === me ? 1 : -1;
  for (const [q, k] of CSQ) if (board[k] === 0 && board[q]) f[3] += board[q] === me ? 1 : -1;
  f[0] = legalCells(board, me).length - legalCells(board, op).length;
  f[7] = empties % 2 ? 1 : -1;
  return { f, empties };
}

const phaseOf = (e) => (e > 40 ? 0 : e > 14 ? 1 : 2);

export function evaluate(board, me, w = DEFAULT_W) {
  const { f, empties } = features(board, me);
  const ws = w[phaseOf(empties)];
  let e = 0;
  for (let i = 0; i < NF; i++) e += ws[i] * f[i];
  return e;
}

// Baseline used in tests and training: static position table.
export function tableEval(board, me) {
  let e = 0;
  for (let i = 0; i < 64; i++) if (board[i]) e += board[i] === me ? TABLE[i] : -TABLE[i];
  return e;
}

const WIN = 1e6;
const emptyCount = (b) => { let n = 0; for (let i = 0; i < 64; i++) if (b[i] === 0) n++; return n; };

// Returns { cell, score } for `me`, or null when there is no move.
export function search(board, me, depth, budget, evalFn, rng, noise = 0, exactAt = 0) {
  const root = legalCells(board, me);
  if (!root.length) return null;
  if (root.length === 1) return { cell: root[0], score: 0 };
  let nodes = 0;
  const order = (cells) => cells.sort((a, b) => TABLE[b] - TABLE[a]);

  function nega(b, s, d, alpha, beta, passed) {
    nodes++;
    const cells = legalCells(b, s);
    if (!cells.length) {
      if (passed) { // game over
        let t = 0;
        for (let i = 0; i < 64; i++) if (b[i]) t += b[i] === s ? 1 : -1;
        return t === 0 ? 0 : t > 0 ? WIN + t : -WIN + t;
      }
      return -nega(b, 3 - s, d, -beta, -alpha, true);
    }
    const exact = exactAt && emptyCount(b) <= exactAt;
    if (d <= 0 && !exact) return evalFn(b, s);
    if (nodes > budget && !exact) return evalFn(b, s);
    order(cells);
    let best = -Infinity;
    for (const c of cells) {
      const v = -nega(playOn(b, c, s), 3 - s, d - 1, -beta, -alpha, false);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  let bestCell = order(root.slice())[0], bestScore = -Infinity;
  const ordered = order(root.slice());
  for (let d = 1; d <= depth; d++) {
    let cur = null, curScore = -Infinity, alpha = -Infinity;
    const startNodes = nodes;
    ordered.sort((a, b) => (b === bestCell) - (a === bestCell));
    for (const c of ordered) {
      let v = -nega(playOn(board, c, me), 3 - me, d - 1, -Infinity, -alpha, false);
      if (noise) v += (rng() - 0.5) * noise;
      if (v > curScore) { curScore = v; cur = c; }
      if (curScore > alpha) alpha = curScore;
    }
    bestCell = cur; bestScore = curScore;
    if (nodes > budget || nodes - startNodes === 0) break;
    if (Math.abs(bestScore) > WIN / 2) break;
  }
  return { cell: bestCell, score: bestScore };
}

const LEVEL = {
  easy: { depth: 1, budget: 200, noise: 60, exact: 0 },
  medium: { depth: 3, budget: 1500, noise: 8, exact: 0 },
  hard: { depth: 5, budget: 1000, noise: 0, exact: 5 },
};

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const legal = view.legal;
  if (!legal || !legal.length) return null;
  const me = view.players[0] === botId ? 1 : 2;
  const lv = LEVEL[difficulty] || LEVEL.medium;
  let cell;
  if (difficulty === 'easy' && rng() < 0.35) cell = legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  else if (difficulty === 'medium' && rng() < 0.06) cell = legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  else cell = search(view.board, me, lv.depth, lv.budget, (b, s) => evaluate(b, s), rng, lv.noise, lv.exact).cell;
  const base = legal.length === 1 ? 450 : 800;
  const thinkMs = Math.round(Math.min(2000, Math.max(450, base + rng() * 800 + (difficulty === 'hard' ? 200 : 0))));
  return { move: { cell }, thinkMs };
}
