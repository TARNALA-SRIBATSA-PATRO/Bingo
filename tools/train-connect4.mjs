// Offline self-play training for the Connect Four bot.
//
//   node tools/train-connect4.mjs [generations] [seed]
//
// The bot is negamax alpha-beta (games/connect4/search.js) over a linear evaluation: 9 weights over
// window features (open twos and threes for each side, centre column, odd/even threat parity for
// each side). This script tunes the 9 weights with the cross-entropy method, seeded: each
// generation samples candidate weight vectors, scores each by self-play matches (both colours,
// seeded random openings) against the untuned hand weights and the current mean, and refits the
// sampling distribution to the best quarter. Writes games/connect4/policy.json and prints the
// tuned-versus-untuned result over fresh openings.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLS, ROWS, N_FEATURES, UNTUNED_WEIGHTS, search, bestColumns, winsAt } from '../games/connect4/search.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'connect4', 'policy.json');

const GENS = Number(process.argv[2]) || 14;
const SEED = Number(process.argv[3]) || 20260101;
const POP = 24;
const DEPTH = 3;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

// One game; side 1 (weights w1) moves first. Returns 1, 2 or 0 for the winner.
// The first `open` plies are random so that games differ.
export function playGame(w1, w2, rng, open = 2, depth = DEPTH) {
  const b = new Int8Array(ROWS * COLS);
  const h = new Array(COLS).fill(0);
  let side = 1;
  for (let ply = 0; ply < ROWS * COLS; ply++) {
    const legal = [];
    for (let c = 0; c < COLS; c++) if (h[c] < ROWS) legal.push(c);
    let col;
    if (ply < open) col = legal[Math.floor(rng() * legal.length)];
    else {
      const { scores } = search(b, side, side === 1 ? w1 : w2, depth);
      const best = bestColumns(scores);
      col = best[Math.floor(rng() * best.length)];
    }
    const idx = (ROWS - 1 - h[col]) * COLS + col;
    b[idx] = side; h[col]++;
    if (winsAt(b, idx, side)) return side;
    side = 3 - side;
  }
  return 0;
}

// Points for `w` (1 win, 0.5 draw) over `games` games against `opp`, alternating colours; each
// opening is played from both seats so luck of the opening cancels.
export function match(w, opp, games, rng, depth = DEPTH) {
  let pts = 0;
  for (let g = 0; g < games; g += 2) {
    const seed = Math.floor(rng() * 1e9);
    for (const first of [true, false]) {
      const r = mulberry32(seed);
      const res = first ? playGame(w, opp, r, 2, depth) : playGame(opp, w, r, 2, depth);
      if (res === 0) pts += 0.5; else if ((res === 1) === first) pts += 1;
    }
  }
  return pts / games;
}

const clamp = (v) => Math.max(-60, Math.min(60, v));

function train() {
  const rng = mulberry32(SEED);
  let mean = UNTUNED_WEIGHTS.slice();
  let sd = mean.map((m) => Math.max(4, Math.abs(m)));
  const t0 = Date.now();
  for (let gen = 0; gen < GENS; gen++) {
    const pop = [];
    for (let i = 0; i < POP; i++) {
      const w = i === 0 ? mean.slice() : mean.map((m, k) => clamp(m + gauss(rng) * sd[k]));
      const fit = match(w, UNTUNED_WEIGHTS, 20, rng) + match(w, mean, 8, rng);
      pop.push({ w, fit });
    }
    pop.sort((a, b) => b.fit - a.fit);
    const elite = pop.slice(0, Math.ceil(POP / 4));
    const nm = mean.map((_, k) => elite.reduce((s, e) => s + e.w[k], 0) / elite.length);
    sd = nm.map((m, k) => Math.max(0.6, Math.sqrt(elite.reduce((s, e) => s + (e.w[k] - m) ** 2, 0) / elite.length)));
    mean = nm;
    console.log(`gen ${gen + 1}/${GENS} best ${pop[0].fit.toFixed(2)} mean ${mean.map((x) => x.toFixed(1)).join(' ')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  return mean.map((x) => Math.round(x * 100) / 100);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const weights = train();
  const evalRng = mulberry32(SEED ^ 0x5eed);
  const vsUntuned = match(weights, UNTUNED_WEIGHTS, 60, evalRng);
  const vsFlat = match(weights, new Array(N_FEATURES).fill(0), 20, evalRng);
  const vsUntuned4 = match(weights, UNTUNED_WEIGHTS, 60, evalRng, 4);
  console.log(`tuned vs untuned at depth 4 (60 games): ${(vsUntuned4 * 100).toFixed(1)}% points`);
  const policy = { version: 1, seed: SEED, depth: DEPTH, generations: GENS, features: N_FEATURES, weights, vsUntuned, vsZero: vsFlat };
  fs.writeFileSync(OUT, JSON.stringify(policy, null, 1) + '\n');
  console.log('weights', weights.join(' '));
  console.log(`tuned vs untuned (60 games, fresh openings): ${(vsUntuned * 100).toFixed(1)}% points`);
  console.log(`tuned vs zero weights (20 games): ${(vsFlat * 100).toFixed(1)}% points`);
  console.log('wrote', OUT);
}
