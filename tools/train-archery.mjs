// Learns the archery bot's aim policy by repeated simulated shooting against the real engine
// (games/archery/index.js `shoot`), then calibrates easy/medium aim noise.
//
//   node tools/train-archery.mjs            train and write games/archery/policy.json
//   node tools/train-archery.mjs --eval     only evaluate the saved policy
//
// Method: cross-entropy method over the 14 weights of the bot's linear correction model
// (games/archery/bot.js aimWith). Each generation samples candidate weight vectors from a
// Gaussian, scores each by mean ring score over a batch of shooting situations (distance,
// wind) with common random numbers, refits the Gaussian to the best ones, and repeats.
// Reward = ring score 0..10 per arrow, exactly as the engine scores it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shoot } from '../games/archery/index.js';
import { aimWith, botAim, N_POWER, N_ANGLE } from '../games/archery/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'archery', 'policy.json');

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shooting situations drawn like the engine draws them (distances 18..72 m, wind 0..6 m/s any way).
export function situations(n, seed) {
  const r = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const distance = 18 + Math.floor(r() * 55);
    const speed = Number((r() * 6).toFixed(1));
    const dir = Math.floor(r() * 72) * 5;
    const rad = (dir * Math.PI) / 180;
    const wind = { speed, dir, x: Number((speed * Math.cos(rad)).toFixed(2)), y: Number((speed * Math.sin(rad)).toFixed(2)) };
    out.push({ distance, wind, seed: (seed * 7919 + i * 104729) >>> 0 });
  }
  return out;
}

const q = (a) => ({ angle: Math.round(a.angle * 10) / 10, power: Math.round(a.power * 100) / 100 });

function scoreTheta(theta, sits) {
  let sum = 0;
  for (const s of sits) {
    const a = q(aimWith(theta, s.distance, s.wind));
    sum += shoot(a.angle, a.power, s.wind, s.distance, mulberry32(s.seed), false).score;
  }
  return sum / sits.length;
}

export function evaluate(policy, level, n = 3000, seed = 99) {
  const sits = situations(n, seed);
  const r = mulberry32(seed + 1);
  let sum = 0;
  for (const s of sits) {
    const m = botAim({ distance: s.distance, wind: s.wind }, level, r, policy.theta, policy.noise);
    sum += shoot(m.angle, m.power, s.wind, s.distance, mulberry32(s.seed), false).score;
  }
  return sum / n;
}

function train() {
  const D = N_POWER + N_ANGLE;
  const mean = new Array(D).fill(0);
  mean[0] = 0.6;
  const sd = new Array(D).fill(0.8);
  for (let i = 0; i < N_POWER; i++) sd[i] = 0.15;
  const r = mulberry32(12345);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
  const POP = 60, ELITE = 10, GENS = 90;
  let best = { theta: mean.slice(), score: -1 };
  for (let g = 0; g < GENS; g++) {
    const sits = situations(g < 60 ? 250 : 600, 1000 + g);
    const cands = [];
    for (let k = 0; k < POP; k++) {
      const th = k === 0 ? mean.slice() : mean.map((m, i) => m + gauss() * sd[i]);
      cands.push({ th, s: scoreTheta(th, sits) });
    }
    cands.sort((a, b) => b.s - a.s);
    const el = cands.slice(0, ELITE);
    for (let i = 0; i < D; i++) {
      const m = el.reduce((acc, c) => acc + c.th[i], 0) / ELITE;
      const v = el.reduce((acc, c) => acc + (c.th[i] - m) ** 2, 0) / ELITE;
      mean[i] = m;
      sd[i] = Math.sqrt(v) + (i < N_POWER ? 0.004 : 0.02) * Math.max(0, 1 - g / GENS);
    }
    if (g % 10 === 0 || g === GENS - 1) console.log(`gen ${g} elite ${el[0].s.toFixed(3)} mean-cand ${cands[0].s.toFixed(3)}`);
  }
  best.theta = mean.map((v) => Number(v.toFixed(5)));
  best.score = scoreTheta(best.theta, situations(3000, 7));
  return best.theta;
}

// Find the aim noise (degrees) that brings a level's average to its target score.
function calibrate(theta, target) {
  let lo = 0, hi = 6;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const avg = evaluate({ theta, noise: { x: mid } }, 'x', 2500, 4242);
    if (avg > target) lo = mid; else hi = mid;
  }
  return Number(((lo + hi) / 2).toFixed(3));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let policy;
  if (process.argv.includes('--eval')) {
    policy = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  } else {
    const t0 = Date.now();
    const theta = train();
    // hard keeps a whisker of noise so a sharp human can still beat it (raw policy scores ~9.5)
    const noise = { easy: calibrate(theta, 4.5), medium: calibrate(theta, 6.5), hard: calibrate(theta, 8.6) };
    policy = { v: 1, model: 'linear-correction', theta, noise };
    fs.writeFileSync(OUT, JSON.stringify(policy) + '\n');
    console.log(`trained in ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${OUT}`);
  }
  const zero = { theta: [0.6, ...new Array(N_POWER + N_ANGLE - 1).fill(0)], noise: {} };
  console.log('untrained (drag-free aim) baseline', evaluate(zero, 'hard').toFixed(3));
  console.log('learned policy, no noise', evaluate({ theta: policy.theta, noise: {} }, 'hard').toFixed(3));
  for (const lvl of ['easy', 'medium', 'hard']) console.log(lvl, evaluate(policy, lvl).toFixed(3));
}
