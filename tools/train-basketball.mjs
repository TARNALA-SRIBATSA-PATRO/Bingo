// Learns the Basketball Shootout bot's shots by search over the real engine
// (games/basketball/index.js resolveShot + shake), then calibrates easy/medium aim noise.
//
//   node tools/train-basketball.mjs           train and write games/basketball/policy.json
//   node tools/train-basketball.mjs --eval    only evaluate the saved policy (win rates)
//
// Method: for every spot distance, an exhaustive calm-hand sweep of launch angle x power finds the
// runs of shots that go in; the middle of each run is a candidate. Each candidate is scored by its
// make rate under the engine's hand wobble (Monte Carlo with common random numbers), the best few
// are refined on a finer local grid with more samples, and the winner goes in the table. Then the
// easy and medium aim noise are found by bisection so their make rates hit a target.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPOTS, RACK, resolveShot, shake, spotOf, ballPoints, mulberry32, quantAngle, quantPower } from '../games/basketball/index.js';
import { simulate } from '../games/basketball/physics.js';
import { botAim } from '../games/basketball/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'basketball', 'policy.json');
const key = (d) => Number(d).toFixed(1);
const DISTS = [...new Set(SPOTS.map((s) => s.d))];

function wobbles(n, seed) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(shake(seed + i * 7919, i % 3, i % RACK));
  return out;
}

function makeRate(d, angle, power, wobs) {
  let m = 0;
  const a = quantAngle(angle), p = quantPower(power);
  for (const w of wobs) if (resolveShot(d, a, p, w, false).made) m++;
  return m / wobs.length;
}

function bestShot(d) {
  const cands = [];
  for (let a = 36; a <= 70; a += 0.5) {
    let run = 0, start = 0;
    for (let i = 0; i <= 500; i++) {
      const p = i / 500;
      if (simulate(d, a, p).made) { if (!run) start = p; run++; } else {
        if (run >= 3) cands.push({ angle: a, power: start + (p - 0.002 - start) / 2, run });
        run = 0;
      }
    }
  }
  cands.sort((x, y) => y.run - x.run);
  const w1 = wobbles(300, 11);
  const scored = cands.slice(0, 120).map((c) => ({ ...c, rate: makeRate(d, c.angle, c.power, w1) }));
  scored.sort((x, y) => y.rate - x.rate);
  const w2 = wobbles(2000, 101);
  let best = null;
  for (const c of scored.slice(0, 5)) {
    for (let da = -0.4; da <= 0.41; da += 0.2) {
      for (let dp = -0.006; dp <= 0.0061; dp += 0.002) {
        const angle = quantAngle(c.angle + da), power = quantPower(c.power + dp);
        const rate = makeRate(d, angle, power, w2);
        if (!best || rate > best.rate) best = { angle, power, rate };
      }
    }
  }
  return best;
}

// Mean make rate of a difficulty level over all spots (fresh wobbles and aim noise).
function levelRate(pol, level, n = 1500, seed = 5) {
  const r = mulberry32(seed);
  let m = 0, t = 0;
  for (let i = 0; i < n; i++) {
    const ball = i % RACK;
    const d = SPOTS[spotOf(ball)].d;
    const mv = botAim(d, level, r, pol);
    if (resolveShot(d, mv.angle, mv.power, shake(seed * 31 + i, 0, ball), false).made) m++;
    t++;
  }
  return m / t;
}

function calibrate(pol, level, target) {
  let lo = 0, hi = 8;
  for (let it = 0; it < 18; it++) {
    const s = (lo + hi) / 2;
    pol.noise[level] = { a: +(s).toFixed(3), p: +(s * 0.018).toFixed(4) };
    const r = levelRate(pol, level);
    if (r > target) lo = s; else hi = s;
  }
  const s = (lo + hi) / 2;
  pol.noise[level] = { a: +(s).toFixed(3), p: +(s * 0.018).toFixed(4) };
  return levelRate(pol, level, 4000, 77);
}

// One rack each, same wobbles (as the engine does). Returns points.
function rackScore(pol, who, seed, r) {
  let pts = 0;
  for (let ball = 0; ball < RACK; ball++) {
    const d = SPOTS[spotOf(ball)].d;
    const mv = who === 'random'
      ? { angle: quantAngle(25 + r() * 50), power: quantPower(r()) }
      : botAim(d, who, r, pol);
    if (resolveShot(d, mv.angle, mv.power, shake(seed, 0, ball), false).made) pts += ballPoints(ball);
  }
  return pts;
}

export function winRates(pol, games = 200, seed = 4242) {
  const out = {};
  for (const opp of ['easy', 'medium', 'random']) {
    let w = 0, l = 0, dr = 0;
    const r = mulberry32(seed);
    for (let g = 0; g < games; g++) {
      const s = (seed + g * 104729) >>> 0;
      const a = rackScore(pol, 'hard', s, r), b = rackScore(pol, opp, s, r);
      if (a > b) w++; else if (a < b) l++; else dr++;
    }
    out[`hard_vs_${opp}`] = { win: w / games, loss: l / games, draw: dr / games };
  }
  return out;
}

function main() {
  const evalOnly = process.argv.includes('--eval');
  let pol;
  const t0 = Date.now();
  if (evalOnly) pol = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  else {
    pol = { table: {}, noise: { easy: { a: 3, p: 0.05 }, medium: { a: 1.5, p: 0.025 }, hard: { a: 0.12, p: 0.002 } }, stats: {} };
    for (const d of DISTS) {
      const b = bestShot(d);
      pol.table[key(d)] = { angle: b.angle, power: b.power };
      pol.stats[key(d)] = +b.rate.toFixed(3);
      console.log(`d=${d}: angle ${b.angle} power ${b.power} make ${(b.rate * 100).toFixed(1)}%`);
    }
    pol.stats.hard = +levelRate(pol, 'hard', 4000, 77).toFixed(3);
    pol.stats.medium = +calibrate(pol, 'medium', 0.38).toFixed(3);
    pol.stats.easy = +calibrate(pol, 'easy', 0.2).toFixed(3);
    fs.writeFileSync(OUT, JSON.stringify(pol, null, 1) + '\n');
    console.log('make rates', pol.stats);
  }
  const wr = winRates(pol);
  console.log('win rates over 200 games', JSON.stringify(wr));
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
