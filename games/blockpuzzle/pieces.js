// The wooden block shapes and the grid maths. A shape is a list of [row, col] cells from its top left.
export const N = 10;

const S = (...rows) => rows.flatMap((row, r) => [...row].map((ch, c) => (ch === '#' ? [r, c] : null)).filter(Boolean));

export const SHAPES = [
  S('#'),
  S('##'), S('#', '#'),
  S('###'), S('#', '#', '#'),
  S('####'), S('#', '#', '#', '#'),
  S('#####'), S('#', '#', '#', '#', '#'),
  S('##', '##'),
  S('###', '###', '###'),
  S('##', '#.'), S('##', '.#'), S('#.', '##'), S('.#', '##'),
  S('#..', '#..', '###'), S('..#', '..#', '###'), S('###', '#..', '#..'), S('###', '..#', '..#'),
  S('###', '.#.'), S('.#.', '###'),
  S('##.', '.##'), S('.##', '##.'),
];
// How often each shape is offered (small pieces more often than the big ones).
export const WEIGHTS = [3, 4, 4, 4, 4, 3, 3, 2, 2, 4, 2, 3, 3, 3, 3, 2, 2, 2, 2, 3, 3, 2, 2];
export const COLOURS = 4; // shades of wood

export function fits(cells, shape, r, c) {
  return SHAPES[shape].every(([dr, dc]) => {
    const y = r + dr;
    const x = c + dc;
    return y >= 0 && y < N && x >= 0 && x < N && !cells[y * N + x];
  });
}

export function anyFit(cells, shape) {
  for (let r = 0; r < N; r += 1) for (let c = 0; c < N; c += 1) if (fits(cells, shape, r, c)) return true;
  return false;
}

export const stuck = (board) => !board.tray.some((s) => s !== null && anyFit(board.cells, s));

// Puts a shape down and clears full rows and columns.
export function drop(cells, shape, r, c, colour = 1) {
  const next = cells.slice();
  for (const [dr, dc] of SHAPES[shape]) next[(r + dr) * N + c + dc] = colour;
  const rows = [];
  const cols = [];
  for (let k = 0; k < N; k += 1) {
    let row = true;
    let col = true;
    for (let j = 0; j < N; j += 1) {
      if (!next[k * N + j]) row = false;
      if (!next[j * N + k]) col = false;
    }
    if (row) rows.push(k);
    if (col) cols.push(k);
  }
  for (const k of rows) for (let j = 0; j < N; j += 1) next[k * N + j] = 0;
  for (const k of cols) for (let j = 0; j < N; j += 1) next[j * N + k] = 0;
  return { cells: next, rows, cols };
}

// One point per block, 10 per line, more for several lines at once, and a growing bonus while every
// placement in a row clears something.
export function points(shape, lines, combo) {
  const base = SHAPES[shape].length;
  if (!lines) return base;
  return base + 10 * ((lines * (lines + 1)) / 2) + 5 * (combo - 1) * lines;
}
