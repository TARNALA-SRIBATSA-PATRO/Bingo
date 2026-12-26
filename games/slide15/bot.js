// Sliding Puzzle bot: solves row by row like a person; easier levels make stray slides.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { nextTap, neighbours } from './solve.js';

export { POLICY };

export const botMove = makeBot(POLICY, {
  next(view) {
    const i = nextTap(view.mine.board.tiles, view.puzzle.n);
    return i < 0 ? null : { type: 'slide', i };
  },
  slip(view, rng) {
    const { tiles } = view.mine.board;
    const near = neighbours(tiles.indexOf(0), view.puzzle.n);
    return { type: 'slide', i: near[Math.floor(rng() * near.length)] };
  },
});

export default botMove;
