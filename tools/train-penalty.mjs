// Learns the Penalty Shootout bot's policy (games/penalty/policy.json).
//
//   node tools/train-penalty.mjs          train, write policy.json, print win rates
//   node tools/train-penalty.mjs --eval   only evaluate the saved policy
//
// 1. Candidate shots: aim points across the goal x three powers x three curls.
// 2. For each candidate, fly it many times through the engine's own flight with the engine's own
//    shake (games/penalty/physics.js) and judge it against each of the six dives: M[c][z] = goal rate.
// 3. Self-play: regret matching between a kicker (maximise goals) and a keeper (minimise them) on M.
//    The time-averaged strategies converge to an equilibrium of the shootout; those are saved.
// 4. Evaluation: whole matches through the real rules (games/penalty/index.js) between bot levels.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { solveAim, flight, judge, drawShake } from '../games/penalty/physics.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'penalty', 'policy.json');
const ZN = 6;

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

function candidates() {
  const out = [];
  for (const x of [-3.2, -2.6, -1.7, -0.8, 0, 0.8, 1.7, 2.6, 3.2]) {
    for (const y of [0.35, 1.2, 2.0]) {
      for (const power of [0.45, 0.7, 0.9]) {
        for (const curve of [-0.5, 0, 0.5]) out.push([x, y, power, curve]);
      }
    }
  }
  return out;
}

function goalMatrix(cands, samples, seed) {
  const M = [];
  for (let c = 0; c < cands.length; c++) {
    const [x, y, power, curve] = cands[c];
    const base = solveAim(x, y, power);
    const rng = mulberry32(seed + c * 7919);
    const row = new Array(ZN).fill(0);
    for (let s = 0; s < samples; s++) {
      const sh = drawShake(power, curve, rng);
      const f = flight(base.dir + sh.dir, base.lift + sh.lift, power, curve);
      for (let z = 0; z < ZN; z++) if (judge(f, z, curve) === 'goal') row[z] += 1;
    }
    M.push(row.map((v) => Math.round((v / samples) * 1000) / 1000));
  }
  return M;
}

// Regret matching self-play on the zero-sum matrix game (kicker row player maximises M).
function equilibrium(M, iters) {
  const C = M.length;
  const rK = new Float64Array(C), rG = new Float64Array(ZN);
  const sK = new Float64Array(C), sG = new Float64Array(ZN);
  const strat = (r, n) => {
    const p = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) { p[i] = Math.max(0, r[i]); sum += p[i]; }
    for (let i = 0; i < n; i++) p[i] = sum > 0 ? p[i] / sum : 1 / n;
    return p;
  };
  for (let it = 0; it < iters; it++) {
    const pK = strat(rK, C), pG = strat(rG, ZN);
    // values of each pure action against the other's current mix
    const vK = new Float64Array(C);
    for (let c = 0; c < C; c++) { let v = 0; for (let z = 0; z < ZN; z++) v += pG[z] * M[c][z]; vK[c] = v; }
    let cur = 0;
    for (let c = 0; c < C; c++) cur += pK[c] * vK[c];
    const vG = new Float64Array(ZN);
    for (let z = 0; z < ZN; z++) { let v = 0; for (let c = 0; c < C; c++) v += pK[c] * M[c][z]; vG[z] = v; }
    for (let c = 0; c < C; c++) rK[c] = Math.max(0, rK[c] + vK[c] - cur);       // regret matching+
    for (let z = 0; z < ZN; z++) rG[z] = Math.max(0, rG[z] + cur - vG[z]);
    const w = it + 1; // linear averaging
    for (let c = 0; c < C; c++) sK[c] += w * pK[c];
    for (let z = 0; z < ZN; z++) sG[z] += w * pG[z];
  }
  const norm = (s) => { const t = s.reduce((a, b) => a + b, 0); return Array.from(s, (v) => v / t); };
  return { kicker: norm(sK), keeper: norm(sG) };
}

function gameValue(M, kicker, keeper) {
  let v = 0;
  for (let c = 0; c < M.length; c++) for (let z = 0; z < ZN; z++) v += kicker[c] * keeper[z] * M[c][z];
  return v;
}

// Random player for the baseline.
function randomMove(view, id, rng) {
  if (view.phase !== 'choose') return null;
  if (view.kicker === id && !view.chosen.kick) {
    const r2 = (v) => Math.round(v * 100) / 100;
    return { type: 'kick', x: r2(-3.6 + rng() * 7.2), y: r2(0.2 + rng() * 2.1), curve: r2(-1 + rng() * 2), power: r2(rng()) };
  }
  if (view.keeper === id && !view.chosen.dive) return { type: 'dive', zone: Math.floor(rng() * 6) };
  return null;
}

// Whole matches through the real rules. a, b: 'easy' | 'medium' | 'hard' | 'random'.
export async function playMatches(a, b, n, seed = 1) {
  const rules = (await import('../games/penalty/index.js')).default;
  const { botMove } = await import('../games/penalty/bot.js');
  let wa = 0, wb = 0, draws = 0;
  for (let g = 0; g < n; g++) {
    const rng = mulberry32(seed * 1009 + g);
    // swap who kicks first every game
    const ids = g % 2 ? ['B', 'A'] : ['A', 'B'];
    const lvl = { A: a, B: b };
    let s = rules.setup({ players: ids, options: { kicks: 5 }, rng, now: 0 });
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 500) {
      if (s.phase === 'choose') {
        for (const id of rules.actors(s)) {
          const v = rules.view(s, id);
          const m = lvl[id] === 'random' ? randomMove(v, id, rng) : botMove(v, id, lvl[id], rng)?.move;
          if (m && !rules.validate(s, id, m)) s = rules.apply(s, id, m, { rng, now: 0 });
        }
      } else s = rules.onDeadline(s, { rng, now: 0 });
    }
    const r = rules.result(s);
    if (r.draw) draws++; else if (r.winners[0] === 'A') wa++; else wb++;
  }
  return { a, b, n, winA: wa / n, winB: wb / n, draw: draws / n };
}

async function main() {
  const evalOnly = process.argv.includes('--eval');
  if (!evalOnly) {
    const t0 = Date.now();
    const cands = candidates();
    const M = goalMatrix(cands, 160, 4242);
    const eq = equilibrium(M, 40000);
    const v = gameValue(M, eq.kicker, eq.keeper);
    const r4 = (x) => Math.round(x * 10000) / 10000;
    const policy = {
      version: 1,
      note: 'tools/train-penalty.mjs: goal-rate table and regret-matching equilibrium',
      value: r4(v),
      cands,
      M,
      kicker: eq.kicker.map(r4),
      keeper: eq.keeper.map(r4),
      noise: { easy: 0.6, medium: 0.25, hard: 0.05 },
    };
    fs.writeFileSync(OUT, JSON.stringify(policy));
    console.log(`trained in ${((Date.now() - t0) / 1000).toFixed(1)} s; equilibrium goal rate ${(v * 100).toFixed(1)}%`);
    console.log('keeper mix', policy.keeper.map((p) => p.toFixed(3)).join(' '));
    const top = policy.kicker.map((p, c) => [p, c]).filter(([p]) => p > 0.01).sort((x, y) => y[0] - x[0]).slice(0, 10);
    console.log('top shots', top.map(([p, c]) => `${cands[c].join('/')}:${p.toFixed(3)}`).join('  '));
    console.log('policy size', fs.statSync(OUT).size, 'bytes');
  }
  for (const [a, b] of [['hard', 'easy'], ['hard', 'random'], ['hard', 'medium'], ['medium', 'easy']]) {
    const r = await playMatches(a, b, 200, 7);
    console.log(`${a} vs ${b} over 200: win ${(r.winA * 100).toFixed(1)}%, loss ${(r.winB * 100).toFixed(1)}%, draw ${(r.draw * 100).toFixed(1)}%`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
