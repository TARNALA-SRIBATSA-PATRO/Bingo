#!/usr/bin/env node
/**
 * Tunes the Hearts bot's passing weights by self-play and writes games/hearts/policy.json.
 * Hill climbing: a candidate weight set plays seat (hand % 4) against three seats using the current
 * set, all with medium card play, on the same deals as the current set would; the candidate is kept
 * when that seat takes fewer points on average.
 * Usage: node tools/train-hearts.mjs [--hands 3000] [--steps 70] [--seed 5]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/hearts/index.js';
import { botMove, choosePass, setWeights, getWeights, WEIGHT_NAMES } from '../games/hearts/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = { hands: 1500, steps: 60, seed: 5 };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k in args) args[k] = Number(process.argv[i + 1]);
}
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = ['a', 'b', 'c', 'd'];

// Points (relative to the table average) of the test seat over `hands` deals.
function score(test, base, hands, seed) {
  let total = 0;
  for (let h = 0; h < hands; h++) {
    const rng = makeRng(seed * 100003 + h);
    let s = rules.setup({ players: P, options: {}, rng, now: 0 });
    // Vary the pass direction.
    s = { ...s, round: 1 + (h % 3) };
    const seat = h % 4;
    while (s.phase !== 'roundEnd') {
      if (s.phase === 'trick') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
      const id = rules.actors(s)[0];
      let move;
      if (s.phase === 'pass') {
        setWeights(P.indexOf(id) === seat ? test : base);
        move = { type: 'pass', cards: choosePass(s.hands[id]) };
      } else move = botMove(rules.view(s, id), id, 'medium', rng).move;
      s = rules.apply(s, id, move, { rng, now: 0 });
    }
    const pts = s.history[0].points;
    total += pts[P[seat]] - P.reduce((a, id) => a + pts[id], 0) / 4;
  }
  return total / hands;
}

const rng = makeRng(args.seed);
let best = getWeights();
for (let step = 0; step < args.steps; step++) {
  const i = Math.floor(rng() * best.length);
  const cand = best.slice();
  cand[i] = Math.round((cand[i] + (rng() < 0.5 ? -1 : 1) * Math.max(0.4, Math.abs(cand[i]) * 0.4)) * 100) / 100;
  // Same deals for both; a fresh batch each step so nothing is fitted to one set of deals.
  const a = score(cand, best, args.hands, step + 1);
  const b = score(best, best, args.hands, step + 1);
  if (a < b - 0.02) { best = cand; console.log(`step ${step}: ${WEIGHT_NAMES[i]} -> ${cand[i]} (${a.toFixed(3)} vs ${b.toFixed(3)})`); }
}
setWeights(best);
fs.writeFileSync(path.join(here, '..', 'games', 'hearts', 'policy.json'), JSON.stringify({ version: 1, trainedBy: 'tools/train-hearts.mjs', features: WEIGHT_NAMES, weights: best }, null, 1) + '\n');
console.log('weights', best);
