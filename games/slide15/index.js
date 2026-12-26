// Sliding Puzzle: slide the tiles into order, the gap ending bottom right.
// Board: { tiles: [v at each cell], 0 = gap }. Move: { type: 'slide', i } - a tile in the gap's row or
// column; it pushes the whole run toward the gap. Shuffles are checked to be solvable.
import { makeRace, inRange, hasKeys, shuffle } from '../puzzlekit/race.js';
import { nextTap } from './solve.js';

export const PICTURES = 3;

export function solvable(tiles, n) {
  const list = tiles.filter(Boolean);
  let inv = 0;
  for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) if (list[i] > list[j]) inv += 1;
  if (n % 2) return inv % 2 === 0;
  const fromBottom = n - Math.floor(tiles.indexOf(0) / n);
  return (inv + fromBottom) % 2 === 1;
}

const solvedTiles = (tiles) => tiles.every((v, i) => v === (i === tiles.length - 1 ? 0 : i + 1));
const home = (tiles) => tiles.reduce((k, v, i) => k + (v && v === i + 1 ? 1 : 0), 0);

export function generate(n, rng) {
  for (;;) {
    const tiles = shuffle([...Array(n * n).keys()], rng);
    if (!solvable(tiles, n)) {
      // Swapping two tiles flips the parity.
      const a = tiles.findIndex((v) => v);
      const b = tiles.findIndex((v, i) => v && i !== a);
      [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    }
    if (!solvedTiles(tiles) && home(tiles) <= n) return tiles;
  }
}

export const spec = {
  id: 'slide15',
  options: { size: { values: [3, 4, 5], default: 4 }, tiles: { values: ['numbers', 'picture'], default: 'numbers' } },
  times: [3, 5, 10, 15],
  time: 10,
  deal(rng, opts) {
    const tiles = generate(opts.size, rng);
    return { puzzle: { n: opts.size, picture: Math.floor(rng() * PICTURES) }, board: { tiles }, secret: null };
  },
  check(board, move, opts) {
    const n = opts.size;
    if (move.type !== 'slide' || !hasKeys(move, 'i,type') || !inRange(move.i, 0, n * n - 1)) return 'bad-move';
    const gap = board.tiles.indexOf(0);
    if (move.i === gap) return 'not-in-line';
    const sameRow = Math.floor(move.i / n) === Math.floor(gap / n);
    return sameRow || move.i % n === gap % n ? null : 'not-in-line';
  },
  play(board, move, opts) {
    const n = opts.size;
    const tiles = board.tiles.slice();
    let gap = tiles.indexOf(0);
    const step = Math.floor(move.i / n) === Math.floor(gap / n) ? Math.sign(move.i - gap) : Math.sign(move.i - gap) * n;
    while (gap !== move.i) {
      tiles[gap] = tiles[gap + step];
      gap += step;
      tiles[gap] = 0;
    }
    return { tiles };
  },
  solved: (board) => solvedTiles(board.tiles),
  progress(board) {
    if (solvedTiles(board.tiles)) return 100;
    return Math.min(99, Math.floor((100 * home(board.tiles)) / (board.tiles.length - 1)));
  },
  hint(board, opts) {
    const i = nextTap(board.tiles, opts.size);
    return i < 0 ? null : { type: 'slide', i };
  },
};

export default makeRace(spec);
