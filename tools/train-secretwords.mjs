// Self-play tuning of the Secret Words bot weights (random search; a change is kept only when it
// beats the current best). Writes games/secretwords/policy.json.
import fs from 'node:fs';
import rules from '../games/secretwords/index.js';
import { botMove } from '../games/secretwords/bot.js';
import { teamMatch, seeded } from '../games/partykit/selfplay.js';

const bot = (difficulty, weights) => (view, id, rng) => botMove(view, id, difficulty, rng, weights);
const file = new URL('../games/secretwords/policy.json', import.meta.url);
let best = JSON.parse(fs.readFileSync(file, 'utf8'));
const rng = seeded(5);
for (let it = 0; it < 29; it++) {
  const cand = Object.fromEntries(Object.entries(best).map(([k, v]) => [k, Math.max(0, +(v * (0.6 + rng() * 0.8)).toFixed(3))]));
  const { score } = teamMatch(rules, bot('hard', cand), bot('hard', best), 200);
  if (score > 0.54) { best = cand; console.log(it, score, JSON.stringify(best)); }
}
fs.writeFileSync(file, `${JSON.stringify(best)}\n`);
console.log('hard vs easy', teamMatch(rules, bot('hard', best), bot('easy', best), 200));
