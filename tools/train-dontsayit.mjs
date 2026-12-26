// Picks the Don't Say It bot's guess threshold by self-play (each candidate against the current one)
// and writes games/dontsayit/policy.json.
import fs from 'node:fs';
import rules from '../games/dontsayit/index.js';
import { botMove } from '../games/dontsayit/bot.js';
import { teamMatch } from '../games/partykit/selfplay.js';

const bot = (difficulty, weights) => (view, id, rng) => botMove(view, id, difficulty, rng, weights);
const file = new URL('../games/dontsayit/policy.json', import.meta.url);
let best = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const hardMin of [0.1, 0.25, 0.4, 0.6, 0.8, 1.1]) {
  const cand = { ...best, hardMin };
  const { score } = teamMatch(rules, bot('hard', cand), bot('hard', best), 200);
  console.log(hardMin, score);
  if (score > 0.55) best = cand;
}
fs.writeFileSync(file, `${JSON.stringify(best)}\n`);
console.log('hard vs easy', teamMatch(rules, bot('hard', best), bot('easy', best), 200));
