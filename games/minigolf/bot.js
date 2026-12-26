// Mini Golf bot. It sees the public view (nothing is hidden), tries many putts with the real
// physics and picks the one whose resting place leaves the fewest strokes expected to finish.
// "How many strokes from here" is a value table over the walking distance to the cup (a distance
// field around the walls), learned by self-play: tools/train-minigolf.mjs plays the holes with the
// current table, records how many strokes each spot really took, and refits (Monte Carlo value
// iteration). On a windmill hole the bot also picks when to putt, so the sails are clear.
// Easier levels try fewer putts and add aim and pace errors.

import { HOLES } from './course.js';
import { simulate, restOk, inside, segmentsOf, BALL_R, DECEL, VMAX } from './physics.js';
import { quant, MAX_STROKES } from './index.js';
import POLICY from './policy.json' with { type: 'json' };

export const LEVELS = {
  easy: { angles: 24, powers: 4, refine: false, noiseDeg: 4.5, noisePow: 0.16, timing: false },
  medium: { angles: 48, powers: 6, refine: true, noiseDeg: 1.6, noisePow: 0.06, timing: true },
  hard: { angles: 72, powers: 8, refine: true, noiseDeg: 0.25, noisePow: 0.015, timing: true },
};
export const TIME_BUDGET_MS = 45;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r01 = (rng) => clamp(Number(rng()) || 0, 0, 0.999999);

// ---- distance field: walking distance to the cup on a grid, around walls, posts and water ----
const GRID = 0.02;
const FIELDS = new Map();
function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (d === 0) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
export function fieldOf(idx) {
  if (FIELDS.has(idx)) return FIELDS.get(idx);
  const h = HOLES[idx];
  const nx = Math.ceil(1 / GRID) + 1, ny = Math.ceil(1.6 / GRID) + 1;
  const ok = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) ok[j * nx + i] = restOk(h, i * GRID, j * GRID) ? 1 : 0;
  const segs = segmentsOf(h);
  const dist = new Float64Array(nx * ny).fill(Infinity);
  const ci = Math.round(h.cup[0] / GRID), cj = Math.round(h.cup[1] / GRID);
  const start = cj * nx + ci;
  dist[start] = 0;
  // Dijkstra with a simple binary heap
  const heap = [[0, start]];
  const push = (e) => { heap.push(e); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) {
    const [d, k] = pop();
    if (d > dist[k]) continue;
    const i = k % nx, j = (k - i) / nx;
    for (const [di, dj, w] of steps) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const kk = b * nx + a;
      if (!ok[kk]) continue;
      const nd = d + w * GRID;
      if (nd >= dist[kk]) continue;
      let blocked = false;
      for (const s of segs) if (segCross(i * GRID, j * GRID, a * GRID, b * GRID, s[0], s[1], s[2], s[3])) { blocked = true; break; }
      if (blocked) continue;
      dist[kk] = nd;
      push([nd, kk]);
    }
  }
  const f = { nx, ny, dist, ok };
  FIELDS.set(idx, f);
  return f;
}
// Walking distance from (x, y) to the cup (nearest reachable grid point).
export function pathDist(idx, x, y) {
  const f = fieldOf(idx);
  const i0 = Math.round(x / GRID), j0 = Math.round(y / GRID);
  let best = Infinity;
  for (let r = 0; r <= 3 && best === Infinity; r++) {
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= f.nx || j >= f.ny) continue;
      const d = f.dist[j * f.nx + i] + Math.hypot(i * GRID - x, j * GRID - y);
      if (d < best) best = d;
    }
  }
  return best === Infinity ? 3 : best;
}

// Expected strokes to finish from a walking distance (the learned table, linear in between).
export function strokesFrom(d, table = POLICY.value) {
  if (!table || !table.length) return 1 + d * 2.2;
  const step = POLICY.bin || 0.1;
  const x = d / step;
  const i = Math.floor(x);
  if (i >= table.length - 1) return table[table.length - 1] + (x - table.length + 1) * 0.3;
  const t = x - i;
  return table[i] * (1 - t) + table[i + 1] * t;
}

// Value of where a putt ends (lower is better): strokes expected after this one.
function outcome(idx, r, table) {
  if (r.holed) return 0;
  if (r.water) return 1 + 9; // replaced by the caller (back to the start, plus a stroke)
  return strokesFrom(pathDist(idx, r.x, r.y), table);
}

// Pick a putt for the ball at (x, y). millAt(ms) gives the sail angle for a putt struck ms from now
// (null when the hole has no windmill). Returns { angle, power, delayMs, value }.
export function choosePutt(idx, x, y, strokes, difficulty = 'hard', rng = Math.random, millAt = null, table = null) {
  const lvl = LEVELS[difficulty] || LEVELS.medium;
  const h = HOLES[idx];
  const here = strokesFrom(pathDist(idx, x, y), table || undefined);
  const evalPutt = (a, p, mill) => {
    const r = simulate(h, x, y, a, p, mill);
    if (r.water) return 1 + here; // a wasted stroke and the same lie
    return outcome(idx, r, table || undefined);
  };
  const clock = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
  const t0 = clock();
  const millNow = millAt ? millAt(1500) : 0;
  // aim at the cup first, then all round
  const direct = (Math.atan2(h.cup[1] - y, h.cup[0] - x) * 180 / Math.PI + 360) % 360;
  const dist = Math.hypot(h.cup[0] - x, h.cup[1] - y);
  const pace = clamp(Math.sqrt(2 * DECEL * (dist + 0.08)) / VMAX, 0.05, 1);
  const cands = [];
  for (const m of [0.9, 1, 1.12, 1.3]) cands.push([direct, clamp(pace * m, 0.04, 1)]);
  for (let k = 0; k < lvl.angles; k++) {
    const a = (direct + k * 360 / lvl.angles) % 360;
    for (let p = 1; p <= lvl.powers; p++) cands.push([a, p / lvl.powers]);
  }
  let best = null;
  for (const [a, p] of cands) {
    if (best && clock() - t0 > TIME_BUDGET_MS * 0.6) break;
    const v = evalPutt(a, p, millNow);
    if (!best || v < best.v) best = { a, p, v };
  }
  if (lvl.refine && best) {
    const da = 360 / lvl.angles / 2, dp = 1 / lvl.powers / 2;
    for (const ka of [-1, -0.5, 0, 0.5, 1]) for (const kp of [-1, -0.5, 0, 0.5, 1]) {
      if (clock() - t0 > TIME_BUDGET_MS * 0.85) break;
      const a = (best.a + ka * da + 360) % 360, p = clamp(best.p + kp * dp, 0.03, 1);
      const v = evalPutt(a, p, millNow);
      if (v < best.v) best = { a, p, v };
    }
  }
  // When to putt: on a windmill hole, the delay whose sail position gives the best result.
  let delayMs = 900 + Math.round(r01(rng) * 1400);
  if (millAt && h.mill) {
    if (lvl.timing) {
      let bestD = { d: delayMs, v: Infinity };
      for (let d = 800; d <= 2600; d += 150) {
        if (clock() - t0 > TIME_BUDGET_MS) break;
        const v = evalPutt(best.a, best.p, millAt(d));
        if (v < bestD.v) bestD = { d, v };
      }
      delayMs = bestD.d;
    }
  }
  // Human error on easier levels.
  let a = best.a, p = best.p;
  if (lvl.noiseDeg > 0) {
    const g = () => (r01(rng) + r01(rng) + r01(rng) - 1.5) / 1.5;
    a = (a + g() * lvl.noiseDeg + 360) % 360;
    p = clamp(p * (1 + g() * lvl.noisePow), 0.03, 1);
  }
  const m = quant({ angle: a, power: p });
  return { angle: m.angle, power: Math.max(0.02, m.power), delayMs, value: best.v };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return { move: null, thinkMs: 800 };
  const b = view.balls[botId];
  const idx = view.hole;
  const h = HOLES[idx];
  const start = typeof Date !== 'undefined' ? Date.now() : 0;
  const millAt = h.mill && view.millPeriod
    ? (ms) => {
      const t = Math.max(0, Math.round(start + ms - (view.clock0 || 0)));
      return Math.round((((view.millBase || 0) + 360 * (t % view.millPeriod) / view.millPeriod) % 360) * 10) / 10;
    }
    : null;
  const pick = choosePutt(idx, b.x, b.y, b.strokes, difficulty, rng, millAt);
  return { move: { type: 'putt', angle: pick.angle, power: pick.power }, thinkMs: clamp(pick.delayMs, 400, 2500) };
}

export { MAX_STROKES, BALL_R, inside };
