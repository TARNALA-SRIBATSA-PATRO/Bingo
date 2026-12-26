// Darts bot: a shot search over the same scatter model the engine uses.
// For every candidate aim point (each treble, double, both singles of every number, the bull and
// 25) it estimates where darts land with the bot's total spread (the room's hand scatter plus its
// own aim noise by difficulty) from a fixed set of Gaussian samples, then picks:
//   x01    the aim with the fewest expected darts left to finish, from a table E[remaining] that
//          is solved by dynamic programming over the same landing distributions (a bust costs the
//          rest of the visit and puts the score back to the visit start);
//   clock  the aim most likely to hit the number it needs next.
// Aim noise per difficulty is calibrated by tools/train-darts.mjs and stored in policy.json with
// the solved E tables for every hand option and level (so a move never has to solve one: < 100 ms).
// Uses only its own view; nothing is hidden in darts anyway.

import policy from './policy.json' with { type: 'json' };
import { segmentCentre, NUMBERS, HAND_SIGMA, R_BULL, R_OUTER_BULL, R_TREBLE_IN, R_TREBLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT, gauss } from './index.js';

const SAMPLES = 256;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fixed unit Gaussian offsets (common random numbers for every evaluation).
const UNIT = (() => {
  const r = mulberry32(2024);
  const out = [];
  for (let i = 0; i < SAMPLES; i++) out.push([gauss(r), gauss(r)]);
  return out;
})();

// Candidate aims: { x, y, num, ring }.
export const AIMS = (() => {
  const out = [{ ...segmentCentre(25, 'bull'), num: 25, ring: 'bull' }, { ...segmentCentre(25, 'outer'), num: 25, ring: 'outer' }];
  for (const n of NUMBERS) {
    for (const ring of ['treble', 'double', 'inner', 'outer-single']) {
      out.push({ ...segmentCentre(n, ring === 'outer-single' ? 'single' : ring), num: n, ring });
    }
    // a double aimed a little inside the wire, so a miss stays on the board
    const idx = NUMBERS.indexOf(n);
    const r = R_DOUBLE_IN + (R_DOUBLE_OUT - R_DOUBLE_IN) * 0.3;
    const a = (idx * 18 * Math.PI) / 180;
    out.push({ x: r * Math.sin(a), y: r * Math.cos(a), num: n, ring: 'double-in' });
  }
  return out;
})();

// segmentAt() packed into one integer ((score * 2 + double) * 26 + number) * 2 + bull, without
// allocating; checked against segmentAt in the tests.
const KEY_OF = (() => {
  const t = new Int32Array(20 * 4);
  for (let i = 0; i < 20; i++) {
    const n = NUMBERS[i];
    t[i * 4] = ((n * 2) * 26 + n) * 2;            // single
    t[i * 4 + 1] = ((n * 3 * 2) * 26 + n) * 2;    // treble
    t[i * 4 + 2] = ((n * 2 * 2 + 1) * 26 + n) * 2; // double
  }
  return t;
})();
export function outcomeKey(x, y) {
  const r2 = x * x + y * y;
  if (r2 < R_BULL * R_BULL) return ((50 * 2 + 1) * 26 + 25) * 2 + 1;
  if (r2 < R_OUTER_BULL * R_OUTER_BULL) return ((25 * 2) * 26 + 25) * 2 + 1;
  if (!(r2 < R_DOUBLE_OUT * R_DOUBLE_OUT)) return 0;
  let deg = Math.atan2(x, y) * 57.29577951308232;
  if (deg < 0) deg += 360;
  const i = Math.floor((deg + 9) / 18) % 20;
  if (r2 >= R_TREBLE_IN * R_TREBLE_IN && r2 < R_TREBLE_OUT * R_TREBLE_OUT) return KEY_OF[i * 4 + 1];
  if (r2 >= R_DOUBLE_IN * R_DOUBLE_IN) return KEY_OF[i * 4 + 2];
  return KEY_OF[i * 4];
}

// Landing distribution of every aim for a total sigma: per aim, [score, isDouble, num, prob][].
const distCache = new Map();
export function distributions(sigma) {
  const key = Math.round(sigma * 10);
  if (distCache.has(key)) return distCache.get(key);
  const out = AIMS.map((a) => {
    const m = new Map();
    for (const [ux, uy] of UNIT) {
      const k = outcomeKey(a.x + ux * sigma, a.y + uy * sigma);
      m.set(k, (m.get(k) || 0) + 1);
    }
    const list = [];
    for (const [k, c] of m) {
      const bull = k % 2, rest = (k - bull) / 2;
      const num = rest % 26, sd = (rest - num) / 26;
      const dbl = sd % 2;
      list.push({ score: (sd - dbl) / 2, dbl: dbl === 1, num, bull: bull === 1, p: c / SAMPLES });
    }
    return list;
  });
  distCache.set(key, out);
  return out;
}

// Expected darts to finish from each remaining score (ignoring the visit boundary), x01 double-out.
const tableCache = new Map();
export function finishTable(sigma) {
  const key = Math.round(sigma * 10);
  if (tableCache.has(key)) return tableCache.get(key);
  const D = distributions(sigma);
  const E = new Float64Array(502);
  E[0] = 0; E[1] = 1e6;
  for (let r = 2; r <= 501; r++) {
    let best = Infinity;
    for (const dist of D) {
      let stay = 0, acc = 1;
      for (const o of dist) {
        const left = r - o.score;
        if (left === 0 && o.dbl) continue; // finished: 0 more darts
        if (left < 2 || o.score === 0) { stay += o.p; continue; }
        acc += o.p * E[left];
      }
      if (stay >= 0.999) continue;
      const v = acc / (1 - stay);
      if (v < best) best = v;
    }
    E[r] = best;
  }
  tableCache.set(key, E);
  return E;
}

export const noiseOf = (difficulty) => {
  const n = policy.noise || {};
  return Number.isFinite(n[difficulty]) ? n[difficulty] : 10;
};

// Best aim for this view and total spread.
export function chooseAim(view, me, sigma, table = null) {
  const D = distributions(sigma);
  if (view.mode === 'clock') {
    const want = view.target[me];
    let best = 0, bestP = -1;
    AIMS.forEach((a, i) => {
      if (want === 21 ? a.num !== 25 : a.num !== want) return;
      let p = 0;
      for (const o of D[i]) if (want === 21 ? o.bull : o.num === want && !o.bull) p += o.p;
      if (p > bestP) { bestP = p; best = i; }
    });
    return AIMS[best];
  }
  const E = table || finishTable(sigma);
  const R = view.remaining[me];
  const V = view.visitStart ?? R;
  const d = view.dartsLeft || 1;
  let best = 0, bestC = Infinity;
  AIMS.forEach((a, i) => {
    let c = 0;
    for (const o of D[i]) {
      const left = R - o.score;
      if (left === 0 && o.dbl) continue;
      if (left < 2) c += o.p * (E[V] + (d - 1));
      else c += o.p * E[left];
    }
    if (c < bestC) { bestC = c; best = i; }
  });
  return AIMS[best];
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'aim' || view.turn !== botId) return null;
  const level = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
  const noise = noiseOf(level);
  const hand = view.sigma || HAND_SIGMA[view.hand] || HAND_SIGMA.normal;
  const handKey = HAND_SIGMA[view.hand] ? view.hand : 'normal';
  const table = policy.tables && policy.tables[`${handKey}:${level}`];
  const aim = chooseAim(view, botId, Math.sqrt(hand * hand + noise * noise), table || null);
  const lim = 224;
  const x = Math.max(-lim, Math.min(lim, aim.x + gauss(rng) * noise));
  const y = Math.max(-lim, Math.min(lim, aim.y + gauss(rng) * noise));
  const move = { type: 'throw', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  return { move, thinkMs: 650 + Math.floor(rng() * 650) };
}
