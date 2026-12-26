// Tunes the Rock Paper Scissors hard bot's meta-parameters by simulated play against a
// population of scripted, human-like strategies, then writes games/rps/policy.json.
//
//   node tools/train-rps.mjs [--iters 300] [--matches 400] [--seed 7]
//
// Search: random search followed by coordinate refinement over learning rate (eta), count decay,
// weight decay, random floor, prior strength and the n-gram set. Fitness is the mean match win
// rate (first to 5) across all strategies, minus a penalty if the bot loses ground to uniform random.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createLearner } from '../games/rps/bot.js';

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

const r3 = rng => Math.min(2, Math.floor(rng() * 3));
const beat = x => (x + 1) % 3;
const pay = (a, b) => (a === b ? 0 : (a - b + 3) % 3 === 1 ? 1 : -1);

// Scripted opponents. Each factory returns (mine, theirs, rng) => index, where `mine` is the
// strategy's own past picks and `theirs` the bot's. NOISE makes them human-like.
const NOISE = 0.1;
export const STRATEGIES = {
  biased: (rng) => {
    const fav = r3(rng); const w = [0.2, 0.2, 0.2]; w[fav] = 0.6;
    return () => { const x = rng(); return x < w[0] ? 0 : x < w[0] + w[1] ? 1 : 2; };
  },
  cycling: (rng) => {
    const dir = rng() < 0.5 ? 1 : 2; const start = r3(rng);
    return (mine) => (rng() < NOISE ? r3(rng) : mine.length ? (mine[mine.length - 1] + dir) % 3 : start);
  },
  winStayLoseShift: () => (mine, theirs, rng) => {
    if (!mine.length || rng() < NOISE) return r3(rng);
    const m = mine[mine.length - 1]; const t = theirs[theirs.length - 1];
    const o = pay(m, t);
    if (o === 1) return m; // win: stay
    if (o === -1) return beat(t); // lose: switch to what beats the move that beat you
    return beat(m); // tie: move on
  },
  copyLast: () => (mine, theirs, rng) => (!theirs.length || rng() < NOISE ? r3(rng) : theirs[theirs.length - 1]),
  beatLast: () => (mine, theirs, rng) => (!theirs.length || rng() < NOISE ? r3(rng) : beat(theirs[theirs.length - 1])),
  random: () => (mine, theirs, rng) => r3(rng),
};
export const PATTERNED = Object.keys(STRATEGIES).filter(k => k !== 'random');

// One first-to-N match; returns 1 if the bot wins, 0 otherwise.
export function playMatch(params, strategy, firstTo, rng) {
  const L = createLearner(params);
  const opp = STRATEGIES[strategy](rng);
  const bot = []; const hum = [];
  let sb = 0; let sh = 0;
  for (let r = 0; r < 60 && sb < firstTo && sh < firstTo; r++) {
    const a = L.choose(rng);
    const b = opp(hum, bot, rng);
    const o = pay(a, b);
    if (o === 1) sb++; else if (o === -1) sh++;
    L.update(a, b);
    bot.push(a); hum.push(b);
  }
  return sb > sh ? 1 : 0;
}

export function evaluate(params, { matches = 400, firstTo = 5, seed = 1 } = {}) {
  const out = {};
  for (const s of Object.keys(STRATEGIES)) {
    const rng = mulberry32(seed * 7919 + s.length * 104729 + s.charCodeAt(0));
    let w = 0;
    for (let i = 0; i < matches; i++) w += playMatch(params, s, firstTo, rng);
    out[s] = w / matches;
  }
  return out;
}

function fitness(ev) {
  const pat = PATTERNED.map(s => ev[s]);
  const mean = pat.reduce((a, b) => a + b, 0) / pat.length;
  const worst = Math.min(...pat);
  return mean + 0.5 * worst - Math.max(0, 0.47 - ev.random) * 2;
}

const SPACE = {
  eta: [0.2, 0.35, 0.5, 0.75, 1, 1.5, 2],
  decay: [0.7, 0.8, 0.85, 0.9, 0.95, 1],
  wDecay: [0.7, 0.8, 0.9, 0.95, 1],
  floor: [0, 0.03, 0.06, 0.1],
  alpha: [0.1, 0.25, 0.4, 0.7, 1],
  ngrams: [[1], [1, 2], [1, 2, 3], [2], [2, 3]],
};

function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
  const iters = arg('iters', 120); const matches = arg('matches', 300); const seed = arg('seed', 7);
  const rng = mulberry32(seed);
  const pickOf = arr => arr[Math.floor(rng() * arr.length)];
  const experts = ['freq', 'ngram', 'pair', 'myrel', 'wsls'];
  const score = p => { const ev = evaluate(p, { matches, seed: 3 }); return { ev, f: fitness(ev) }; };

  let best = { eta: 0.5, decay: 0.9, wDecay: 0.95, floor: 0.06, alpha: 0.4, ngrams: [1, 2], experts };
  let bs = score(best);
  const t0 = Date.now();
  for (let i = 0; i < iters; i++) {
    const cand = { eta: pickOf(SPACE.eta), decay: pickOf(SPACE.decay), wDecay: pickOf(SPACE.wDecay), floor: pickOf(SPACE.floor), alpha: pickOf(SPACE.alpha), ngrams: pickOf(SPACE.ngrams), experts };
    const s = score(cand);
    if (s.f > bs.f) { best = cand; bs = s; console.log(`random ${i}: f=${s.f.toFixed(3)}`, JSON.stringify(cand)); }
  }
  // coordinate refinement
  for (let pass = 0; pass < 2; pass++) {
    for (const k of Object.keys(SPACE)) {
      for (const v of SPACE[k]) {
        const cand = { ...best, [k]: v };
        const s = score(cand);
        if (s.f > bs.f) { best = cand; bs = s; console.log(`refine ${k}=${JSON.stringify(v)}: f=${s.f.toFixed(3)}`); }
      }
    }
  }
  // held-out evaluation with fresh seeds at every match length
  const evals = {};
  for (const ft of [3, 5, 7]) evals[`firstTo${ft}`] = evaluate(best, { matches: 2000, firstTo: ft, seed: 99 });
  const round = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
  const out = {
    version: 1,
    trainedAt: new Date().toISOString().slice(0, 10),
    method: 'random search + coordinate refinement of online multiplicative-weights expert mixture, scored by simulated matches vs scripted strategies',
    params: best,
    eval: Object.fromEntries(Object.entries(evals).map(([k, v]) => [k, round(v)])),
  };
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'rps', 'policy.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(JSON.stringify(out, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
