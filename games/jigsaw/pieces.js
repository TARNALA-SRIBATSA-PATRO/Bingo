// Jigsaw geometry: grid sizes, piece homes, tab shapes and snapping. Pure.
import { W, H } from '../scenes/scene.js';

export const GRIDS = { 12: [4, 3], 24: [6, 4], 48: [8, 6], 96: [12, 8] };

export function cellSize(cols, rows) {
  return { pw: W / cols, ph: H / rows };
}

export function homeOf(p, cols, rows) {
  const { pw, ph } = cellSize(cols, rows);
  return { x: (p % cols) * pw + pw / 2, y: Math.floor(p / cols) * ph + ph / 2 };
}

export function isEdge(p, cols, rows) {
  const c = p % cols;
  const r = Math.floor(p / cols);
  return c === 0 || r === 0 || c === cols - 1 || r === rows - 1;
}

// How close (in picture units) a dropped piece's centre must be to its home.
export function snapDistance(cols, rows) {
  const { pw, ph } = cellSize(cols, rows);
  return Math.max(34, Math.min(pw, ph) * 0.3);
}

export function snaps(p, x, y, cols, rows) {
  const h = homeOf(p, cols, rows);
  return Math.hypot(x - h.x, y - h.y) <= snapDistance(cols, rows);
}

function hash(a, b) {
  let t = (a ^ Math.imul(b + 1, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// The inner edge between two pieces: which way the knob points and a little irregularity.
function edgeShape(seed, key) {
  return {
    sign: hash(seed, key) < 0.5 ? 1 : -1,
    mid: 0.5 + (hash(seed, key + 5000) - 0.5) * 0.12,
    size: 0.9 + hash(seed, key + 9000) * 0.2,
  };
}

// Cubic segments [c1x, c1y, c2x, c2y, x, y] of one side from (ax, ay) to (bx, by); n is the outward
// normal of the canonical direction, depth the knob reference length.
function side(a, b, normal, depth, e) {
  if (!e) return [[...a, ...b, ...b]];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const k = depth * e.size * e.sign;
  const P = (t, o) => [a[0] + dx * t + normal[0] * o * k, a[1] + dy * t + normal[1] * o * k];
  const m = e.mid;
  const seg = (c1, c2, end) => [...c1, ...c2, ...end];
  return [
    seg(P(0.2, 0), P(m - 0.08, -0.04), P(m - 0.08, 0.05)),
    seg(P(m - 0.08, 0.1), P(m - 0.18, 0.22), P(m, 0.23)),
    seg(P(m + 0.18, 0.22), P(m + 0.08, 0.1), P(m + 0.08, 0.05)),
    seg(P(m + 0.08, -0.04), P(0.8, 0), P(1, 0)),
  ];
}

const reverse = (segs, start) => {
  const points = [start, ...segs.map((s) => [s[4], s[5]])];
  return segs.map((s, i) => [s[2], s[3], s[0], s[1], ...points[i]]).reverse();
};

// The outline of piece p in picture units relative to its own centre: { start, segments }.
export function outline(seed, p, cols, rows) {
  const { pw, ph } = cellSize(cols, rows);
  const c = p % cols;
  const r = Math.floor(p / cols);
  const depth = Math.min(pw, ph);
  const x0 = -pw / 2;
  const x1 = pw / 2;
  const y0 = -ph / 2;
  const y1 = ph / 2;
  const hKey = (row) => row * cols + c; // edge above row `row`
  const vKey = (col) => 100000 + r * (cols + 1) + col; // edge left of column `col`
  const top = side([x0, y0], [x1, y0], [0, 1], depth, r > 0 ? edgeShape(seed, hKey(r)) : null);
  const right = side([x1, y0], [x1, y1], [1, 0], depth, c < cols - 1 ? edgeShape(seed, vKey(c + 1)) : null);
  const bottom = side([x0, y1], [x1, y1], [0, 1], depth, r < rows - 1 ? edgeShape(seed, hKey(r + 1)) : null);
  const left = side([x0, y0], [x0, y1], [1, 0], depth, c > 0 ? edgeShape(seed, vKey(c)) : null);
  return { start: [x0, y0], segments: [...top, ...right, ...reverse(bottom, [x0, y1]), ...reverse(left, [x0, y0])] };
}

// Margin around a cell that a knob can reach, as a fraction of the shorter side.
export const KNOB = 0.28;

export function shuffled(seed, count) {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(hash(seed, 7000 + i) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export const startTurn = (seed, p) => Math.floor(hash(seed, 20000 + p) * 4);

// ---- groups (pieces joined off the board) ----
// Loose positions are each player's own business, so groups live on the client; these helpers are
// pure so the client and the tests share them. The server only sees a whole group being placed.

export function neighbours(p, cols, rows) {
  const c = p % cols;
  const r = Math.floor(p / cols);
  const out = [];
  if (c > 0) out.push(p - 1);
  if (c < cols - 1) out.push(p + 1);
  if (r > 0) out.push(p - cols);
  if (r < rows - 1) out.push(p + cols);
  return out;
}

// (x, y) turned t quarter turns clockwise on screen (y points down), like canvas rotate.
export function turnVec(x, y, t) {
  const k = ((t % 4) + 4) % 4;
  return k === 0 ? [x, y] : k === 1 ? [-y, x] : k === 2 ? [-x, -y] : [y, -x];
}

// Where b's centre sits relative to a's when both are joined and turned t.
export function offset(a, b, cols, rows, t = 0) {
  const ha = homeOf(a, cols, rows);
  const hb = homeOf(b, cols, rows);
  return turnVec(hb.x - ha.x, hb.y - ha.y, t);
}

export const joinDistance = (cols, rows) => snapDistance(cols, rows) * 0.8;

// True when the pieces form one connected patch of the grid.
export function connected(ps, cols, rows) {
  if (!ps.length) return false;
  const want = new Set(ps);
  const seen = new Set([ps[0]]);
  const todo = [ps[0]];
  while (todo.length) {
    for (const q of neighbours(todo.pop(), cols, rows)) if (want.has(q) && !seen.has(q)) { seen.add(q); todo.push(q); }
  }
  return seen.size === want.size;
}

// The pieces in p's group (group: piece -> group id; a piece without one is alone).
export function members(group, p) {
  const g = group[p];
  if (g === undefined) return [p];
  const out = Object.keys(group).map(Number).filter((m) => group[m] === g);
  return out.includes(p) ? out : [p, ...out];
}

const at = (v, x, y) => [x, y, ...v.slice(2)];

// After `moved` (one group) was let go: join every loose neighbour that sits in the right place
// within joinDistance and has the same turn. The moved group slides onto what it joins. Returns
// new { pos, group } (inputs untouched), the whole resulting group and the pieces it took in.
// pos: piece -> [x, y, ...extra]; turn: piece -> quarter turns (missing = 0).
export function glue({ pos, turn = {}, group = {} }, moved, cols, rows) {
  const p2 = { ...pos };
  const g2 = { ...group };
  const t = turn[moved[0]] ?? 0;
  const mine = new Set(moved);
  const joined = [];
  const tol = joinDistance(cols, rows);
  const step = () => {
    for (const p of mine) {
      for (const q of neighbours(p, cols, rows)) {
        if (mine.has(q) || !p2[q] || (turn[q] ?? 0) !== t) continue;
        const [ox, oy] = offset(p, q, cols, rows, t);
        const dx = p2[q][0] - (p2[p][0] + ox);
        const dy = p2[q][1] - (p2[p][1] + oy);
        if (Math.hypot(dx, dy) > tol) continue;
        for (const m of mine) p2[m] = at(p2[m], p2[m][0] + dx, p2[m][1] + dy);
        for (const m of members(g2, q)) if (p2[m] && !mine.has(m)) { mine.add(m); joined.push(m); }
        return true;
      }
    }
    return false;
  };
  while (step());
  const all = [...mine].sort((a, b) => a - b);
  if (all.length > 1) for (const m of all) g2[m] = all[0];
  else delete g2[all[0]];
  return { pos: p2, group: g2, members: all, joined };
}

// Turn a group a quarter turn clockwise about `pivot`. Returns new { pos, turn }.
export function turnGroup({ pos, turn = {} }, ps, pivot) {
  const p2 = { ...pos };
  const t2 = { ...turn };
  const [cx, cy] = pos[pivot];
  for (const m of ps) {
    const [dx, dy] = turnVec(pos[m][0] - cx, pos[m][1] - cy, 1);
    p2[m] = at(pos[m], cx + dx, cy + dy);
    t2[m] = ((turn[m] ?? 0) + 1) % 4;
  }
  return { pos: p2, turn: t2 };
}

// How far a group may shift by (dx, dy) and still keep every centre on the board.
export function keepOn(pos, ps, dx, dy, w, h) {
  const xs = ps.map((m) => pos[m][0]);
  const ys = ps.map((m) => pos[m][1]);
  const clamp = (d, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, d)));
  return [clamp(dx, -Math.min(...xs), w - Math.max(...xs)), clamp(dy, -Math.min(...ys), h - Math.max(...ys))];
}
