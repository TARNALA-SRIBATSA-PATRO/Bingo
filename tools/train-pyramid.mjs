// Pyramid: proven deals, weight training and win rates (see tools/solitaire-train.mjs).
//   node tools/train-pyramid.mjs --deals | --train | --report [--games 200]
import rules from '../games/pyramid/index.js';
import { findDeals, train, report, has } from './solitaire-train.mjs';

if (has('--deals')) {
  const { solve } = await import('../games/pyramid/solver.js');
  findDeals('pyramid', rules, 'passes', [1, 3], (b, o) => solve(b, o, 60000), { seconds: 180 });
}
if (has('--train')) {
  const bot = await import('../games/pyramid/bot.js');
  train('pyramid', rules, (view, w, rng) => bot.bestMove(view, 'medium', () => 0, w), [10, 15, 2, -3, -12, -1], { options: { passes: 3 }, games: 60, gens: 12 });
}
if (has('--report')) {
  const bot = await import('../games/pyramid/bot.js');
  await report('pyramid', rules, bot, (b) => bot.removals(b), { options: { passes: 3 } });
}
