// Bagh-Chal bot: iterative-deepening alpha-beta (negamax) on the compact engine with a learned
// linear evaluation, scored for the tigers (the goats use its negation). Weights in policy.json come
// from self-play (tools/train-baghchal.mjs). Features:
//   0 goats captured            1 tiger moves (mobility)       2 goats a tiger can take now
//   3 tigers with no move       4 goats on the outer edge      5 empty points next to a tiger
//   6 goats still in hand       7 goats open to a jump later (on a line with an empty point on one side
//                                 and an empty point or a tiger on the other)
// Easy searches shallow and often plays a random move; medium searches a little deeper with noise;
// hard searches within a node budget (deterministic), with an 80 ms wall-clock guard.

import policy from './policy.json' with { type: 'json' };
import { GEO, legalActions, playAction, GOAT, TIGER } from './index.js';

export const FEATURES = 8;
export const DEFAULT_W = policy.w;
const WIN = 100000;

const EDGE = {};
const MID = {}; // MID[v][p] = [[a, c], ...]: the line segments a-p-c with p in the middle
for (const [v, g] of Object.entries(GEO)) {
  MID[v] = Array.from({ length: g.n }, () => []);
  for (let a = 0; a < g.n; a++) for (const [o, t] of g.jumps[a]) if (a < t) MID[v][o].push([a, t]);
  const xs = g.xy.map((p) => p[0]), ys = g.xy.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), maxY = Math.max(...ys);
  EDGE[v] = g.xy.map(([x, y], i) => (g.adj[i].length <= 3 || x === minX || x === maxX || y === maxY ? 1 : 0));
}

export function features(pos) {
  const g = GEO[pos.v], b = pos.b, f = new Array(FEATURES).fill(0);
  f[0] = pos.cap;
  const prey = new Set();
  for (let i = 0; i < g.n; i++) {
    const v = b[i];
    if (v === TIGER) {
      let m = 0;
      for (const t of g.adj[i]) if (!b[t]) { m++; f[5]++; }
      for (const [o, t] of g.jumps[i]) if (b[o] === GOAT && !b[t]) { m++; prey.add(o); }
      f[1] += m;
      if (!m) f[3]++;
    } else if (v === GOAT) {
      if (EDGE[pos.v][i]) f[4]++;
      for (const [a, c] of MID[pos.v][i]) {
        if ((!b[a] && b[c] !== GOAT) || (!b[c] && b[a] !== GOAT)) { f[7]++; break; }
      }
    }
  }
  f[2] = prey.size;
  f[6] = pos.hand;
  return f;
}

// Score from the tigers' point of view.
export function evaluate(pos, w = DEFAULT_W) {
  const f = features(pos);
  let e = 0;
  for (let i = 0; i < FEATURES; i++) e += w[i] * f[i];
  return e;
}

// Captures first for the tigers; for the goats, moves that leave nothing to capture first.
function order(pos, acts) {
  if (pos.side === TIGER) return acts.slice().sort((a, b) => b.length - a.length);
  const g = GEO[pos.v];
  const score = (a) => {
    let k = 0;
    const to = a[1];
    for (const t of g.adj[to]) if (pos.b[t] === TIGER) k -= 1;
    if (EDGE[pos.v][to]) k += 1;
    return k;
  };
  return acts.map((a) => [score(a), a]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
}

// Returns { action, score } for pos.side, or null with no legal action.
export function search(pos, depth, budget, w = DEFAULT_W, rng = Math.random, noise = 0) {
  const root = legalActions(pos);
  if (!root.length) return null;
  if (root.length === 1) return { action: root[0], score: 0 };
  let nodes = 0;
  // A wall-clock guard on top of the node budget keeps a busy machine under ~80 ms.
  const clock = globalThis.performance || Date;
  const t0 = clock.now();
  const over = () => nodes > budget || ((nodes & 255) === 0 && clock.now() - t0 > 80 && (budget = 0, true));
  const sign = (p) => (p.side === TIGER ? 1 : -1);
  function nega(p, d, alpha, beta, ply) {
    nodes++;
    if (p.cap >= p.target) return p.side === TIGER ? WIN - ply : -WIN + ply;
    const raw = legalActions(p);
    if (!raw.length) return -WIN + ply;
    if (d <= 0 || over()) return sign(p) * evaluate(p, w);
    const acts = d > 1 ? order(p, raw) : raw;
    let best = -Infinity;
    for (const a of acts) {
      const v = -nega(playAction(p, a), d - 1, -beta, -alpha, ply + 1);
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
      let v = -nega(playAction(pos, a), d - 1, -Infinity, -alpha, 1);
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
  return { action: bestA, score: bestS };
}

export const LEVEL = {
  easy: { depth: 1, budget: 300, noise: 3, slip: 0.4 },
  medium: { depth: 3, budget: 3000, noise: 1, slip: 0.08 },
  hard: { depth: 7, budget: 6000, noise: 0, slip: 0 },
};

export function posFromView(view) {
  return { v: view.variant, b: view.board.slice(), hand: view.hand, cap: view.captured, side: view.turn === view.goats ? GOAT : TIGER, target: view.target };
}

export function chooseAction(pos, difficulty, rng = Math.random, w = DEFAULT_W) {
  const lv = LEVEL[difficulty] || LEVEL.medium;
  const acts = legalActions(pos);
  if (!acts.length) return null;
  if (lv.slip && rng() < lv.slip) return acts[Math.min(acts.length - 1, Math.floor(rng() * acts.length))];
  return search(pos, lv.depth, lv.budget, w, rng, lv.noise).action;
}

export function toMove(a) {
  return a[0] < 0 ? { type: 'place', to: a[1] } : { type: 'move', from: a[0], to: a[1] };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !Array.isArray(view.board) || !GEO[view.variant]) return null;
  const a = chooseAction(posFromView(view), difficulty, rng);
  if (!a) return null;
  const quick = view.legal && view.legal.length === 1;
  const thinkMs = Math.round(Math.min(2000, Math.max(450, (quick ? 500 : 800) + rng() * 700 + (difficulty === 'hard' ? 200 : 0))));
  return { move: toMove(a), thinkMs };
}
