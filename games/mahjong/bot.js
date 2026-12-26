// Mahjong bot: takes the open pair its trained weights like best; easier levels often take any open
// pair instead. It reads only the faces of uncovered tiles.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { geometry, openPairs, bestPair, canClear } from './field.js';

export { POLICY };

const asMove = (pair) => ({ type: 'pair', a: pair[0], b: pair[1] });

export const botMove = makeBot(POLICY, {
  next(view) {
    const { board } = view.mine;
    const { layout } = view.puzzle;
    const pair = bestPair(layout, board.tiles, POLICY.weights);
    if (pair) return asMove(pair);
    return board.shuffles > 0 && canClear(layout, board.tiles) ? { type: 'shuffle' } : null;
  },
  slip(view, rng) {
    const pairs = openPairs(geometry(view.puzzle.layout), view.mine.board.tiles);
    return pairs.length ? asMove(pairs[Math.floor(rng() * pairs.length)]) : null;
  },
});

export default botMove;
