// Kakuro: fill the white cells with 1-9 so every run adds up to its clue with no digit twice.
// Board: { cells: [digit or 0] }. Move: { type: 'set', i, d } (d 0 rubs out). Pencil notes stay on the
// player's own screen. Every puzzle has exactly one answer.
import { makeRace, inRange, hasKeys } from '../puzzlekit/race.js';
import { generate } from './generate.js';

export function runState(cells, run) {
  let sum = 0;
  let seen = 0;
  let repeat = false;
  let blank = false;
  for (const i of run.cells) {
    const d = cells[i];
    if (!d) { blank = true; continue; }
    if (seen & (1 << d)) repeat = true;
    seen |= 1 << d;
    sum += d;
  }
  if (repeat || sum > run.sum || (!blank && sum !== run.sum)) return 'wrong';
  return blank ? 'open' : 'done';
}

export const spec = {
  id: 'kakuro',
  options: { difficulty: { values: ['easy', 'medium', 'hard'], default: 'easy' } },
  times: [5, 10, 15],
  time: 10,
  deal(rng, opts) {
    const { n, open, runs, solution } = generate(opts.difficulty, rng);
    return { puzzle: { n, open, runs }, board: { cells: new Array(n * n).fill(0) }, secret: { solution } };
  },
  check(board, move, opts, puzzle) {
    if (move.type !== 'set' || !hasKeys(move, 'd,i,type')) return 'bad-move';
    if (!inRange(move.i, 0, puzzle.open.length - 1) || !puzzle.open[move.i]) return 'bad-cell';
    if (!inRange(move.d, 0, 9)) return 'bad-digit';
    return board.cells[move.i] === move.d ? 'no-change' : null;
  },
  play(board, move) {
    const cells = board.cells.slice();
    cells[move.i] = move.d;
    return { cells };
  },
  solved: (board, opts, puzzle) => puzzle.runs.every((run) => runState(board.cells, run) === 'done'),
  progress(board, opts, puzzle) {
    const done = puzzle.runs.filter((run) => runState(board.cells, run) === 'done').length;
    return done === puzzle.runs.length ? 100 : Math.min(99, Math.floor((100 * done) / puzzle.runs.length));
  },
  hint(board, opts, puzzle, secret) {
    const wrong = board.cells.findIndex((d, i) => d && d !== secret.solution[i]);
    const i = wrong >= 0 ? wrong : puzzle.open.findIndex((o, k) => o && !board.cells[k]);
    return i < 0 ? null : { type: 'set', i, d: secret.solution[i] };
  },
};

export default makeRace(spec);
