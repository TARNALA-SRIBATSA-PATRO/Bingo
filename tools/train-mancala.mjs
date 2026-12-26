// Offline self-play tuning of the Mancala evaluation weights.
//
//   node tools/train-mancala.mjs [iterations]
//
// The bot is a fixed-depth alpha-beta search; what is learned are the 4 evaluation weights
// (store diff, seeds on side, extra-turn moves, capture threats). (1+1) evolution strategy: a mutated
// weight vector plays a match against the current best (alternating seats, random first two plies,
// depth 3); it replaces the best when it wins clearly. Finally the result is compared to the hand
// set defaults and to a greedy player, and written to games/mancala/policy.json.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initialPits, sowInPlace, sweepIfDone, legalPits, storeOf } from '../games/mancala/index.js';
import { search, greedyPit } from '../games/mancala/bot.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns +1 / 0 / -1 for player A (who sits on `aSide`).
export function playGame(chooseA, chooseB, aSide, seeds, rng, randomPlies = 2) {
  const p = initialPits(seeds);
  let side = 0, ply = 0;
  for (let guard = 0; guard < 400; guard++) {
    const legal = legalPits(p, side);
    let pit;
    if (ply < randomPlies) pit = legal[Math.floor(rng() * legal.length)];
    else pit = (side === aSide ? chooseA : chooseB)(p, side);
    ply++;
    const r = sowInPlace(p, side, pit);
    if (sweepIfDone(p)) break;
    if (!r.extra) side = 1 - side;
  }
  const d = p[storeOf(aSide)] - p[storeOf(1 - aSide)];
  return Math.sign(d);
}

export function match(chooseA, chooseB, games, rng) {
  let a = 0, b = 0, d = 0;
  for (let g = 0; g < games; g++) {
    const seeds = [3, 4, 5][g % 3];
    const r = playGame(chooseA, chooseB, g % 2, seeds, rng);
    if (r > 0) a++; else if (r < 0) b++; else d++;
  }
  return { a, b, d, rate: (a + d / 2) / games };
}

const fixed = (w, depth) => (p, side) => search(p, side, depth, { w }).pit;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const iters = Number(process.argv[2]) || 120;
  const rng = mulberry32(12345);
  const defaults = [1, 0.3, 0.5, 0.3];
  let best = defaults.slice();
  for (let it = 1; it <= iters; it++) {
    const cand = best.map((x, i) => (i === 0 ? 1 : Math.max(0, x + (rng() - 0.5) * 0.6)));
    const m = match(fixed(cand, 3), fixed(best, 3), 90, rng);
    if (m.rate > 0.57) { best = cand; console.log(`iter ${it}: adopt ${best.map((x) => x.toFixed(2))} (${m.a}-${m.b}-${m.d})`); }
  }
  best = best.map((x) => Math.round(x * 1000) / 1000);
  const vsDefault = match(fixed(best, 4), fixed(defaults, 4), 120, mulberry32(7));
  const vsGreedy = match(fixed(best, 4), (p, s) => greedyPit(p, s, rng), 120, mulberry32(8));
  console.log('trained vs hand-set defaults', vsDefault, 'vs greedy', vsGreedy);
  // Keep the trained weights only if they are not worse than the defaults.
  const w = vsDefault.rate >= 0.5 ? best : defaults;
  fs.writeFileSync(path.join(ROOT, 'games/mancala/policy.json'),
    JSON.stringify({ w, iterations: iters, vsDefaultRate: vsDefault.rate, vsGreedyRate: vsGreedy.rate }, null, 1));
  console.log('wrote policy', w);
}
