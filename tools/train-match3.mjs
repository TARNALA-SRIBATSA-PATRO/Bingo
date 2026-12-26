// Tunes the hard Gem Match bot's weights (games/match3/policy.json) by hill climbing on seeded
// games, then checks them on fresh seeds. Run: node tools/train-match3.mjs
import { writeFileSync } from 'node:fs';
import DEF from '../games/match3/sim.js';
import { makeController, DEFAULT_POLICY } from '../games/match3/bot.js';
import { playGame } from '../games/arcade/bot.js';
import { makeRng } from '../games/arcade/core.js';

const LIMIT_MS = 120000;
const MAX_TICKS = 30 * 3600;
const t0 = Date.now();

// Average over both modes: endless (40 moves) points and level-mode points.
function fitness(policy, from, n) {
  let total = 0;
  for (let i = 0; i < n; i++) {
    const mode = i % 2 ? 'endless' : 'levels';
    total += playGame(DEF, makeController, (from + i) * 7919, 'hard', { maxTicks: MAX_TICKS, policy, opts: { mode, duration: 0 } }).sc;
  }
  return total / n;
}

const rng = makeRng(33);
let best = { ...DEFAULT_POLICY };
let bs = fitness(best, 1000, 24);
let iters = 0;
while (Date.now() - t0 < LIMIT_MS) {
  const cand = { ...best };
  const keys = Object.keys(cand).filter((k) => k !== 'score');
  for (let j = 0; j < 2; j++) {
    const k = keys[Math.floor(rng() * keys.length)];
    cand[k] = Math.round((cand[k] * (0.4 + rng() * 1.6) + (rng() - 0.5) * 10) * 10) / 10;
  }
  const s = fitness(cand, 1000, 24);
  iters++;
  if (s > bs) { bs = s; best = cand; }
}
const holdDefault = fitness(DEFAULT_POLICY, 5000, 40);
const holdBest = fitness(best, 5000, 40);
const out = holdBest >= holdDefault ? best : DEFAULT_POLICY;
writeFileSync(new URL('../games/match3/policy.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log({ iters, train: Math.round(bs), holdDefault: Math.round(holdDefault), holdBest: Math.round(holdBest), out });
