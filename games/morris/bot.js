// Nine Men's Morris bot: iterative-deepening alpha-beta (negamax) on the compact engine with a
// learned linear evaluation. Weights in policy.json come from self-play evolution
// (tools/train-morris.mjs). Features (own minus opponent, from the side to move):
//   0 pieces (board + hand)  1 pieces in hand  2 closed mills  3 open twos (two own + empty third)
//   4 mobility  5 blocked pieces  6 double-mill configurations  7 "can fly" flag
// Easy searches one ply and often plays a random legal action; medium searches a little deeper
// with noise; hard searches deep within a node budget (a 50 ms wall-clock cap guards busy machines).

import policy from './policy.json' with { type: 'json' };
import { legalActions, playAction, loser, decodeAction, ADJ, MILLS, MILLS_AT, A_MOVE, A_REMOVE, inMill, countOn } from './index.js';

export const FEATURES = 8;
export const DEFAULT_W = policy.w;
const WIN = 100000;

// Scratch buffers reused by every call (the search is single-threaded and synchronous).
const TWO_ME = new Int8Array(24), TWO_OP = new Int8Array(24);

export function features(pos, f = new Array(FEATURES)) {
  const b = pos.b, me = pos.side, op = 3 - me;
  for (let i = 0; i < FEATURES; i++) f[i] = 0;
  let nMe = 0, nOp = 0;
  for (let i = 0; i < 24; i++) {
    const v = b[i];
    if (!v) continue;
    const sg = v === me ? 1 : -1;
    if (v === me) nMe++; else nOp++;
    let free = 0;
    const adj = ADJ[i];
    for (let k = 0; k < adj.length; k++) if (!b[adj[k]]) free++;
    f[4] += sg * free;
    if (!free) f[5] += sg;
  }
  f[0] = nMe + pos.hand[me] - nOp - pos.hand[op];
  f[1] = pos.hand[me] - pos.hand[op];
  // TWO_*[p] = number of open twos of each colour that point p completes
  TWO_ME.fill(0); TWO_OP.fill(0);
  for (let k = 0; k < MILLS.length; k++) {
    const m = MILLS[k];
    const a = b[m[0]], c = b[m[1]], d = b[m[2]];
    if (a && a === c && c === d) { f[2] += a === me ? 1 : -1; continue; }
    const own = (a === me) + (c === me) + (d === me);
    const opp = (a === op) + (c === op) + (d === op);
    if (own + opp !== 2) continue;
    const empty = !a ? m[0] : !c ? m[1] : m[2];
    if (own === 2) { f[3] += 1; TWO_ME[empty]++; }
    else if (opp === 2) { f[3] -= 1; TWO_OP[empty]++; }
  }
  // Double mill: a piece in a closed mill next to an empty point that would close another mill.
  for (let i = 0; i < 24; i++) {
    const v = b[i];
    if (!v || !inMill(b, i)) continue;
    const two = v === me ? TWO_ME : TWO_OP;
    const adj = ADJ[i];
    for (let k = 0; k < adj.length; k++) { const t = adj[k]; if (!b[t] && two[t]) { f[6] += v === me ? 1 : -1; break; } }
  }
  if (pos.flying) {
    if (pos.hand[me] === 0 && nMe === 3) f[7] += 1;
    if (pos.hand[op] === 0 && nOp === 3) f[7] -= 1;
  }
  return f;
}

const FBUF = new Array(FEATURES).fill(0);
export function evaluate(pos, w = DEFAULT_W) {
  const f = features(pos, FBUF);
  let e = 0;
  for (let i = 0; i < FEATURES; i++) e += w[i] * f[i];
  return e;
}

// Mill-closing actions and removals first, then the rest.
function order(pos, acts) {
  const b = pos.b, s = pos.side;
  const score = (a) => {
    if (a >= A_REMOVE) return 5;
    const to = a >= A_MOVE ? (a - A_MOVE) % 24 : a;
    const from = a >= A_MOVE ? ((a - A_MOVE) / 24) | 0 : -1;
    let k = 0;
    for (const m of MILLS_AT[to]) {
      let own = 0;
      for (const p of m) if (p !== to && p !== from && b[p] === s) own++;
      if (own === 2) k += 3;
      let opp = 0;
      for (const p of m) if (p !== to && b[p] === 3 - s) opp++;
      if (opp === 2) k += 2; // block
    }
    return k;
  };
  return acts.map((a) => [score(a), a]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
}

// Returns { action, score } for pos.side, or null with no legal action.
// `budget` (nodes) keeps play reproducible; `capMs` is only a safety net for a busy machine:
// the clock is read every 64 nodes and, past the cap, the search stops like an exhausted budget.
export function search(pos, depth, budget, w = DEFAULT_W, rng = Math.random, noise = 0, capMs = 0) {
  const root = legalActions(pos);
  if (!root.length) return null;
  if (root.length === 1) return { action: root[0], score: 0, nodes: 0 };
  let nodes = 0;
  const t0 = capMs ? performance.now() : 0;
  function nega(p, d, alpha, beta, ply) {
    nodes++;
    if (capMs && (nodes & 63) === 0 && nodes <= budget && performance.now() - t0 > capMs) budget = nodes - 1;
    if (!p.pending && p.hand[p.side] + countOn(p.b, p.side) < 3) return -WIN + ply;
    if ((d <= 0 && !p.pending) || nodes > budget) return evaluate(p, w);
    const raw = legalActions(p);
    if (!raw.length) return -WIN + ply;
    const acts = d > 1 ? order(p, raw) : raw;
    let best = -Infinity;
    for (const a of acts) {
      const c = playAction(p, a);
      const v = c.side === p.side ? nega(c, d, alpha, beta, ply + 1) : -nega(c, d - 1, -beta, -alpha, ply + 1);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  let ordered = order(pos, root);
  let bestA = ordered[0], bestS = -Infinity;
  for (let d = 1; d <= depth; d++) {
    let cur = ordered[0], curS = -Infinity, alpha = -Infinity;
    const scores = new Map();
    for (const a of ordered) {
      const c = playAction(pos, a);
      let v = c.side === pos.side ? nega(c, d, alpha, Infinity, 1) : -nega(c, d - 1, -Infinity, -alpha, 1);
      if (noise) v += (rng() - 0.5) * noise;
      scores.set(a, v);
      if (v > curS) { curS = v; cur = a; }
      if (curS > alpha) alpha = curS;
    }
    if (nodes > budget && d > 1) break; // incomplete iteration: keep the previous answer
    bestA = cur; bestS = curS;
    ordered = ordered.slice().sort((x, y) => (scores.get(y) ?? -Infinity) - (scores.get(x) ?? -Infinity));
    if (Math.abs(bestS) > WIN / 2) break;
  }
  return { action: bestA, score: bestS, nodes };
}

export const LEVEL = {
  easy: { depth: 1, budget: 400, noise: 1.5, slip: 0.35 },
  medium: { depth: 3, budget: 3000, noise: 0.6, slip: 0.06 },
  hard: { depth: 8, budget: 5000, noise: 0, slip: 0 },
};
// Wall-clock safety cap per move (ms); the node budgets above normally finish well inside it.
const CAP_MS = 50;


export function posFromView(view, botId) {
  const [a, b] = view.players;
  return {
    b: view.board.slice(),
    hand: [0, view.hand[a], view.hand[b]],
    side: botId === a ? 1 : 2,
    pending: view.pending === 'remove',
    flying: !!view.flying,
  };
}

export function chooseAction(pos, difficulty, rng = Math.random, w = DEFAULT_W) {
  const lv = LEVEL[difficulty] || LEVEL.medium;
  const acts = legalActions(pos);
  if (!acts.length) return null;
  if (lv.slip && rng() < lv.slip) return acts[Math.min(acts.length - 1, Math.floor(rng() * acts.length))];
  return search(pos, lv.depth, lv.budget, w, rng, lv.noise, CAP_MS).action;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !Array.isArray(view.board)) return null;
  const pos = posFromView(view, botId);
  const a = chooseAction(pos, difficulty, rng);
  if (a === null || a === undefined) return null;
  const move = decodeAction(a);
  const quick = move.type === 'remove' || (view.legal && view.legal.length === 1);
  const thinkMs = Math.round(Math.min(2000, Math.max(450, (quick ? 500 : 800) + rng() * 700 + (difficulty === 'hard' ? 200 : 0))));
  return { move, thinkMs };
}

export { countOn };
