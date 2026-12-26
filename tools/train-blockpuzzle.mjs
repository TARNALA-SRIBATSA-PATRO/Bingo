// Tunes the Block Puzzle placement weights by self-play (random search: keep a mutation when the same
// seeded games score more), then reports race win rates. Usage: node tools/train-blockpuzzle.mjs [iterations]
import { writeFileSync } from 'node:fs';
import rules from '../games/blockpuzzle/index.js';
import { botMove, POLICY } from '../games/blockpuzzle/bot.js';
import { placements } from '../games/blockpuzzle/think.js';
import { seededRng } from '../games/puzzlekit/race.js';
import { playOut, randomBot, winRate } from './puzzle-bench.mjs';

const ITER = Number(process.argv[2]) || 40;
const started = Date.now();
const evaluate = () => {
  let total = 0;
  for (let g = 0; g < 8; g += 1) total += playOut(rules, botMove, { level: 'hard', seed: g + 1, maxSteps: 120 }).progress;
  return total / 8;
};
const rng = seededRng(99);
let best = evaluate();
let weights = [...POLICY.weights];
for (let i = 0; i < ITER && Date.now() - started < 6 * 60000; i += 1) {
  const k = Math.floor(rng() * weights.length);
  POLICY.weights = weights.map((w, j) => (j === k ? +(w + (rng() - 0.5) * 2 * Math.max(0.5, Math.abs(w))).toFixed(2) : w));
  const got = evaluate();
  if (got > best) { best = got; weights = POLICY.weights; console.log(i, best.toFixed(0), weights.join(' ')); }
}
POLICY.weights = weights;
POLICY.fit = { meanScore120: Math.round(best) };
writeFileSync(new URL('../games/blockpuzzle/policy.json', import.meta.url), `${JSON.stringify(POLICY)}\n`);

const limitMs = 3 * 60000;
const hard = { bot: botMove, level: 'hard' };
const random = randomBot((view) => placements(view.mine.board).map((p) => ({ type: 'place', slot: p.slot, r: p.r, c: p.c })), POLICY.pace.hard);
const vsEasy = winRate(rules, hard, { bot: botMove, level: 'easy' }, { limitMs, scoring: true });
const vsRandom = winRate(rules, hard, { bot: random, level: 'hard' }, { limitMs, scoring: true });
console.log(`blockpuzzle: hard beats easy ${(100 * vsEasy).toFixed(1)}%, beats random ${(100 * vsRandom).toFixed(1)}% (200 races each)`);
