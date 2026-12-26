// Finds how strongly the hard Would You Rather bot should trust a prompt's lean when guessing the
// majority, by self-play, and writes games/wouldyourather/policy.json.
import fs from 'node:fs';
import rules from '../games/wouldyourather/index.js';
import { botMove } from '../games/wouldyourather/bot.js';
import { soloMatch } from '../games/partykit/selfplay.js';

const bot = (difficulty, weights) => (view, id, rng) => botMove(view, id, difficulty, rng, weights);
const file = new URL('../games/wouldyourather/policy.json', import.meta.url);
const base = JSON.parse(fs.readFileSync(file, 'utf8'));
let best = null;
for (const hard of [0.6, 0.8, 0.9, 1]) {
  const w = { ...base, hard };
  const { winRate } = soloMatch(rules, bot('hard', w), bot('medium', base), 600);
  console.log(hard, winRate);
  if (!best || winRate > best.winRate) best = { w, winRate };
}
fs.writeFileSync(file, `${JSON.stringify(best.w)}\n`);
console.log('hard vs easy', soloMatch(rules, bot('hard', best.w), bot('easy', best.w), 200));
