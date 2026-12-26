// Tunes the bowling bot against the real lane simulation (games/bowling/physics.js) and writes
// games/bowling/policy.json.
//
//   node tools/train-bowling.mjs            train and write the policy
//   node tools/train-bowling.mjs --eval     only evaluate the saved policy (averages, win rates)
//
// 1. Strike line: cross-entropy method over (x, angle, hook, speed). Each candidate is scored by
//    rolling it many times at a full rack with the hard bot's release wobble (common random
//    numbers across candidates); reward = pins + 3 for a strike. The mirrored line is kept too.
// 2. Wobble per level: whole games are played through the real rules with the bot, and the
//    wobble scale of each level is bisected until its average game lands on a target score.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/bowling/index.js';
import { roll, quantize } from '../games/bowling/physics.js';
import { botMove, wobble, noiseOf, randomMove } from '../games/bowling/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'bowling', 'policy.json');
const BASE = [0.02, 0.12, 0.05, 0.04];
const TARGET = { easy: 105, medium: 150, hard: 200 };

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
const FULL = Array(10).fill(true);

function lineScore(line, sd, seeds) {
  let sum = 0;
  const m = { x: line[0], angle: line[1], hook: line[2], speed: line[3] };
  for (const s of seeds) {
    const n = roll(FULL, wobble(m, sd, mulberry32(s))).down.length;
    sum += n + (n === 10 ? 3 : 0);
  }
  return sum / seeds.length;
}

function trainStrike() {
  const r = mulberry32(2024);
  const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
  let mean = [-0.1, -2, 0.6, 0.8];
  let sd = [0.15, 1.2, 0.4, 0.2];
  const lo = [-0.45, -5, -1, 0], hi = [0.45, 5, 1, 1];
  const POP = 36, ELITE = 7, GENS = 22, SAMPLES = 50;
  let best = { line: mean, score: -1 };
  for (let gen = 0; gen < GENS; gen++) {
    const seeds = Array.from({ length: SAMPLES }, (_, i) => gen * 1000 + i + 1);
    const pop = [];
    for (let i = 0; i < POP; i++) {
      const raw = mean.map((m, k) => Math.min(hi[k], Math.max(lo[k], m + g() * sd[k])));
      const q = quantize({ x: raw[0], angle: raw[1], hook: raw[2], speed: raw[3] });
      const line = [q.x, q.angle, q.hook, q.speed];
      pop.push({ line, score: lineScore(line, BASE, seeds) });
    }
    pop.sort((a, b) => b.score - a.score);
    const el = pop.slice(0, ELITE);
    mean = mean.map((_, k) => el.reduce((s, e) => s + e.line[k], 0) / ELITE);
    sd = sd.map((_, k) => Math.max([0.005, 0.03, 0.02, 0.01][k], Math.sqrt(el.reduce((s, e) => s + (e.line[k] - mean[k]) ** 2, 0) / ELITE)));
    if (el[0].score > best.score) best = el[0];
    if (gen % 5 === 4) console.log(`gen ${gen + 1}: best ${el[0].score.toFixed(2)} line ${el[0].line.join(', ')}`);
  }
  // re-score the best and the mean on fresh rolls, keep the better
  const fresh = Array.from({ length: 400 }, (_, i) => 900000 + i);
  const mq = quantize({ x: mean[0], angle: mean[1], hook: mean[2], speed: mean[3] });
  const meanLine = [mq.x, mq.angle, mq.hook, mq.speed];
  const a = lineScore(best.line, BASE, fresh), b = lineScore(meanLine, BASE, fresh);
  const line = a >= b ? best.line : meanLine;
  console.log(`strike line ${line.join(', ')}  score ${Math.max(a, b).toFixed(2)}`);
  const mirror = [-line[0] + 0, -line[1] + 0, -line[2] + 0, line[3]];
  return [line, mirror];
}

// One whole game through the real rules. bowlers: array of (view, id, rng) -> move.
export function playGame(bowlers, seed, nFrames = 10) {
  const ids = bowlers.map((_, i) => `p${i}`);
  const rng = mulberry32(seed);
  let s = rules.setup({ players: ids, options: { frames: nFrames }, rng, now: 0 });
  let now = 0;
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 400) {
    if (s.phase === 'aim') {
      const id = s.turn;
      const v = rules.view(s, id);
      const move = bowlers[ids.indexOf(id)](v, id, rng);
      s = rules.apply(s, id, move, { rng, now });
    } else {
      now = s.deadline;
      s = rules.onDeadline(s, { rng, now });
    }
  }
  return rules.result(s).scores;
}

export const botPlayer = (level) => (v, id, rng) => botMove(v, id, level, rng).move;
export const randomPlayer = () => (v, id, rng) => ({ type: 'bowl', ...randomMove(rng) });

function average(level, games, seed0) {
  let sum = 0;
  for (let g = 0; g < games; g++) sum += playGame([botPlayer(level)], seed0 + g).p0;
  return sum / games;
}

export function headToHead(a, b, games, seed0 = 5000) {
  let wa = 0, wb = 0, tie = 0;
  for (let g = 0; g < games; g++) {
    const flip = g % 2 === 1; // alternate who bowls first
    const sc = playGame(flip ? [b, a] : [a, b], seed0 + g);
    const sa = flip ? sc.p1 : sc.p0, sb = flip ? sc.p0 : sc.p1;
    if (sa > sb) wa++; else if (sb > sa) wb++; else tie++;
  }
  return { wa, wb, tie };
}

function writePolicy(p) {
  fs.writeFileSync(OUT, JSON.stringify(p) + '\n');
}

async function calibrate(pol) {
  // The bot module reads policy.json at import; rewrite it and re-import for each probe.
  for (const level of ['hard', 'medium', 'easy']) {
    let lo = 0.3, hi = 9;
    for (let it = 0; it < 7; it++) {
      const k = Math.sqrt(lo * hi);
      pol.noise[level] = Math.round(k * 100) / 100;
      setNoise(pol);
      const avg = average(level, 30, 100 + it * 50);
      console.log(`${level}: wobble x${pol.noise[level]} -> average ${avg.toFixed(1)} (target ${TARGET[level]})`);
      if (avg > TARGET[level]) lo = k; else hi = k;
    }
    pol.noise[level] = Math.round(Math.sqrt(lo * hi) * 100) / 100;
    setNoise(pol);
  }
  return pol;
}

// bot.js holds the imported policy object; noiseOf reads pol.noise from it, so mutate in place.
let livePolicy = null;
function setNoise(pol) { Object.assign(livePolicy.noise, pol.noise); livePolicy.base = pol.base; livePolicy.strike = pol.strike; }

async function main() {
  livePolicy = (await import('../games/bowling/policy.json', { with: { type: 'json' } })).default;
  const evalOnly = process.argv.includes('--eval');
  const t0 = Date.now();
  if (!evalOnly) {
    const strike = trainStrike();
    const pol = { strike, base: BASE, noise: { easy: 3, medium: 1.8, hard: 1 } };
    setNoise(pol);
    await calibrate(pol);
    writePolicy(pol);
    console.log('wrote', OUT, `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  for (const level of ['easy', 'medium', 'hard']) console.log(`${level}: average ${average(level, 100, 77000).toFixed(1)} over 100 games, wobble x${noiseOf(level)[0] / BASE[0]}`);
  console.log('random: average', (() => { let s = 0; for (let g = 0; g < 100; g++) s += playGame([randomPlayer()], 88000 + g).p0; return (s / 100).toFixed(1); })());
  const he = headToHead(botPlayer('hard'), botPlayer('easy'), 200);
  console.log(`hard vs easy over 200 games: hard ${he.wa}, easy ${he.wb}, ties ${he.tie}`);
  const hr = headToHead(botPlayer('hard'), randomPlayer(), 200);
  console.log(`hard vs random over 200 games: hard ${hr.wa}, random ${hr.wb}, ties ${hr.tie}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
