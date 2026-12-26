// Lights Out: turn every lamp off. Pressing a lamp flips it and the lamps beside it.
// Board: { lights: 25-bit mask }. Move: { type: 'press', i }. Every puzzle is built from real presses,
// so it can always be solved; the fewest presses possible is shown as the target.
import { makeRace, inRange, hasKeys, shuffle } from '../puzzlekit/race.js';
import { CELLS, press, solve, bits } from './field.js';

// Fewest-press range per level (the hardest possible 5x5 position needs 15).
export const LEVELS = { easy: [3, 5], medium: [6, 8], hard: [9, 12] };

export function generate(level, rng) {
  const [lo, hi] = LEVELS[level] || LEVELS.medium;
  for (let tries = 0; ; tries += 1) {
    const count = lo + Math.floor(rng() * (hi - lo + 1));
    let lights = 0;
    for (const i of shuffle([...Array(CELLS).keys()], rng).slice(0, count)) lights = press(lights, i);
    const best = bits(solve(lights));
    if ((best >= lo && best <= hi) || (tries > 500 && lights)) return { lights, best };
  }
}

export const spec = {
  id: 'lightsout',
  options: { difficulty: { values: ['easy', 'medium', 'hard'], default: 'medium' } },
  times: [3, 5, 10],
  time: 5,
  deal(rng, opts) {
    const { lights, best } = generate(opts.difficulty, rng);
    return { puzzle: { start: lights, best }, board: { lights }, secret: null };
  },
  check(board, move) {
    if (move.type !== 'press' || !hasKeys(move, 'i,type') || !inRange(move.i, 0, CELLS - 1)) return 'bad-move';
    return null;
  },
  play: (board, move) => ({ lights: press(board.lights, move.i) }),
  solved: (board) => board.lights === 0,
  progress(board, opts, puzzle) {
    if (!board.lights) return 100;
    const start = bits(puzzle.start) || 1;
    return Math.max(0, Math.min(99, Math.round((100 * (start - bits(board.lights))) / start)));
  },
  hint(board) {
    const p = solve(board.lights);
    return p > 0 ? { type: 'press', i: 31 - Math.clz32(p & -p) } : null;
  },
};

export default makeRace(spec);
