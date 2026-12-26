// Tunes the Mine Sweep hard bot's guessing: plays seeded fields alone with each edge preference and
// keeps the one that clears most often. Writes games/minesweeper/policy.json. The pace and slip rates
// per level are set here by hand (mine sweeping has no opponent to learn against).
import fs from 'node:fs';
import rules from '../games/minesweeper/index.js';
import { botMove } from '../games/minesweeper/bot.js';

const levels = { easy: { think: 2600, slip: 0.025 }, medium: { think: 1600, slip: 0.008 }, hard: { think: 900, slip: 0 } };
const mk = (s) => { let x = s >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };

function solveOne(difficulty, seed, tuned) {
  const rng = mk(seed);
  let s = rules.setup({ players: ['a'], options: { difficulty }, rng, now: 0 });
  while (s.phase === 'play') s = rules.apply(s, 'a', botMove(rules.view(s, 'a'), 'a', 'hard', rng, tuned).move, { rng, now: 0 });
  return s.status.a === 'done' ? 1 : 0;
}

let best = null;
for (const edge of [-0.04, -0.02, 0, 0.02, 0.05, 0.1]) {
  const tuned = { levels, guess: { edge } };
  let won = 0;
  for (let k = 1; k <= 300; k += 1) won += solveOne('easy', k, tuned);
  for (let k = 1; k <= 200; k += 1) won += solveOne('medium', 1000 + k, tuned);
  for (let k = 1; k <= 80; k += 1) won += solveOne('hard', 2000 + k, tuned);
  console.log(`edge ${edge}: cleared ${won}/580`);
  if (!best || won > best.won) best = { won, edge };
}
fs.writeFileSync(new URL('../games/minesweeper/policy.json', import.meta.url), JSON.stringify({ v: 1, guess: { edge: best.edge }, levels }));
console.log('best edge', best.edge);
