// Star Checkers bot. Uses only its own view (the board is public).
// Evaluation: a weighted sum of race features for the bot's own marbles; the weights are tuned by
// self-play in tools/train-starcheckers.mjs and saved to policy.json.
//   hard   : every move scored by the evaluation, the best few looked at once more with the bot's
//            own best follow-up move (two own moves ahead)
//   medium : one move ahead, a little noise
//   easy   : one move ahead with a lot of noise, and often a random move
import { allMoves, POINTS, opposite, progressDist, lateral, N_HOLES } from './index.js';
import POLICY from './policy.json' with { type: 'json' };

export const NF = 6;
// [ total distance, spread, lateral, in target, still at home, last straggler ]
export const DEFAULT_W = [1, 0.3, 0.15, 2, 1.5, 0.4];
const W0 = Array.isArray(POLICY?.w) && POLICY.w.length === NF && POLICY.w.every(Number.isFinite) ? POLICY.w : DEFAULT_W;
const GAMMA = Number.isFinite(POLICY?.gamma) ? POLICY.gamma : 0.6;

// Per point, per hole: distance left, lateral excess, in target, at home.
const DIST = [], LAT = [], INT = [], ATH = [];
for (let p = 0; p < 6; p++) {
  const t = new Set(POINTS[opposite(p)].cells), h = new Set(POINTS[p].cells);
  DIST.push(Int8Array.from({ length: N_HOLES }, (_, i) => progressDist(p, i)));
  LAT.push(Int8Array.from({ length: N_HOLES }, (_, i) => Math.max(0, lateral(p, i) - 2)));
  INT.push(Int8Array.from({ length: N_HOLES }, (_, i) => (t.has(i) ? 1 : 0)));
  ATH.push(Int8Array.from({ length: N_HOLES }, (_, i) => (h.has(i) ? 1 : 0)));
}

// Features of a set of marble positions for the player whose home is point `home`.
// `from`/`to` (optional) evaluate the set with one marble moved, without copying it.
export function features(cells, home, from = -1, to = -1) {
  const D = DIST[home], L = LAT[home], T = INT[home], H = ATH[home];
  let sum = 0, lat = 0, inT = 0, atH = 0, mx = 0, mn = 99, deep = 0;
  for (let j = 0; j < cells.length; j++) {
    const i = cells[j] === from ? to : cells[j];
    const d = D[i];
    sum += d;
    if (d > mx) mx = d;
    if (d < mn) mn = d;
    lat += L[i]; inT += T[i]; atH += H[i];
    if (d > 12) deep += d - 12;
  }
  // The 7th value (rows still to climb out of home) is not weighted by the policy; it drives the
  // home-limit urgency only.
  return [sum, mx - mn, lat, inT, atH, mx, deep];
}

export function evaluate(cells, home, w = W0, from = -1, to = -1, urgent = 0) {
  const f = features(cells, home, from, to);
  return -w[0] * f[0] - w[1] * f[1] - w[2] * f[2] + w[3] * f[3] - w[4] * f[4] - w[5] * f[5] - urgent * f[6];
}

function wonAfter(board, slot, target, from, to) {
  let own = 0;
  for (const i of POINTS[target].cells) {
    const v = i === to ? slot : i === from ? 0 : board[i];
    if (v === 0) return false;
    if (v === slot) own++;
  }
  return own > 0;
}

// Picks a path for `slot` (home point `home`) on `board`. opts: { w, gamma, k, noise, rng, deep }.
export function choose(board, slot, home, { w = W0, gamma = GAMMA, k = 6, noise = 0, rng = Math.random, deep = true, turnsLeft = 99 } = {}) {
  const moves = allMoves(board, slot);
  if (!moves.length) return null;
  const target = opposite(home);
  const T = INT[home];
  const cells = [];
  let rows = 0;
  for (let i = 0; i < N_HOLES; i++) if (board[i] === slot) { cells.push(i); if (DIST[home][i] > 12) rows += DIST[home][i] - 12; }
  // A marble still at home when the home limit comes puts the player out. `rows` is how many single
  // steps it would take to bring every home marble out; start early enough for all of them.
  const slack = turnsLeft - rows;
  const urgent = !rows ? 0 : slack <= 4 ? 60 : slack < 14 ? (14 - slack) * 2 : 0;
  const scored = [];
  for (const m of moves) {
    const from = m.path[0], to = m.path[m.path.length - 1];
    if (T[to] && wonAfter(board, slot, target, from, to)) return m.path;
    let v = evaluate(cells, home, w, from, to, urgent);
    if (noise) v += (rng() - 0.5) * noise;
    scored.push({ m, v, from, to });
  }
  scored.sort((x, y) => y.v - x.v);
  if (!deep || scored.length === 1) return scored[0].m.path;
  let best = scored[0], bestV = -Infinity;
  for (const s of scored.slice(0, k)) {
    const b = board.slice(); b[s.from] = 0; b[s.to] = slot;
    const c2 = cells.map((c) => (c === s.from ? s.to : c));
    let f = -Infinity;
    for (const m2 of allMoves(b, slot)) {
      const v2 = evaluate(c2, home, w, m2.path[0], m2.path[m2.path.length - 1], urgent);
      if (v2 > f) f = v2;
    }
    const v = (1 - gamma) * s.v + gamma * (f === -Infinity ? s.v : f);
    if (v > bestV) { bestV = v; best = s; }
  }
  return best.m.path;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const legal = view.legal;
  if (!Array.isArray(legal) || !legal.length) return null;
  const slot = view.players.indexOf(botId) + 1;
  const home = view.seats?.[botId];
  if (slot < 1 || !Number.isInteger(home)) return null;
  const done = Number(view.turns?.[botId]) || 0;
  const limit = Number(view.homeLimit) || 30;
  const turnsLeft = Math.max(0, limit - done);
  let path;
  const r = rng();
  if (difficulty === 'easy' && r < 0.3) path = legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  else if (difficulty === 'easy') path = choose(view.board, slot, home, { noise: 6, rng, deep: false, turnsLeft });
  else if (difficulty === 'medium') path = choose(view.board, slot, home, { noise: 1.2, rng, deep: false, turnsLeft });
  else path = choose(view.board, slot, home, { noise: 0.01, rng, deep: true, turnsLeft });
  if (!path) path = legal[0];
  const hops = path.length - 1;
  const thinkMs = Math.round(Math.min(2000, Math.max(450, 650 + rng() * 700 + hops * 120)));
  return { move: { type: 'move', path: path.slice() }, thinkMs };
}
