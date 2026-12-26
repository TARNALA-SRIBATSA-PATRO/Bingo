// Klondike offline bench: every bot level plays the same deals alone through the real rules (own
// view only) and prints clear rates, moves and the slowest single bot call (must stay under 100 ms).
//   node tools/train-klondike.mjs [--deals 200] [--draw 1|3] [--redeals 0|3]
import { benchBots } from './solitaire-bench.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) : dflt; };
await benchBots('klondike', { deals: arg('--deals', 200), options: { draw: arg('--draw', 1), redeals: arg('--redeals', 0) } });
