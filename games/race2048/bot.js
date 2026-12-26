// Number Merge Race bot: expectimax (depth 2 on hard) over a learned board heuristic.
//
// The heuristic is a weighted sum of five features (empty cells, monotonicity, smoothness, biggest
// tile in a corner, available merges). The weights live in policy.json and are tuned by
// tools/train-race2048.mjs with cross-entropy-method self-play. Difficulty changes search depth,
// the chance of a random (but legal) move, and how quickly the bot moves.
import { LINES, DIRS } from './index.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };

const LOG = new Uint8Array(4097);
for (let v = 2, e = 1; v <= 4096; v *= 2, e++) LOG[v] = e;
const CORNERS = [0, 3, 12, 15];
const LINE_IDX = [];
for (let k = 0; k < 4; k++) {
  LINE_IDX.push([k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 3]);
  LINE_IDX.push([k, k + 4, k + 8, k + 12]);
}

// Allocation-light slide for the search (no per-tile move list).
function slide(grid, dir) {
  const out = new Array(16).fill(0);
  const lines = LINES[dir];
  let score = 0;
  let moved = false;
  for (let k = 0; k < 4; k++) {
    const L = lines[k];
    let w = 0;
    let last = -1;
    for (let j = 0; j < 4; j++) {
      const v = grid[L[j]];
      if (!v) continue;
      if (last >= 0 && out[L[last]] === v) {
        out[L[last]] = v * 2;
        score += v * 2;
        last = -1;
        moved = true;
      } else {
        out[L[w]] = v;
        if (L[w] !== L[j]) moved = true;
        last = w;
        w++;
      }
    }
  }
  return { grid: out, score, moved };
}
export const DEFAULT_WEIGHTS = [2.7, 1.0, 0.1, 1.5, 0.5];

// Feature vector [empty, monotonicity (<= 0), smoothness (<= 0), corner, merges].
export function features(grid) {
  const e = new Array(16);
  let empty = 0;
  let maxE = 0;
  let maxAt = 0;
  for (let i = 0; i < 16; i++) {
    const v = grid[i];
    e[i] = v ? LOG[v] || Math.log2(v) : 0;
    if (!v) empty++;
    else if (e[i] > maxE) { maxE = e[i]; maxAt = i; }
  }
  let mono = 0;
  for (const L of LINE_IDX) {
    let inc = 0;
    let dec = 0;
    for (let j = 0; j < 3; j++) {
      const d = e[L[j + 1]] - e[L[j]];
      if (d > 0) inc += d; else dec -= d;
    }
    mono -= Math.min(inc, dec);
  }
  let smooth = 0;
  let merges = 0;
  for (let i = 0; i < 16; i++) {
    if (!grid[i]) continue;
    if ((i & 3) < 3 && grid[i + 1]) {
      smooth -= Math.abs(e[i] - e[i + 1]);
      if (grid[i] === grid[i + 1]) merges++;
    }
    if (i < 12 && grid[i + 4]) {
      smooth -= Math.abs(e[i] - e[i + 4]);
      if (grid[i] === grid[i + 4]) merges++;
    }
  }
  const corner = CORNERS.includes(maxAt) ? maxE : -maxE;
  return [empty, mono, smooth, corner, merges];
}

export function evalGrid(grid, w) {
  const f = features(grid);
  return f[0] * w[0] + f[1] * w[1] + f[2] * w[2] + f[3] * w[3] + f[4] * w[4];
}

// Value of a position where it is the bot's move, searching `depth` more moves ahead.
function best(grid, depth, w) {
  let top = -Infinity;
  let any = false;
  for (const dir of DIRS) {
    const r = slide(grid, dir);
    if (!r.moved) continue;
    any = true;
    const v = depth <= 1 ? evalGrid(r.grid, w) + r.score * 0.01 : chance(r.grid, depth - 1, w);
    if (v > top) top = v;
  }
  return any ? top : -1000;
}

function chance(grid, depth, w) {
  const empty = [];
  for (let i = 0; i < 16; i++) if (!grid[i]) empty.push(i);
  if (!empty.length) return best(grid, depth, w);
  // With many empty cells every spawn looks alike: sample a few to stay fast.
  const cells = empty.length > 6 ? [empty[0], empty[empty.length >> 1], empty[empty.length - 1]] : empty;
  let sum = 0;
  for (const c of cells) {
    grid[c] = 2;
    sum += 0.9 * best(grid, depth, w);
    grid[c] = 4;
    sum += 0.1 * best(grid, depth, w);
    grid[c] = 0;
  }
  return sum / cells.length;
}

// Best direction for a grid (null if none); `scores` optional output for tests.
export function chooseDir(grid, w = POLICY.w, depth = 2) {
  const g = grid.slice();
  let bestDir = null;
  let top = -Infinity;
  for (const dir of DIRS) {
    const r = slide(g, dir);
    if (!r.moved) continue;
    const v = depth <= 1 ? evalGrid(r.grid, w) + r.score * 0.01 : chance(r.grid, depth - 1, w);
    if (v > top) { top = v; bestDir = dir; }
  }
  return bestDir;
}

export const LEVELS = {
  easy: { depth: 1, noise: 0.3, thinkMs: [450, 600] },
  medium: { depth: 1, noise: 0.06, thinkMs: [280, 400] },
  hard: { depth: 2, noise: 0, thinkMs: [150, 250] },
};

export function botMove(view, botId, difficulty, rng) {
  const lv = LEVELS[difficulty] || LEVELS.medium;
  const b = view && view.boards && view.boards[botId];
  const rnd = typeof rng === 'function' ? rng : Math.random; // eslint-disable-line no-restricted-properties
  const thinkMs = Math.round(lv.thinkMs[0] + rnd() * (lv.thinkMs[1] - lv.thinkMs[0]));
  if (!b || !b.grid) return { move: { type: 'slide', dir: 'up' }, thinkMs };
  const legal = DIRS.filter((d) => slide(b.grid, d).moved);
  if (!legal.length) return { move: { type: 'slide', dir: 'up' }, thinkMs };
  let dir;
  if (legal.length > 1 && rnd() < lv.noise) dir = legal[Math.floor(rnd() * legal.length)];
  else dir = chooseDir(b.grid, POLICY.w, lv.depth) || legal[0];
  return { move: { type: 'slide', dir }, thinkMs };
}
