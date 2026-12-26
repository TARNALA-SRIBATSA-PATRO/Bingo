// Nonogram: paint the hidden pattern from the run lengths beside each row and above each column.
// Board: { cells: [0 blank, 1 filled, 2 crossed] }. Move: { type: 'paint', cells: [i...], v: 0|1|2 } -
// cells of one row or one column (a drag). Every puzzle can be solved line by line, so it has exactly
// one answer; solved means every row and column matches its clue (crosses are only the player's marks).
import { makeRace, inRange, hasKeys } from '../puzzlekit/race.js';
import { clueOf, solve, rowAt, colAt, lineCells } from './solver.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const cluesOf = (grid, n) => ({
  rows: Array.from({ length: n }, (_, r) => clueOf(rowAt(grid, n, r))),
  cols: Array.from({ length: n }, (_, c) => clueOf(colAt(grid, n, c))),
});

// Random picture, repaired until line logic solves it: each time logic gets stuck, one of the
// undecided cells is painted the other way.
export function generate(n, rng) {
  for (;;) {
    const grid = Array.from({ length: n * n }, () => (rng() < 0.58 ? 1 : 2));
    for (let tries = 0; tries < 60; tries += 1) {
      const { rows, cols } = cluesOf(grid, n);
      const got = solve(n, rows, cols);
      const open = [];
      got.forEach((v, i) => { if (!v) open.push(i); });
      const filled = grid.filter((v) => v === 1).length;
      if (!open.length) {
        if (filled > n * n * 0.3 && filled < n * n * 0.8) return { rows, cols, solution: grid.map((v) => (v === 1 ? 1 : 0)) };
        break;
      }
      const i = open[Math.floor(rng() * open.length)];
      grid[i] = grid[i] === 1 ? 2 : 1;
    }
  }
}

// Which rows then columns already match their clue.
export function linesDone(cells, n, puzzle) {
  const out = [];
  for (let r = 0; r < n; r += 1) out.push(same(clueOf(rowAt(cells, n, r)), puzzle.rows[r]));
  for (let c = 0; c < n; c += 1) out.push(same(clueOf(colAt(cells, n, c)), puzzle.cols[c]));
  return out;
}

// Auto cross (option, on by default as in most nonogram apps): after a fill, every row or column the
// fill touched that now matches its clue gets its remaining blank cells crossed. Only fills do this, so
// rubbing a cross out is never undone straight away.
export function autoCross(cells, n, puzzle, touched) {
  const out = cells.slice();
  const lines = new Set();
  for (const i of touched) { lines.add(Math.floor(i / n)); lines.add(n + (i % n)); }
  for (const l of lines) {
    const idx = lineCells(n, l);
    const clue = l < n ? puzzle.rows[l] : puzzle.cols[l - n];
    if (!same(clueOf(idx.map((i) => out[i])), clue)) continue;
    for (const i of idx) if (!out[i]) out[i] = 2;
  }
  return out;
}

export const spec = {
  id: 'nonogram',
  options: { size: { values: [5, 10, 15], default: 10 }, autocross: { values: ['on', 'off'], default: 'on' } },
  times: [3, 5, 10, 15],
  time: 10,
  deal(rng, opts) {
    const n = opts.size;
    const { rows, cols, solution } = generate(n, rng);
    return { puzzle: { n, rows, cols }, board: { cells: new Array(n * n).fill(0) }, secret: { solution } };
  },
  check(board, move, opts) {
    const n = opts.size;
    if (move.type !== 'paint' || !hasKeys(move, 'cells,type,v') || !inRange(move.v, 0, 2)) return 'bad-move';
    const list = move.cells;
    if (!Array.isArray(list) || !list.length || list.length > n || !list.every((i) => inRange(i, 0, n * n - 1))) return 'bad-cell';
    if (new Set(list).size !== list.length) return 'bad-cell';
    const oneRow = list.every((i) => Math.floor(i / n) === Math.floor(list[0] / n));
    if (!oneRow && !list.every((i) => i % n === list[0] % n)) return 'not-in-line';
    return list.some((i) => board.cells[i] !== move.v) ? null : 'no-change';
  },
  play(board, move, opts, puzzle) {
    const cells = board.cells.slice();
    for (const i of move.cells) cells[i] = move.v;
    if (move.v === 1 && opts.autocross !== 'off' && puzzle) return { cells: autoCross(cells, opts.size, puzzle, move.cells) };
    return { cells };
  },
  solved: (board, opts, puzzle) => linesDone(board.cells, opts.size, puzzle).every(Boolean),
  // Lines that match, leaving out the ones that match an untouched grid.
  progress(board, opts, puzzle) {
    const n = opts.size;
    const clues = [...puzzle.rows, ...puzzle.cols];
    const done = linesDone(board.cells, n, puzzle);
    const total = clues.filter((c) => c.length).length || 1;
    const got = done.filter((d, i) => d && clues[i].length).length;
    return done.every(Boolean) ? 100 : Math.min(99, Math.floor((100 * got) / total));
  },
  hint(board, opts, puzzle, secret) {
    const want = (i) => (secret.solution[i] ? 1 : 2);
    const wrong = board.cells.findIndex((v, i) => (v === 1 && !secret.solution[i]) || (v === 2 && secret.solution[i]));
    const i = wrong >= 0 ? wrong : secret.solution.findIndex((s, k) => s && board.cells[k] !== 1);
    return i < 0 ? null : { type: 'paint', cells: [i], v: want(i) };
  },
};

export default makeRace(spec);
