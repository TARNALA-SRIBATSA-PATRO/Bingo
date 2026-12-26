// Unique-solution Kakuro generator. n x n counts the clue row and column (row 0 and column 0 are
// always black). A layout is made, filled with digits, and then nudged where two answers exist.
import { runsOf, reduce, openCount } from './solver.js';
import { shuffle } from '../puzzlekit/race.js';

export const SIZES = { easy: 5, medium: 6, hard: 8 };

function connected(n, open) {
  const first = open.indexOf(true);
  if (first < 0) return false;
  const seen = new Set([first]);
  const stack = [first];
  while (stack.length) {
    const i = stack.pop();
    for (const j of [i - n, i + n, i - 1, i + 1]) {
      if (j >= 0 && j < n * n && open[j] && !seen.has(j) && (Math.abs(i - j) === n || Math.floor(i / n) === Math.floor(j / n))) {
        seen.add(j);
        stack.push(j);
      }
    }
  }
  return seen.size === open.filter(Boolean).length;
}

// Every white cell sits in an across run and a down run of at least two.
const runsOk = (n, open) => runsOf(n, open).every((r) => r.cells.length >= 2);

function layout(n, rng) {
  for (;;) {
    const open = Array.from({ length: n * n }, (_, i) => i >= n && i % n > 0);
    const inner = (n - 1) * (n - 1);
    let blocks = Math.round(inner * (n <= 5 ? 0.12 : n <= 6 ? 0.2 : 0.28));
    for (const i of shuffle([...Array(n * n).keys()].filter((i) => open[i]), rng)) {
      if (blocks <= 0) break;
      open[i] = false;
      if (runsOk(n, open) && connected(n, open)) blocks -= 1; else open[i] = true;
    }
    const runs = runsOf(n, open);
    if (runs.every((r) => r.cells.length >= 2 && r.cells.length <= 7) && connected(n, open)) return { open, runs };
  }
}

const single = (m) => !(m & (m - 1));

// Digits with no repeat in any run.
function fill(n, open, runs, rng) {
  const used = runs.map(() => 0);
  const runsAt = Array.from({ length: n * n }, () => []);
  runs.forEach((run, r) => run.cells.forEach((i) => runsAt[i].push(r)));
  const cells = [...Array(n * n).keys()].filter((i) => open[i]);
  const grid = new Array(n * n).fill(0);
  let nodes = 0;
  const rec = (k) => {
    if (k === cells.length) return true;
    if (++nodes > 4000) return false;
    const i = cells[k];
    const order = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    for (const d of order) {
      const bit = 1 << d;
      if (runsAt[i].some((r) => used[r] & bit)) continue;
      for (const r of runsAt[i]) used[r] |= bit;
      grid[i] = d;
      if (rec(k + 1)) return true;
      for (const r of runsAt[i]) used[r] &= ~bit;
      grid[i] = 0;
    }
    return false;
  };
  return rec(0) ? grid : null;
}

// Digits are nudged until logic alone settles every cell, which also proves there is one answer.
export function generate(level, rng) {
  const n = SIZES[level] || SIZES.medium;
  for (;;) {
    const { open, runs } = layout(n, rng);
    const grid = fill(n, open, runs, rng);
    if (!grid) continue;
    const runsAt = Array.from({ length: n * n }, () => []);
    runs.forEach((run, r) => run.cells.forEach((i) => runsAt[i].push(r)));
    const whites = [...Array(n * n).keys()].filter((i) => open[i]);
    const resum = () => { for (const run of runs) run.sum = run.cells.reduce((a, i) => a + grid[i], 0); };
    resum();
    let cand = reduce(n, runs, runsAt);
    let score = openCount(cand);
    for (let tries = 0; score && tries < 700; tries += 1) {
      const loose = whites.filter((i) => !single(cand[i]));
      const before = grid.slice();
      const changes = rng() < 0.3 ? 2 : 1;
      for (let k = 0; k < changes; k += 1) {
        const pool = k ? whites : loose;
        const i = pool[Math.floor(rng() * pool.length)];
        const used = new Set();
        for (const r of runsAt[i]) for (const j of runs[r].cells) used.add(grid[j]);
        const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d));
        if (free.length) grid[i] = free[Math.floor(rng() * free.length)];
      }
      resum();
      const next = reduce(n, runs, runsAt);
      const got = openCount(next);
      if (got <= score) { score = got; cand = next; } else { grid.splice(0, grid.length, ...before); resum(); }
    }
    if (!score) {
      return { n, open: open.map((v) => (v ? 1 : 0)), runs: runs.map((r) => ({ across: r.across, cells: r.cells, sum: r.sum })), solution: grid };
    }
  }
}
