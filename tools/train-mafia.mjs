// Calibrates the Village Mystery bot's suspicion weights by self-play: a candidate set plays the
// villager side against the current thieves, and is kept when the village wins clearly more often.
// Writes games/mafia/policy.json.
import fs from 'node:fs';
import rules from '../games/mafia/index.js';
import { botMove } from '../games/mafia/bot.js';
import { simulate } from '../games/partykit/selfplay.js';

const GAMES = 1500;
function villagerRate(village, thieves, seedBase) {
  let wins = 0;
  for (let g = 0; g < GAMES; g++) {
    const seats = Array.from({ length: 7 + (g % 3) }, (_, i) => ({
      id: `p${i}`,
      move: (view, id, rng) => botMove(view, id, 'hard', rng, view.myRole === 'thief' ? thieves : village),
    }));
    if (simulate(rules, seats, { seed: seedBase + g * 7919 }).state.winner === 'villagers') wins++;
  }
  return wins / GAMES;
}
const file = new URL('../games/mafia/policy.json', import.meta.url);
let best = JSON.parse(fs.readFileSync(file, 'utf8'));
let base = villagerRate(best, best, 17);
for (const key of Object.keys(best)) {
  for (const factor of [0, 0.5, 2]) {
    const cand = { ...best, [key]: Math.round(best[key] * factor * 100) / 100 };
    const rate = villagerRate(cand, best, 17);
    // Confirm on fresh deals so a lucky seed set is not adopted.
    if (rate > base + 0.02 && villagerRate(cand, best, 900001) > villagerRate(best, best, 900001) + 0.01) {
      best = cand;
      base = villagerRate(best, best, 17);
      console.log(key, factor, rate.toFixed(3));
    }
  }
}
fs.writeFileSync(file, `${JSON.stringify(best)}\n`);
console.log('policy', best, 'village win rate', base.toFixed(3));
