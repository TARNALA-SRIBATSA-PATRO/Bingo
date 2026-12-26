// Tunes the hard Shabd bot's three scoring weights by playing the offline answers against itself
// (random search, keep what solves in fewer tries). Writes games/shabd/policy.json.
import fs from 'node:fs';
import { offlineAnswers, score } from '../games/shabd/core.js';
import { candidates, choose } from '../games/shabd/bot.js';

let seed = 7;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const answers = offlineAnswers('en');
const test = answers.filter((_, i) => i % 2 === 0);

function tries(weights) {
  let total = 0;
  for (const a of test) {
    const rows = [];
    let n = 0;
    while (n < 10) {
      const word = choose(candidates(rows, 'en'), 'en', weights);
      n += 1;
      if (word === a) break;
      rows.push({ word, marks: score(word, a, 'en') });
    }
    total += n <= 6 ? n : 9;
  }
  return total / test.length;
}

let best = { place: 1, likely: 1, letter: 1 };
let bestScore = tries(best);
console.log('start', bestScore.toFixed(3));
for (let i = 0; i < 24; i++) {
  const t = {};
  for (const k of Object.keys(best)) t[k] = Math.max(0, +(best[k] + (rng() - 0.5) * 1.6).toFixed(2));
  const s = tries(t);
  if (s < bestScore) { best = t; bestScore = s; console.log(i, JSON.stringify(t), s.toFixed(3)); }
}
fs.writeFileSync(new URL('../games/shabd/policy.json', import.meta.url), JSON.stringify(best) + '\n');
console.log('saved', JSON.stringify(best), bestScore.toFixed(3));
