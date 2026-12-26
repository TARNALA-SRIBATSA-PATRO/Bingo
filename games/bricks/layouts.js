// Brick Breaker levels: original patterns (rangoli, kite, diya, toran, marigold garland, sweet box,
// monsoon, lotus) generated from (seed, level). A layout is a ROWS x COLS array: 0 empty,
// 1..3 hits needed, STEEL unbreakable. All patterns are mirrored left to right, and every breakable
// brick can be reached from below.
import { hash32, makeRng } from '../arcade/core.js';

export const COLS = 10;
export const ROWS = 12;
export const STEEL = 9;
export const PATTERNS = ['rangoli', 'kite', 'diya', 'toran', 'garland', 'sweets', 'monsoon', 'lotus'];
const abs = Math.abs;

// (r, c) with c in the left half; dx = distance from the middle line (0.5 .. 4.5). Returns a band
// number (>= 0) for a brick, -1 for empty.
const SHAPES = {
  rangoli: (r, dx) => { const d = Math.floor(dx + abs(r - 4.5)); return d <= 9 && d % 3 !== 2 ? d % 3 + (d > 5 ? 1 : 0) : -1; },
  kite: (r, dx) => {
    const d = dx / 4.6 + abs(r - 4) / 5;
    if (d <= 1) return d < 0.35 ? 2 : d < 0.7 ? 1 : 0;
    if (r >= 9 && dx < 1) return r % 2;                 // the tail
    return (r === 1 || r === 8) && dx > 4 ? 1 : -1;
  },
  diya: (r, dx) => {
    if (r <= 3) return dx < (r < 2 ? 1 : 2) ? 2 : -1;   // flame
    if (r >= 5 && r <= 9) return dx < 5.6 - (r - 4) * 0.8 ? (r === 5 ? 1 : 0) : -1; // bowl
    return r === 10 && dx < 3 ? 1 : -1;
  },
  toran: (r, dx) => {
    if (r < 2) return r;
    const hang = 2 + abs((Math.floor(dx) % 4) - 2) * 2;
    return r < 3 + hang ? (Math.floor(dx) % 2) + 2 : -1;
  },
  garland: (r, dx) => {
    const wave = [0, 1, 2, 1, 0][Math.floor(dx)];
    const k = r - wave;
    return k >= 0 && k < 9 && k % 3 !== 2 ? Math.floor(k / 3) : -1;
  },
  sweets: (r, dx) => (r < 10 && (Math.floor(r / 2) + Math.floor((dx + 0.5) / 2)) % 2 === 0 ? Math.floor(r / 2) % 3 : -1),
  monsoon: (r, dx) => { const k = (r + Math.floor(dx)) % 4; return r < 10 && k < 2 ? k + (r > 4 ? 1 : 0) : -1; },
  lotus: (r, dx) => {
    const petal = (cx, cy, rx, ry) => (dx - cx) * (dx - cx) / (rx * rx) + (r - cy) * (r - cy) / (ry * ry) <= 1;
    if (petal(0.5, 4, 1.4, 4.4)) return 2;
    if (petal(3, 5.5, 1.3, 3.4)) return 1;
    if (petal(4.3, 8, 1, 2.2) || (r === 9 && dx < 4)) return 0;
    return -1;
  },
};

export const patternFor = (seed, level) => PATTERNS[(hash32(seed, 0x1a7) + (level - 1) * 3) % PATTERNS.length];

function reachable(g) {
  const seen = new Uint8Array(ROWS * COLS);
  const stack = [];
  for (let c = 0; c < COLS; c++) {
    const i = (ROWS - 1) * COLS + c;
    if (g[i] !== STEEL) { seen[i] = 1; stack.push(i); }
  }
  // The row below the grid and the sides of the bottom row are open air.
  while (stack.length) {
    const i = stack.pop();
    const r = Math.floor(i / COLS); const c = i % COLS;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const y = r + dr; const x = c + dc;
      if (y < 0 || y >= ROWS || x < 0 || x >= COLS) continue;
      const j = y * COLS + x;
      if (seen[j] || g[j] === STEEL) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  return g.every((v, i) => v === 0 || v === STEEL || seen[i] === 1);
}

export function makeLayout(seed, level) {
  const next = makeRng(hash32(seed ^ 0xb41c, level));
  const shape = SHAPES[patternFor(seed, level)];
  const g = new Array(ROWS * COLS).fill(0);
  // Which colour bands are tough grows with the level.
  const tough = Math.min(0.75, 0.12 + 0.13 * (level - 1));
  const very = level < 3 ? 0 : Math.min(0.5, 0.1 * (level - 2));
  const bandHp = [0, 1, 2, 3, 4].map(() => { const x = next(); return x < very ? 3 : x < tough ? 2 : 1; });
  if (level === 1) bandHp.fill(1, 0, 2);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS / 2; c++) {
      const band = shape(r, COLS / 2 - c - 0.5);
      if (band < 0) continue;
      g[r * COLS + c] = bandHp[band % 5];
      g[r * COLS + COLS - 1 - c] = bandHp[band % 5];
    }
  }
  // A few unbreakable bricks from level 2, in mirrored pairs.
  const pairs = level < 2 ? 0 : Math.min(4, 1 + Math.floor((level - 2) / 2));
  const plain = g.slice();
  for (let k = 0, tries = 0; k < pairs && tries < 40; tries++) {
    const r = 3 + Math.floor(next() * (ROWS - 4));
    const c = Math.floor(next() * (COLS / 2));
    if (!g[r * COLS + c] || g[r * COLS + c] === STEEL) continue;
    g[r * COLS + c] = STEEL;
    g[r * COLS + COLS - 1 - c] = STEEL;
    k++;
  }
  return reachable(g) ? g : plain;
}

export const breakable = (g) => g.reduce((n, v) => n + (v > 0 && v !== STEEL ? 1 : 0), 0);
