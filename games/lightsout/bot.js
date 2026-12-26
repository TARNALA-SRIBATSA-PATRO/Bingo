// Lights Out bot: presses the lamps of a shortest solution in a random order, as a person would rather
// than reading the board left to right; easier levels press stray lamps.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { CELLS, solve } from './field.js';

export { POLICY };

export const botMove = makeBot(POLICY, {
  next(view, rng) {
    const p = solve(view.mine.board.lights);
    if (p <= 0) return null;
    const cells = [];
    for (let i = 0; i < CELLS; i += 1) if (p & (1 << i)) cells.push(i);
    return { type: 'press', i: cells[Math.floor(rng() * cells.length)] };
  },
  slip: (view, rng) => ({ type: 'press', i: Math.floor(rng() * CELLS) }),
});

export default botMove;
