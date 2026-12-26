// Spider: proven deals, weight training and win rates (see tools/solitaire-train.mjs).
//   node tools/train-spider.mjs --deals | --train | --report [--suits 1|2|4] [--games 200]
import rules, { TABLEAU } from '../games/spider/index.js';
import { findDeals, train, report, has } from './solitaire-train.mjs';
import { boardKey } from '../games/solitaire/core.js';

const suits = has('--suits') ? Number(process.argv[process.argv.indexOf('--suits') + 1]) : 1;
if (has('--deals')) {
  const { solve } = await import('../games/spider/solver.js');
  findDeals('spider', rules, 'suits', [1, 2, 4], (b, o) => solve(b, o.suits === 4 ? 60000 : 30000), { seconds: 150 });
}
if (has('--train')) {
  const bot = await import('../games/spider/bot.js');
  train('spider', rules, (view, w, rng, known) => {
    const key = boardKey({ piles: view.mine.piles });
    known.add(key);
    return view.mine.moves > 300 ? null : bot.bestMove(view, 'medium', () => 0.99, known, w);
  }, [200, -14, 40, 6, 1.5, -5, 1, -1], { options: { suits: 1 }, games: 24, gens: 14 });
}
if (has('--report')) {
  const bot = await import('../games/spider/bot.js');
  const moves = (b) => bot.genMoves(b);
  await report('spider', rules, bot, moves, { options: { suits } });
}
