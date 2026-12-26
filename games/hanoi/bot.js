// Tower of Hanoi bot: plays the shortest solution from wherever it is; easier levels wander.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { nextMove } from './solve.js';

export { POLICY };

export const botMove = makeBot(POLICY, {
  next: (view) => nextMove(view.mine.board.pegs, view.puzzle.discs),
  slip(view, rng) {
    const { pegs } = view.mine.board;
    const legal = [];
    for (let from = 0; from < 3; from += 1) {
      for (let to = 0; to < 3; to += 1) {
        const a = pegs[from];
        const b = pegs[to];
        if (from !== to && a.length && (!b.length || b[b.length - 1] > a[a.length - 1])) legal.push({ type: 'move', from, to });
      }
    }
    return legal[Math.floor(rng() * legal.length)] || null;
  },
});

export default botMove;
