// Sudoku engine shared by the rules (puzzle generation) and the bot (human-style solving).
// Pure and dependency-free. Grids are flat arrays of n*n ints, 0 = empty. Candidate sets are
// bitmasks (bit d-1 set = digit d possible).
//
// Sizes: 'classic' is 9x9 with 3x3 boxes, 'mini' is 6x6 with boxes 2 rows tall and 3 columns wide.

export const SIZES = {
  classic: { n: 9, bh: 3, bw: 3 },
  mini: { n: 6, bh: 2, bw: 3 },
};

const POP = new Uint8Array(512);
for (let i = 1; i < 512; i += 1) POP[i] = POP[i >> 1] + (i & 1);
export const popcount = (m) => POP[m];

const GEO = {};
export function geometry(size) {
  const key = SIZES[size] ? size : 'classic';
  if (GEO[key]) return GEO[key];
  const { n, bh, bw } = SIZES[key];
  const cells = n * n;
  const rowOf = new Uint8Array(cells);
  const colOf = new Uint8Array(cells);
  const boxOf = new Uint8Array(cells);
  for (let i = 0; i < cells; i += 1) {
    rowOf[i] = Math.floor(i / n);
    colOf[i] = i % n;
    boxOf[i] = Math.floor(rowOf[i] / bh) * (n / bw) + Math.floor(colOf[i] / bw);
  }
  const units = [];
  for (let r = 0; r < n; r += 1) units.push(Array.from({ length: n }, (_, c) => r * n + c));
  for (let c = 0; c < n; c += 1) units.push(Array.from({ length: n }, (_, r) => r * n + c));
  for (let b = 0; b < n; b += 1) units.push([...Array(cells).keys()].filter((i) => boxOf[i] === b));
  const unitsOf = Array.from({ length: cells }, (_, i) => [rowOf[i], n + colOf[i], 2 * n + boxOf[i]]);
  const peers = Array.from({ length: cells }, (_, i) => {
    const set = new Set();
    for (const u of unitsOf[i]) for (const j of units[u]) if (j !== i) set.add(j);
    return [...set];
  });
  GEO[key] = { size: key, n, bh, bw, cells, full: (1 << n) - 1, rowOf, colOf, boxOf, units, unitsOf, peers };
  return GEO[key];
}

// --- backtracking (bitmask, fewest-candidates-first) ----------------------------------------

// Counts solutions up to `limit`. If `rng` is given, digits are tried in random order. If `out` is
// given, the first solution found is written into it. `grid` is not modified.
export function search(g, grid, { limit = 2, rng = null, out = null } = {}) {
  const { n, cells, full, rowOf, colOf, boxOf } = g;
  const a = grid.slice();
  const rows = new Int32Array(n);
  const cols = new Int32Array(n);
  const boxes = new Int32Array(n);
  for (let i = 0; i < cells; i += 1) {
    const d = a[i];
    if (d) {
      const bit = 1 << (d - 1);
      if ((rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]]) & bit) return 0;
      rows[rowOf[i]] |= bit; cols[colOf[i]] |= bit; boxes[boxOf[i]] |= bit;
    }
  }
  let count = 0;
  let nodes = 0;
  const rec = () => {
    if (count >= limit) return;
    nodes += 1;
    if (nodes > 200000) { count = limit; return; } // pathological guard: treat as "not unique"
    let best = -1;
    let bestMask = 0;
    let bestN = 99;
    for (let i = 0; i < cells; i += 1) {
      if (a[i]) continue;
      const m = full & ~(rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]]);
      const p = POP[m];
      if (p < bestN) { bestN = p; best = i; bestMask = m; if (p <= 1) break; }
    }
    if (best < 0) {
      count += 1;
      if (out && count === 1) for (let i = 0; i < cells; i += 1) out[i] = a[i];
      return;
    }
    if (bestN === 0) return;
    const digits = [];
    for (let d = 1; d <= n; d += 1) if (bestMask & (1 << (d - 1))) digits.push(d);
    if (rng) for (let i = digits.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [digits[i], digits[j]] = [digits[j], digits[i]]; }
    const r = rowOf[best], c = colOf[best], b = boxOf[best];
    for (const d of digits) {
      const bit = 1 << (d - 1);
      a[best] = d; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      rec();
      a[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
      if (count >= limit) return;
    }
  };
  rec();
  return count;
}

// --- human-style logic ----------------------------------------------------------------------
// Technique ranks. 'guess' is not a logical technique: it marks a step that needed search.
export const TECH = { naked: 1, hidden: 2, pair: 3, pointing: 4, guess: 5 };
export const TECH_NAMES = ['', 'naked', 'hidden', 'pair', 'pointing', 'guess'];

export function candidatesOf(g, grid) {
  const { n, cells, full, peers } = g;
  const cand = new Int32Array(cells);
  for (let i = 0; i < cells; i += 1) {
    if (grid[i]) continue;
    let m = full;
    for (const j of peers[i]) if (grid[j]) m &= ~(1 << (grid[j] - 1));
    cand[i] = m;
  }
  return cand;
}

function firstBit(m) { return 31 - Math.clz32(m & -m) + 1; } // digit for a single-bit mask

function eliminate(cand, idx, mask) {
  if (cand[idx] & mask) { cand[idx] &= ~mask; return true; }
  return false;
}

function nakedPairs(g, cand, grid) {
  let changed = false;
  for (const unit of g.units) {
    for (let x = 0; x < unit.length; x += 1) {
      const a = unit[x];
      if (grid[a] || POP[cand[a]] !== 2) continue;
      for (let y = x + 1; y < unit.length; y += 1) {
        const b = unit[y];
        if (grid[b] || cand[b] !== cand[a]) continue;
        for (const k of unit) if (k !== a && k !== b && !grid[k] && eliminate(cand, k, cand[a])) changed = true;
      }
    }
  }
  return changed;
}

function pointing(g, cand, grid) {
  const { n, units, rowOf, colOf, boxOf } = g;
  let changed = false;
  for (let d = 0; d < n; d += 1) {
    const bit = 1 << d;
    for (let b = 0; b < n; b += 1) { // box -> row/col
      const cells = units[2 * n + b].filter((i) => !grid[i] && (cand[i] & bit));
      if (cells.length < 2) continue;
      if (cells.every((i) => rowOf[i] === rowOf[cells[0]])) {
        for (const k of units[rowOf[cells[0]]]) if (boxOf[k] !== b && !grid[k] && eliminate(cand, k, bit)) changed = true;
      }
      if (cells.every((i) => colOf[i] === colOf[cells[0]])) {
        for (const k of units[n + colOf[cells[0]]]) if (boxOf[k] !== b && !grid[k] && eliminate(cand, k, bit)) changed = true;
      }
    }
    for (let u = 0; u < 2 * n; u += 1) { // row/col -> box (claiming)
      const cells = units[u].filter((i) => !grid[i] && (cand[i] & bit));
      if (cells.length < 2) continue;
      if (cells.every((i) => boxOf[i] === boxOf[cells[0]])) {
        for (const k of units[2 * n + boxOf[cells[0]]]) if (!units[u].includes(k) && !grid[k] && eliminate(cand, k, bit)) changed = true;
      }
    }
  }
  return changed;
}

// Finds one placement logically, using techniques up to `maxTech`. `cand` is updated in place with
// any eliminations made. Returns { idx, d, tech } (tech = hardest technique used since the last
// placement) or null when stuck or the position is contradictory.
export function deduce(g, cand, grid, maxTech = TECH.pointing) {
  const { n, cells, units } = g;
  let used = TECH.naked;
  for (let guard = 0; guard < 200; guard += 1) {
    for (let i = 0; i < cells; i += 1) {
      if (grid[i]) continue;
      if (cand[i] === 0) return null;
      if (POP[cand[i]] === 1) return { idx: i, d: firstBit(cand[i]), tech: used };
    }
    for (const unit of units) {
      for (let d = 0; d < n; d += 1) {
        const bit = 1 << d;
        let only = -1;
        let cnt = 0;
        let placed = false;
        for (const i of unit) {
          if (grid[i] === d + 1) { placed = true; break; }
          if (!grid[i] && (cand[i] & bit)) { cnt += 1; only = i; if (cnt > 1) break; }
        }
        if (!placed && cnt === 1) return { idx: only, d: d + 1, tech: Math.max(used, TECH.hidden) };
      }
    }
    if (maxTech >= TECH.pair && nakedPairs(g, cand, grid)) { used = Math.max(used, TECH.pair); continue; }
    if (maxTech >= TECH.pointing && pointing(g, cand, grid)) { used = Math.max(used, TECH.pointing); continue; }
    return null;
  }
  return null;
}

// Solves completely with logic up to maxTech? (used by the generator to grade a puzzle)
export function logicSolves(g, puzzle, maxTech) {
  const grid = puzzle.slice();
  const cand = candidatesOf(g, grid);
  let left = 0;
  for (let i = 0; i < g.cells; i += 1) if (!grid[i]) left += 1;
  while (left > 0) {
    const s = deduce(g, cand, grid, maxTech);
    if (!s) return false;
    grid[s.idx] = s.d;
    cand[s.idx] = 0;
    for (const j of g.peers[s.idx]) cand[j] &= ~(1 << (s.d - 1));
    left -= 1;
  }
  return true;
}

// One human-style step from a bare grid: a placement and the hardest technique it needed, or a
// search-based 'guess' step when logic is stuck. null if the grid has no solution.
export function nextStep(g, grid) {
  const cand = candidatesOf(g, grid);
  const s = deduce(g, cand, grid, TECH.pointing);
  if (s) return s;
  const sol = new Array(g.cells).fill(0);
  if (!search(g, grid, { limit: 1, out: sol })) return null;
  let best = -1;
  let bp = 99;
  for (let i = 0; i < g.cells; i += 1) if (!grid[i] && POP[cand[i]] < bp) { bp = POP[cand[i]]; best = i; }
  if (best < 0) return null;
  return { idx: best, d: sol[best], tech: TECH.guess };
}

// --- generation -----------------------------------------------------------------------------
const shuffle = (arr, rng) => {
  for (let i = arr.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
};

// Givens aimed for per size and difficulty; removal also stops when no more cells can go.
export const TARGET_GIVENS = {
  classic: { easy: 40, medium: 32, hard: 25 },
  mini: { easy: 21, medium: 17, hard: 13 },
};
// Hardest technique a puzzle may need: easy = singles only, medium = pairs and pointing, hard = anything.
const MAX_TECH = { easy: TECH.hidden, medium: TECH.pointing, hard: TECH.guess };

// Returns { givens, solution } with a unique solution.
export function generate(size, difficulty, rng) {
  const g = geometry(size);
  const level = MAX_TECH[difficulty] ? difficulty : 'medium';
  const solution = new Array(g.cells).fill(0);
  search(g, solution.slice(), { limit: 1, rng, out: solution });
  // search wrote into `solution` only if it started empty: it did (all zeros).
  const puzzle = solution.slice();
  const target = (TARGET_GIVENS[g.size] || TARGET_GIVENS.classic)[level];
  const order = shuffle([...Array(g.cells).keys()], rng);
  let givens = g.cells;
  for (const i of order) {
    if (givens <= target) break;
    const d = puzzle[i];
    puzzle[i] = 0;
    const ok = search(g, puzzle, { limit: 2 }) === 1 && (level === 'hard' || logicSolves(g, puzzle, MAX_TECH[level]));
    if (ok) givens -= 1; else puzzle[i] = d;
  }
  return { givens: puzzle, solution };
}
