// Placement scoring for the bot and the hint: a weighted look at the grid each placement leaves.
import { N, SHAPES, fits, drop, anyFit } from './pieces.js';

const BIG = [10, 7, 8]; // the awkward shapes to keep room for: 3x3 and the long bars

export function features(cells, lines) {
  let empty = 0;
  let holes = 0;
  let edges = 0;
  for (let r = 0; r < N; r += 1) {
    for (let c = 0; c < N; c += 1) {
      const full = !!cells[r * N + c];
      if (c < N - 1 && full !== !!cells[r * N + c + 1]) edges += 1;
      if (r < N - 1 && full !== !!cells[(r + 1) * N + c]) edges += 1;
      if (full) continue;
      empty += 1;
      const walls = (r === 0 || cells[(r - 1) * N + c] ? 1 : 0) + (r === N - 1 || cells[(r + 1) * N + c] ? 1 : 0)
        + (c === 0 || cells[r * N + c - 1] ? 1 : 0) + (c === N - 1 || cells[r * N + c + 1] ? 1 : 0);
      if (walls >= 3) holes += 1;
    }
  }
  const room = BIG.filter((s) => anyFit(cells, s)).length;
  return [lines, empty / 10, holes, edges / 10, room];
}

export function placements(board) {
  const out = [];
  board.tray.forEach((shape, slot) => {
    if (shape === null) return;
    for (let r = 0; r < N; r += 1) for (let c = 0; c < N; c += 1) if (fits(board.cells, shape, r, c)) out.push({ slot, shape, r, c });
  });
  return out;
}

export function scoreOf(board, p, w) {
  const { cells, rows, cols } = drop(board.cells, p.shape, p.r, p.c);
  const f = features(cells, rows.length + cols.length);
  // Big pieces first while there is room for them.
  return f.reduce((a, v, i) => a + v * w[i], 0) + SHAPES[p.shape].length * 0.2;
}

export function bestPlacement(board, w) {
  let best = null;
  let bs = -Infinity;
  for (const p of placements(board)) {
    const s = scoreOf(board, p, w);
    if (s > bs) { bs = s; best = p; }
  }
  return best ? { type: 'place', slot: best.slot, r: best.r, c: best.c } : null;
}
