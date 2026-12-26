// Nonogram line logic. A line cell is 0 (unknown), 1 (filled) or 2 (empty).

export function clueOf(line) {
  const out = [];
  let run = 0;
  for (const v of line) {
    if (v === 1) run += 1;
    else if (run) { out.push(run); run = 0; }
  }
  if (run) out.push(run);
  return out;
}

// Everything that all placements of `clue` agree on, given what is already known. null if none fit.
export function solveLine(line, clue) {
  const n = line.length;
  const k = clue.length;
  const memo = new Int8Array((n + 2) * (k + 1)); // 0 unknown, 1 fits, 2 does not
  const fill = new Uint8Array(n);
  const empty = new Uint8Array(n);
  const rec = (i, j) => {
    if (i >= n) return j === k;
    const key = i * (k + 1) + j;
    if (memo[key]) return memo[key] === 1;
    let ok = false;
    if (line[i] !== 1 && rec(i + 1, j)) { ok = true; empty[i] = 1; }
    if (j < k) {
      const end = i + clue[j];
      let fits = end <= n;
      for (let x = i; fits && x < end; x += 1) if (line[x] === 2) fits = false;
      if (fits && end < n && line[end] === 1) fits = false;
      if (fits && rec(end + 1, j + 1)) {
        ok = true;
        for (let x = i; x < end; x += 1) fill[x] = 1;
        if (end < n) empty[end] = 1;
      }
    }
    memo[key] = ok ? 1 : 2;
    return ok;
  };
  if (!rec(0, 0)) return null;
  return line.map((v, i) => (fill[i] && empty[i] ? 0 : fill[i] ? 1 : 2));
}

export const rowAt = (grid, n, r) => grid.slice(r * n, r * n + n);
export const colAt = (grid, n, c) => Array.from({ length: n }, (_, r) => grid[r * n + c]);
export const lineCells = (n, l) => Array.from({ length: n }, (_, k) => (l < n ? l * n + k : k * n + (l - n)));

// Solves by line logic alone. Returns the grid (0 left where logic is stuck) or null if impossible.
export function solve(n, rows, cols) {
  const grid = new Array(n * n).fill(0);
  const clues = [...rows, ...cols];
  const queued = new Array(2 * n).fill(true);
  const queue = [...Array(2 * n).keys()];
  while (queue.length) {
    const l = queue.shift();
    queued[l] = false;
    const cells = lineCells(n, l);
    const next = solveLine(cells.map((i) => grid[i]), clues[l]);
    if (!next) return null;
    cells.forEach((i, k) => {
      if (grid[i] === next[k]) return;
      grid[i] = next[k];
      const other = l < n ? n + k : k;
      if (!queued[other]) { queued[other] = true; queue.push(other); }
    });
  }
  return grid;
}
