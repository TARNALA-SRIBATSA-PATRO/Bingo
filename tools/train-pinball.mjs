// Tunes the hard Pinball bot (games/pinball/policy.json) by hill climbing: each round tries a few
// nudged copies of the current weights on the same seeded 2-minute games and keeps the best mean
// score. Runs in under 3 minutes.  Usage: node tools/train-pinball.mjs [seconds=150]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import DEF from '../games/pinball/sim.js';
import { makeController, DEFAULT_POLICY } from '../games/pinball/bot.js';
import { playGame } from '../games/arcade/bot.js';
import { makeRng } from '../games/arcade/core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'pinball', 'policy.json');
const BUDGET = (Number(process.argv[2]) || 150) * 1000;
const SEEDS = Array.from({ length: 14 }, (_, i) => 1000 + i * 7919);
const TICKS = 2 * 3600;

const SPACE = {
  lead: [0, 6, 1, true],
  smin: [0, 0.7, 0.05],
  smax: [0.6, 1.2, 0.05],
  hmax: [6, 40, 2],
  power: [55, 100, 3, true],
  nudge: [0, 1, 1, true],
};

function score(pol) {
  let s = 0;
  for (const sd of SEEDS) s += playGame(DEF, makeController, sd, 'hard', { maxTicks: TICKS, policy: pol }).sc;
  return s / SEEDS.length;
}

const rng = makeRng(20261226);
function mutate(p) {
  const q = { ...p };
  const keys = Object.keys(SPACE);
  const n = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) {
    const k = keys[Math.floor(rng() * keys.length)];
    const [lo, hi, st, int] = SPACE[k];
    let v = q[k] + (rng() < 0.5 ? -1 : 1) * st * (1 + Math.floor(rng() * 2));
    v = Math.max(lo, Math.min(hi, v));
    q[k] = int ? Math.round(v) : Math.round(v * 100) / 100;
  }
  if (q.smin > q.smax - 0.2) q.smin = Math.round((q.smax - 0.2) * 100) / 100;
  return q;
}

const t0 = Date.now();
let best = { ...DEFAULT_POLICY };
let bestScore = score(best);
console.log('start', Math.round(bestScore), JSON.stringify(best));
let round = 0;
while (Date.now() - t0 < BUDGET) {
  round++;
  for (let k = 0; k < 3 && Date.now() - t0 < BUDGET; k++) {
    const cand = mutate(best);
    const sc = score(cand);
    if (sc > bestScore) { best = cand; bestScore = sc; console.log('round', round, Math.round(sc), JSON.stringify(best)); }
  }
}
fs.writeFileSync(OUT, JSON.stringify(best) + '\n');
console.log('done', round, 'rounds', Math.round((Date.now() - t0) / 1000), 's, mean', Math.round(bestScore), '->', OUT);
