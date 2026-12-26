// Block Puzzle: put the three offered wooden pieces anywhere on a 10x10 tray; full rows and columns
// clear. The next three come when all are placed. The game ends for you when nothing fits.
// Board: { cells: [0 or wood shade], tray: [shape|null x3], deal, score, combo, lines }.
// Move: { type: 'place', slot, r, c } (r, c of the piece's top left corner). Everyone in a race gets the
// same sequence of pieces; pieces still to come never reach a view.
import { makeRace, inRange, hasKeys, seededRng } from '../puzzlekit/race.js';
import { N, SHAPES, WEIGHTS, fits, drop, points, stuck } from './pieces.js';
import { bestPlacement } from './think.js';
import POLICY from './policy.json' with { type: 'json' };

const TOTAL = WEIGHTS.reduce((a, b) => a + b, 0);

export function trayAt(seed, deal) {
  const rng = seededRng((seed ^ Math.imul(deal + 1, 0x9e3779b1)) >>> 0);
  return [0, 1, 2].map(() => {
    let x = rng() * TOTAL;
    let s = 0;
    while (x >= WEIGHTS[s]) { x -= WEIGHTS[s]; s += 1; }
    return s;
  });
}

export const spec = {
  id: 'blockpuzzle',
  scoring: true,
  options: {},
  times: [2, 3, 5],
  time: 3,
  deal(rng) {
    const seed = Math.floor(rng() * 4294967296) >>> 0;
    return { puzzle: { n: N }, board: { cells: new Array(N * N).fill(0), tray: trayAt(seed, 0), deal: 0, score: 0, combo: 0, lines: 0 }, secret: { seed } };
  },
  check(board, move) {
    if (move.type !== 'place' || !hasKeys(move, 'c,r,slot,type')) return 'bad-move';
    if (!inRange(move.slot, 0, 2) || board.tray[move.slot] === null) return 'no-piece';
    if (!inRange(move.r, 0, N - 1) || !inRange(move.c, 0, N - 1) || !fits(board.cells, board.tray[move.slot], move.r, move.c)) return 'no-room';
    return null;
  },
  play(board, move, opts, puzzle, secret) {
    const shape = board.tray[move.slot];
    const { cells, rows, cols } = drop(board.cells, shape, move.r, move.c, 1 + (shape % 4));
    const lines = rows.length + cols.length;
    const combo = lines ? board.combo + 1 : 0;
    let tray = board.tray.slice();
    let { deal } = board;
    tray[move.slot] = null;
    if (tray.every((s) => s === null)) { deal += 1; tray = trayAt(secret.seed, deal); }
    return { cells, tray, deal, score: board.score + points(shape, lines, combo), combo, lines: board.lines + lines };
  },
  solved: () => false,
  stuck,
  progress: (board) => board.score,
  hint: (board) => bestPlacement(board, POLICY.weights),
};

export default makeRace(spec);
export { SHAPES };
