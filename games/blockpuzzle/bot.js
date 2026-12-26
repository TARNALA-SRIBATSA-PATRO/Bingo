// Block Puzzle bot: weighs the grid every placement would leave (weights tuned by self-play in
// tools/train-blockpuzzle.mjs); easier levels often settle for any legal spot.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { bestPlacement, placements } from './think.js';

export { POLICY };

export const botMove = makeBot(POLICY, {
  next: (view) => bestPlacement(view.mine.board, POLICY.weights),
  slip(view, rng) {
    const all = placements(view.mine.board);
    const p = all[Math.floor(rng() * all.length)];
    return p ? { type: 'place', slot: p.slot, r: p.r, c: p.c } : null;
  },
});

export default botMove;
