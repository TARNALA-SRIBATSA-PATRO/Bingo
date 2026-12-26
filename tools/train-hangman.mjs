// Calibrates the Word Guess bot's letter choice by self-play: each candidate weight plays the current
// one head to head, both at hard, sides swapped. Writes games/hangman/policy.json.
import fs from 'node:fs';
import rules, { loadWords } from '../games/hangman/index.js';
import { botMove } from '../games/hangman/bot.js';
import { simulate } from '../games/partykit/selfplay.js';

await Promise.all([loadWords('en'), loadWords('hi')]);
const GAMES = 600;
const bot = (weights) => (view, id, rng) => botMove(view, id, 'hard', rng, weights);
function match(a, b) {
  let score = 0;
  for (let g = 0; g < GAMES; g++) {
    const me = g % 2;
    const seats = [0, 1].map((i) => ({ id: `p${i}`, move: bot(i === me ? a : b) }));
    const language = g % 4 < 2 ? 'en' : 'hi';
    const { winners } = simulate(rules, seats, { options: { language }, seed: (g >> 1) * 7919 + 17 }).result;
    if (winners.includes(`p${me}`)) score += 1 / winners.length;
  }
  return score / GAMES;
}
const file = new URL('../games/hangman/policy.json', import.meta.url);
let best = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const mix of [0, 0.25, 0.5, 0.75, 1]) {
  const score = match({ mix }, best);
  console.log('mix', mix, score.toFixed(3));
  if (score > 0.53) best = { mix };
}
fs.writeFileSync(file, `${JSON.stringify(best)}\n`);
console.log('policy', best);
