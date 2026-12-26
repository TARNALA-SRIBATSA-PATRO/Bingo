// Tower of Hanoi: move the whole stack from the left peg to the right peg, one disc at a time, never
// putting a disc on a smaller one. Fewest possible moves: 2^discs - 1.
// Board: { pegs: [[bottom..top], [], []] } with disc sizes 1 (smallest) .. n. Move: { type: 'move', from, to }.
import { makeRace, inRange, hasKeys } from '../puzzlekit/race.js';
import { nextMove } from './solve.js';

export const minMoves = (discs) => 2 ** discs - 1;

export const spec = {
  id: 'hanoi',
  options: { discs: { values: [3, 4, 5, 6, 7, 8], default: 5 } },
  times: [3, 5, 10],
  time: 5,
  deal(rng, opts) {
    const first = Array.from({ length: opts.discs }, (_, i) => opts.discs - i);
    return { puzzle: { discs: opts.discs, best: minMoves(opts.discs) }, board: { pegs: [first, [], []] }, secret: null };
  },
  check(board, move) {
    if (move.type !== 'move' || !hasKeys(move, 'from,to,type') || !inRange(move.from, 0, 2) || !inRange(move.to, 0, 2) || move.from === move.to) return 'bad-move';
    const a = board.pegs[move.from];
    const b = board.pegs[move.to];
    if (!a.length) return 'empty-peg';
    if (b.length && b[b.length - 1] < a[a.length - 1]) return 'smaller-below';
    return null;
  },
  play(board, move) {
    const pegs = board.pegs.map((p) => p.slice());
    pegs[move.to].push(pegs[move.from].pop());
    return { pegs };
  },
  solved: (board, opts) => board.pegs[2].length === opts.discs,
  // Discs already stacked correctly on the target peg, weighted by how much work each one was.
  progress(board, opts) {
    const t = board.pegs[2];
    let k = 0;
    while (k < t.length && t[k] === opts.discs - k) k += 1;
    if (k === opts.discs) return 100;
    let done = 0;
    for (let i = 0; i < k; i += 1) done += 2 ** (opts.discs - 1 - i);
    return Math.floor((100 * done) / minMoves(opts.discs));
  },
  hint: (board, opts) => nextMove(board.pegs, opts.discs),
};

export default makeRace(spec);
