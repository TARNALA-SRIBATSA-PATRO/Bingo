// Brainvita board geometry. A hole is an index into shape.holes ([row, col]). A jump is
// { from, over, to }: the marble in `from` leaps over `over` into the empty `to`, removing `over`.
// Cross, French and diamond boards jump along rows and columns; the triangle also along one diagonal
// (its three line directions).

function cross(r, c) { return (r >= 2 && r <= 4) || (c >= 2 && c <= 4); }

function cells(rows, cols, keep) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols(r); c++) if (keep(r, c)) out.push([r, c]);
  return out;
}

const ORTHO = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const TRI = [...ORTHO, [1, 1], [-1, -1]];

function build(id, holes, dirs, centre) {
  const at = new Map(holes.map(([r, c], i) => [`${r},${c}`, i]));
  const jumps = [];
  holes.forEach(([r, c], from) => {
    for (const [dr, dc] of dirs) {
      const over = at.get(`${r + dr},${c + dc}`);
      const to = at.get(`${r + 2 * dr},${c + 2 * dc}`);
      if (over !== undefined && to !== undefined) jumps.push({ from, over, to });
    }
  });
  // Drawing positions in units of one hole spacing, centred on the board.
  const raw = holes.map(([r, c]) => (id === 'triangle' ? [c - r / 2, r * 0.866] : [c, r]));
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = id === 'triangle'
    ? ys.reduce((a, b) => a + b, 0) / ys.length // circumscribed circle sits on the centroid
    : (Math.min(...ys) + Math.max(...ys)) / 2;
  const pos = raw.map(([x, y]) => [x - cx, y - cy]);
  return {
    id,
    holes,
    n: holes.length,
    jumps,
    centre: at.get(`${centre[0]},${centre[1]}`),
    pos,
    reach: Math.max(...pos.map(([x, y]) => Math.hypot(x, y))),
    syms: symmetries(id, holes, at),
  };
}

// Hole permutations that map the board onto itself.
function symmetries(id, holes, at) {
  let maps;
  if (id === 'triangle') {
    // Barycentric coordinates (a, b, c) with a + b + c = 4, permuted all six ways.
    maps = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map((p) => ([r, c]) => {
      const v = [4 - r, c, r - c];
      const w = p.map((k) => v[k]);
      return [4 - w[0], w[1]];
    });
  } else {
    const m = id === 'diamond' ? 4 : 3;
    maps = [];
    for (const swap of [false, true]) {
      for (const sr of [1, -1]) {
        for (const sc of [1, -1]) {
          maps.push(([r, c]) => {
            let y = (r - m) * sr;
            let x = (c - m) * sc;
            if (swap) [y, x] = [x, y];
            return [y + m, x + m];
          });
        }
      }
    }
  }
  return maps.map((f) => holes.map((h) => { const [r, c] = f(h); return at.get(`${r},${c}`); }));
}

const seven = () => 7;

export const SHAPES = {
  english: build('english', cells(7, seven, cross), ORTHO, [3, 3]),
  french: build('french', cells(7, seven, (r, c) => cross(r, c) || ((r === 1 || r === 5) && (c === 1 || c === 5))), ORTHO, [3, 3]),
  // Row 2, middle hole: the inner hole nearest the middle of the triangle.
  triangle: build('triangle', cells(5, (r) => r + 1, () => true), TRI, [2, 1]),
  diamond: build('diamond', cells(9, () => 9, (r, c) => Math.abs(r - 4) + Math.abs(c - 4) <= 4), ORTHO, [4, 4]),
};

export const BOARDS = Object.keys(SHAPES);

// Position is a string of '1' (marble) and '0' (empty), one per hole.
export const startCells = (shape, hole) => Array.from({ length: shape.n }, (_, i) => (i === hole ? '0' : '1')).join('');

export const isJump = (cells, j) => cells[j.from] === '1' && cells[j.over] === '1' && cells[j.to] === '0';

export const legalJumps = (shape, cells) => shape.jumps.filter((j) => isJump(cells, j));

export function applyJump(cells, j) {
  const a = cells.split('');
  a[j.from] = '0';
  a[j.over] = '0';
  a[j.to] = '1';
  return a.join('');
}

export const hasJump = (shape, cells) => shape.jumps.some((j) => isJump(cells, j));

export const countMarbles = (cells) => {
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] === '1') n++;
  return n;
};
