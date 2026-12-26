#!/usr/bin/env node
/**
 * train-rummy.mjs
 * Tunes the Rummy bot's six hand-evaluation weights by self-play and writes games/rummy/policy.json.
 *
 * Hill climbing with paired seeds: each iteration perturbs the current weights, plays the
 * candidate against the incumbent over the same deals with seats swapped (2 and 3 player tables),
 * and keeps the candidate when it concedes fewer points per deal on average. Step sizes shrink
 * after rejections. Points are play-money penalty points only.
 *
 * Usage: node tools/train-rummy.mjs [--iters 24] [--deals 60] [--seed 7] [--out path]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/rummy/index.js';
import { botMove, setWeights, DEFAULT_WEIGHTS, PARAMS } from '../games/rummy/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = { iters: 24, deals: 60, seed: 7, out: path.join(here, '..', 'games', 'rummy', 'policy.json') };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k in args) args[k] = k === 'out' ? process.argv[i + 1] : Number(process.argv[i + 1]);
}
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// One deal; seatW[i] are the weights for seat i (all hard play). Returns points per seat.
export function playDeal(seatW, seed, difficulty = 'hard') {
  const P = seatW.map((_, i) => `p${i}`);
  const rng = makeRng(seed);
  let s = rules.setup({ players: P, options: { variant: 'points' }, rng, now: 0 });
  let n = 0;
  while (s.phase === 'play' && n < 1500) {
    const id = s.turn;
    setWeights(seatW[P.indexOf(id)]);
    const b = botMove(rules.view(s, id), id, difficulty, rng);
    s = rules.apply(s, id, b.move, { rng, now: n });
    n++;
  }
  return P.map((p) => s.dealPoints[p]);
}

// Mean points per deal of `cand` minus `base` over paired deals (negative = candidate better).
function compare(cand, base, deals, seed0) {
  let diff = 0, cnt = 0;
  for (let d = 0; d < deals; d++) {
    const seed = seed0 + d * 7919;
    const three = d % 3 === 2;
    const tables = three
      ? [[cand, base, base], [base, cand, base], [base, base, cand]]
      : [[cand, base], [base, cand]];
    for (const t of tables) {
      const pts = playDeal(t, seed);
      const ci = t.indexOf(cand);
      const others = pts.filter((_, i) => i !== ci);
      diff += pts[ci] - others.reduce((a, b) => a + b, 0) / others.length;
      cnt++;
    }
  }
  return diff / cnt;
}

const SCALE = { noPure: 6, noSeq: 4, near: 1.5, danger: 2, takeGain: 2, dropAt: 10 };
const clampW = (w) => ({
  noPure: Math.max(0, w.noPure), noSeq: Math.max(0, w.noSeq), near: Math.max(0, w.near),
  danger: Math.max(0, w.danger), takeGain: w.takeGain, dropAt: Math.max(95, Math.min(160, w.dropAt)),
});
const round = (w) => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 100) / 100]));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rng = makeRng(args.seed);
  let best = { ...DEFAULT_WEIGHTS };
  let step = 1;
  const t0 = Date.now();
  for (let it = 0; it < args.iters; it++) {
    const cand = { ...best };
    // Perturb two random weights.
    for (let k = 0; k < 2; k++) {
      const p = PARAMS[Math.floor(rng() * PARAMS.length)];
      cand[p] += (rng() < 0.5 ? -1 : 1) * SCALE[p] * step * (0.5 + rng());
    }
    const c = clampW(cand);
    const d = compare(c, best, args.deals, 1000 + it * 100003);
    const keep = d < -0.4;
    console.log(`iter ${it + 1}: ${JSON.stringify(round(c))} diff ${d.toFixed(2)} ${keep ? 'kept' : 'rejected'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    if (keep) best = c; else step = Math.max(0.3, step * 0.92);
  }
  // Final check against the hand-set defaults on fresh deals.
  const vsDefault = compare(best, { ...DEFAULT_WEIGHTS }, args.deals * 2, 99991);
  console.log(`final vs defaults: ${vsDefault.toFixed(2)} points per deal`);
  const out = { version: 1, trainedDeals: args.iters * args.deals, vsDefault: Math.round(vsDefault * 100) / 100, weights: round(best) };
  fs.writeFileSync(args.out, JSON.stringify(out, null, 1) + '\n');
  console.log(`wrote ${args.out}`);
}
