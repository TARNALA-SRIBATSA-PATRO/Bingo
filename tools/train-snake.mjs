// Tunes the Snake Trail hard bot's weights by hill climbing on seeded games (self-play scores),
// writes games/snake/policy.json. Run: node tools/train-snake.mjs  (about a minute)
import fs from 'node:fs';
import { playGame } from '../games/arcade/bot.js';
import DEF from '../games/snake/sim.js';
import { makeController, DEFAULT_POLICY } from '../games/snake/bot.js';
import { makeRng } from '../games/arcade/core.js';

const SEEDS = Array.from({ length: 12 }, (_, i) => 1000 + i * 7919);
const score = (pol) => SEEDS.reduce((a, s) => a + playGame(DEF, makeController, s, 'hard', { maxTicks: 3 * 3600, policy: pol }).sc, 0) / SEEDS.length;
const rng = makeRng(42);
let best = { ...DEFAULT_POLICY };
let bs = score(best);
console.log('start', bs.toFixed(0));
const t0 = Date.now();
for (let it = 0; it < 40 && Date.now() - t0 < 90000; it++) {
  const c = { room: Math.max(0.5, Math.min(2, best.room + (rng() - 0.5) * 0.3)), bonusDist: Math.max(4, Math.min(30, Math.round(best.bonusDist + (rng() - 0.5) * 6))), tailBias: Math.max(0, Math.min(1, best.tailBias + (rng() - 0.5) * 0.2)) };
  const s = score(c);
  if (s > bs) { bs = s; best = c; console.log(it, s.toFixed(0), JSON.stringify(c)); }
}
best.room = Math.round(best.room * 1000) / 1000; best.tailBias = Math.round(best.tailBias * 1000) / 1000;
fs.writeFileSync(new URL('../games/snake/policy.json', import.meta.url), JSON.stringify(best) + '\n');
console.log('wrote', JSON.stringify(best), bs.toFixed(0));
