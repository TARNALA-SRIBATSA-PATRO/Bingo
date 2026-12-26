// TriPeaks: proven deals, weight training and win rates (see tools/solitaire-train.mjs).
//   node tools/train-tripeaks.mjs --deals | --train | --report [--games 200]
import rules, { SPOTS } from '../games/tripeaks/index.js';
import { findDeals, train, report, has } from './solitaire-train.mjs';

if (has('--deals')) {
  const { solve } = await import('../games/tripeaks/solver.js');
  findDeals('tripeaks', rules, 'wrap', [1, 0], (b, o) => solve(b, o, 100000), { seconds: 120 });
}
if (has('--train')) {
  const bot = await import('../games/tripeaks/bot.js');
  train('tripeaks', rules, (view, w) => bot.bestMove(view, 'hard', () => 0.99, w), [1, 1.5, 2, 0.2, 0.3], { options: { wrap: 1 }, games: 40, gens: 12 });
}
if (has('--report')) {
  const bot = await import('../games/tripeaks/bot.js');
  await report('tripeaks', rules, bot, () => SPOTS.map((s) => ({ type: 'move', from: s.id, to: 'w', n: 1 })));
}
