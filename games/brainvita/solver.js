// Brainvita solver: a beam search for a line of jumps that leaves one marble. Positions that are
// mirror images of each other are kept once, a parity test rules out impossible finishes at once,
// and the position weights are learned by tools/train-brainvita.mjs.
import { isJump } from './shapes.js';

const cache = new Map();

// Static tables for a shape: hole distance from the middle, neighbours, Zobrist keys, parity colours.
function tables(shape) {
  let t = cache.get(shape.id);
  if (t) return t;
  const dist = shape.pos.map(([x, y]) => Math.hypot(x, y));
  const near = Array.from({ length: shape.n }, () => []);
  for (const { from, over } of shape.jumps) if (!near[from].includes(over)) near[from].push(over);
  for (const { over, to } of shape.jumps) if (!near[to].includes(over)) near[to].push(over);
  let s = 0x9e3779b9;
  const rand = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s | 0; };
  const za = Int32Array.from({ length: shape.n }, rand);
  const zb = Int32Array.from({ length: shape.n }, rand);
  // Colourings in thirds along a diagonal: every jump touches all three colours, so the parity of
  // (count0 + count1) and (count0 + count2) never changes.
  const colourings = [(r, c) => (r + c) % 3, (r, c) => (r - c + 30) % 3]
    .map((f) => shape.holes.map(([r, c]) => f(r, c)))
    .filter((col) => shape.jumps.every((j) => new Set([col[j.from], col[j.over], col[j.to]]).size === 3));
  const corner = Math.min(...near.map((x) => x.length));
  t = { dist, near, za, zb, colourings, corner };
  cache.set(shape.id, t);
  return t;
}

function parity(colourings, cells) {
  let out = '';
  for (const col of colourings) {
    const n = [0, 0, 0];
    for (let i = 0; i < col.length; i++) if (cells[i] === '1') n[col[i]]++;
    out += ((n[0] + n[1]) & 1) + '' + ((n[0] + n[2]) & 1);
  }
  return out;
}

// Holes where a single last marble is not ruled out by parity.
export function finishHoles(shape, cells) {
  const t = tables(shape);
  const want = parity(t.colourings, cells);
  const out = [];
  for (let h = 0; h < shape.n; h++) {
    const one = { length: shape.n, [h]: '1' };
    if (parity(t.colourings, one) === want) out.push(h);
  }
  return out;
}

// Next jump of a stored line when `cells` is the position that line reaches after `made` jumps.
export function lineMove(shape, line, startHole, cells, made) {
  if (!line || made < 0 || made >= line.length / 2) return null;
  const a = Array.from({ length: shape.n }, (_, i) => (i === startHole ? '0' : '1'));
  for (let k = 0; k < made; k++) {
    const j = shape.jumps[parseInt(line.substr(k * 2, 2), 36)];
    if (!j) return null;
    a[j.from] = '0'; a[j.over] = '0'; a[j.to] = '1';
  }
  if (a.join('') !== cells) return null;
  const next = shape.jumps[parseInt(line.substr(made * 2, 2), 36)];
  return next && isJump(cells, next) ? next : null;
}

export const encodeLine = (path) => path.map((i) => i.toString(36).padStart(2, '0')).join('');

// Position value for the beam search (higher is better). w: [compact, lonely, movable, moves, rim].
export const DEFAULT_EVAL = [1.0, 4.0, 1.0, 0.3, 2.0];

export function evalCells(shape, a, w) {
  const t = tables(shape);
  const { dist, near } = t;
  let compact = 0;
  let lonely = 0;
  let rim = 0;
  for (let h = 0; h < shape.n; h++) {
    if (!a[h]) continue;
    compact += dist[h] * dist[h];
    if (near[h].length <= t.corner) rim++;
    let company = false;
    for (const x of near[h]) if (a[x]) { company = true; break; }
    if (!company) lonely++;
  }
  let moves = 0;
  let movable = 0;
  let last = -1;
  for (const j of shape.jumps) {
    if (a[j.from] && a[j.over] && !a[j.to]) {
      moves++;
      if (j.from !== last) { movable++; last = j.from; }
    }
  }
  return -w[0] * compact - w[1] * lonely + w[2] * movable + w[3] * moves - w[4] * rim;
}

// Keep the `width` most promising positions at each depth. Every jump removes one marble, so all
// positions at a depth have the same count. Returns the same shape as solve().
export function beam(shape, cells, { target = null, width = 300, w = DEFAULT_EVAL, rng = null, jitter = 1 } = {}) {
  const t = tables(shape);
  const syms = shape.syms.filter((p) => target === null || p[target] === target);
  // Zobrist hash of each symmetric image, carried along and updated for the three holes a jump touches.
  const S = syms.length;
  const toggle = (h, i) => {
    for (let s = 0; s < S; s++) {
      const m = syms[s][i];
      h[2 * s] ^= t.za[m];
      h[2 * s + 1] ^= t.zb[m];
    }
  };
  const key = (h) => {
    let bx = h[0];
    let by = h[1];
    for (let s = 2; s < 2 * S; s += 2) {
      if (h[s] < bx || (h[s] === bx && h[s + 1] < by)) { bx = h[s]; by = h[s + 1]; }
    }
    return (bx >>> 0) * 2097152 + (by >>> 11);
  };
  const first = Uint8Array.from(cells, (c) => (c === '1' ? 1 : 0));
  const h0 = new Int32Array(2 * S);
  for (let i = 0; i < shape.n; i++) if (first[i]) toggle(h0, i);
  let layer = [{ a: first, h: h0, prev: null, move: -1 }];
  let count = layer[0].a.reduce((x, y) => x + y, 0);
  let nodes = 0;
  while (count > 1) {
    const seen = new Set();
    const next = [];
    for (const node of layer) {
      const a = node.a;
      for (let i = 0; i < shape.jumps.length; i++) {
        const j = shape.jumps[i];
        if (!(a[j.from] && a[j.over] && !a[j.to])) continue;
        const h = node.h.slice();
        toggle(h, j.from); toggle(h, j.over); toggle(h, j.to);
        const k = key(h);
        if (seen.has(k)) continue;
        seen.add(k);
        const b = a.slice();
        b[j.from] = 0; b[j.over] = 0; b[j.to] = 1;
        nodes++;
        // The last marble has no company and cannot move: judge it by the target only.
        const v = count === 2 ? (target === null || b[target] ? 1 : 0) : evalCells(shape, b, w) + (rng ? rng() * jitter : 0);
        next.push({ a: b, h, prev: node, move: i, v });
      }
    }
    if (!next.length) break;
    next.sort((p, q) => q.v - p.v);
    if (next.length > width) next.length = width;
    layer = next;
    count--;
  }
  const path = [];
  for (let node = layer[0]; node.prev; node = node.prev) path.push(node.move);
  path.reverse();
  return { path, left: count, solved: count === 1 && (target === null || layer[0].a[target] === 1), nodes };
}

// Best next jump from a position: narrow search first, wider only if that fails. `solved` says
// whether a line to one marble (in `target` when given and still possible) was found.
export function hint(shape, cells, { target = null, w = DEFAULT_EVAL, widths = [60, 500] } = {}) {
  const possible = finishHoles(shape, cells);
  const goal = target !== null && possible.includes(target) ? target : null;
  let best = null;
  for (const width of widths) {
    const r = beam(shape, cells, { target: goal, width, w });
    if (!best || r.left < best.left || (r.solved && !best.solved)) best = r;
    if (r.solved || !possible.length) break;
  }
  const jump = best.path.length ? shape.jumps[best.path[0]] : null;
  return { jump, left: best.left, solved: best.solved && (target === null || goal !== null) };
}
