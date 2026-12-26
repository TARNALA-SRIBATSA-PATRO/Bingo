// Tunes the Brick Breaker hard bot's weights by hill climbing on seeded games (writes
// games/bricks/policy.json). Run: node tools/train-bricks.mjs  (about 2 minutes)
import { writeFileSync } from 'node:fs';
import { makeRng } from '../games/arcade/core.js';
import { playGame } from '../games/arcade/bot.js';
import DEF from '../games/bricks/sim.js';
import { makeController, DEFAULT_POLICY, POLICY } from '../games/bricks/bot.js';

const SEEDS = Array.from({ length: 24 }, (_, i) => (i + 1) * 104729);
const TICKS = 3 * 3600;
const BUDGET_MS = 130000;
const RANGE = { maxU: [0.3, 0.95], high: [0, 2], tough: [-1, 1], drops: [0, 4], spare: [0, 60] };

const score = (policy, seeds = SEEDS) => seeds.reduce((s, sd) => s + playGame(DEF, makeController, sd, 'hard', { maxTicks: TICKS, policy }).sc, 0) / seeds.length;

const t0 = Date.now();
const rng = makeRng(7);
let best = { ...DEFAULT_POLICY, ...POLICY };
let bs = score(best);
console.log('start', Math.round(bs));
let n = 0;
while (Date.now() - t0 < BUDGET_MS) {
  const cand = { ...best };
  const keys = Object.keys(RANGE);
  for (let k = 0; k < 2; k++) {
    const key = keys[Math.floor(rng() * keys.length)];
    const [lo, hi] = RANGE[key];
    cand[key] = Math.round(Math.min(hi, Math.max(lo, cand[key] + (rng() - 0.5) * (hi - lo) * 0.5)) * 100) / 100;
  }
  const s = score(cand);
  n++;
  if (s > bs) { bs = s; best = cand; console.log('better', Math.round(s), JSON.stringify(cand)); }
}
// Keep the result only if it also wins on seeds it was not tuned on.
const held = Array.from({ length: 30 }, (_, i) => (i + 1) * 7907 + 3);
const a = score(DEFAULT_POLICY, held);
const b = score(best, held);
console.log('tries', n, 'held-out default', Math.round(a), 'tuned', Math.round(b));
writeFileSync(new URL('../games/bricks/policy.json', import.meta.url), JSON.stringify(b >= a ? best : DEFAULT_POLICY) + '\n');
