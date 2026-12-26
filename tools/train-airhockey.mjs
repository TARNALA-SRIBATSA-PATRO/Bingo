// Offline self-play training for the Air Hockey bots.
//
//   node tools/train-airhockey.mjs [generations] [population]
//
// 1. Live play: the hard bot's shape (defence depth, how fast a puck must be to make it defend,
//    how hard it strikes, how far it leads the puck) is tuned with the cross-entropy method: each
//    sample plays seeded headless matches (games/airhockey/live.js) against the current mean, and
//    the best quarter by goal difference sets the next mean.
// 2. Shootout: the payoff of every (shot, keeper spot) pair is measured with the real kick physics
//    and hard-level aim errors, then regret matching (self-play of the two roles) converges to the
//    mixed strategies the bot samples from, so it cannot be read.
// Writes games/airhockey/policy.json with win rates over 200 matches (hard vs easy, hard vs random).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..', 'games', 'airhockey');
const OUT = path.join(GAME_DIR, 'policy.json');
const KEYS = ['defY', 'attackV', 'strike', 'lead'];
const LIMITS = { defY: [0.1, 0.4], attackV: [0.2, 3], strike: [0.2, 0.8], lead: [0, 0.2] };

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const imp = (f) => import(pathToFileURL(path.join(GAME_DIR, f)).href);

// A 'random' live opponent: drifts its mallet to random spots of its half.
function randomPlay(L, P, B, cfgA, seed, maxSteps) {
  const rng = mulberry(seed);
  let world = P.newWorld(seed % 2);
  const mem = { seed };
  const idle = {};
  const score = [0, 0];
  let tgt = [0.5, 0.3];
  for (let s = 0; s < maxSteps && score[0] < 5 && score[1] < 5; s++) {
    if (s % 60 === 0) tgt = [rng(), rng() * P.H / 2];
    const a = B.aiTarget(world, 0, cfgA.level, mem, cfgA.shape);
    const ev = P.step(world, [a.target, tgt], [a.speed, P.MALLET_MAX * 0.5]);
    if (ev.goal >= 0) { score[1 - ev.goal]++; world = P.newWorld(ev.goal); continue; }
    const again = L.idleCheck(world, idle);
    if (again >= 0) world = P.newWorld(again);
  }
  return { winner: score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1, score };
}

if (!isMainThread) {
  const L = await imp('live.js'), P = await imp('physics.js'), B = await imp('bot.js');
  parentPort.on('message', (m) => {
    let out;
    if (m.random) out = randomPlay(L, P, B, m.cfg[0], m.seed, m.maxSteps);
    else {
      // seat-swap fairness: odd seeds swap who sits where
      const flip = m.seed % 2 === 1;
      const r = L.playLive(flip ? [m.cfg[1], m.cfg[0]] : m.cfg, { seed: m.seed, maxSteps: m.maxSteps });
      out = flip ? { winner: r.winner < 0 ? -1 : 1 - r.winner, score: [r.score[1], r.score[0]] } : r;
    }
    parentPort.postMessage({ id: m.id, out });
  });
} else {
  const GENS = Number(process.argv[2]) || 6;
  const POP = Number(process.argv[3]) || 12;
  const GAMES = 8;
  const threads = Math.max(1, Math.min(8, os.cpus().length - 1));
  const workers = Array.from({ length: threads }, () => new Worker(fileURLToPath(import.meta.url)));
  const pending = new Map();
  let nextId = 0, rr = 0;
  for (const w of workers) w.on('message', (m) => { pending.get(m.id)(m.out); pending.delete(m.id); });
  const call = (msg) => new Promise((res) => { const id = nextId++; pending.set(id, res); workers[rr++ % threads].postMessage({ ...msg, id }); });
  const B = await imp('bot.js'), P = await imp('physics.js');
  const rng = mulberry(4242);
  const gauss = () => { const u = Math.max(1e-9, rng()), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const t0 = Date.now();

  // ---- 1. live shape (CEM) ----
  let mean = { ...B.DEFAULT_SHAPE };
  const sd = { defY: 0.06, attackV: 0.5, strike: 0.12, lead: 0.04 };
  const fix = (w) => Object.fromEntries(KEYS.map((k) => [k, Math.round(Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], w[k])) * 1000) / 1000]));
  for (let g = 0; g < GENS; g++) {
    const pop = Array.from({ length: POP }, () => fix(Object.fromEntries(KEYS.map((k) => [k, mean[k] + sd[k] * gauss()]))));
    const fit = await Promise.all(pop.map(async (w, i) => {
      const res = await Promise.all(Array.from({ length: GAMES }, (_, k) => call({ seed: 1000 * g + 17 * i + k, maxSteps: 240 * 90, cfg: [{ level: 'hard', shape: w }, { level: 'hard', shape: mean }] })));
      return res.reduce((a, r) => a + r.score[0] - r.score[1], 0);
    }));
    const elite = pop.map((w, i) => ({ w, f: fit[i] })).sort((a, b) => b.f - a.f).slice(0, Math.max(2, POP >> 2));
    for (const k of KEYS) {
      const vals = elite.map((e) => e.w[k]);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      mean[k] = m;
      sd[k] = Math.max(sd[k] * 0.3, Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length));
    }
    mean = fix(mean);
    console.log(`live gen ${g + 1}/${GENS}: best +${elite[0].f}, mean ${JSON.stringify(mean)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }

  // ---- 2. shootout mixes (regret matching) ----
  const shots = [];
  for (const x of [0.25, 0.4, 0.5, 0.6, 0.75]) for (const tx of [0.35, 0.37, 0.4, 0.45, 0.5, 0.55, 0.6, 0.63, 0.65]) shots.push({ x, tx });
  const guards = [];
  for (let gx = 0.34; gx <= 0.661; gx += 0.04) guards.push(Math.round(gx * 100) / 100);
  const nrng = mulberry(77);
  const pay = shots.map((s) => guards.map((gx) => {
    let goals = 0;
    for (let k = 0; k < 8; k++) {
      const noise = ((nrng() + nrng() + nrng() - 1.5) / 1.5) * 0.5;
      if (P.kick(s.x, B.aimAngle(s.x, s.tx) + noise, 0.85, gx).goal) goals++;
    }
    return goals / 8;
  }));
  const rS = new Array(shots.length).fill(0), rG = new Array(guards.length).fill(0);
  const sumS = new Array(shots.length).fill(0), sumG = new Array(guards.length).fill(0);
  const strat = (r) => { const pos = r.map((v) => Math.max(0, v)); const t = pos.reduce((a, b) => a + b, 0); return t > 0 ? pos.map((v) => v / t) : r.map(() => 1 / r.length); };
  for (let it = 0; it < 20000; it++) {
    const ps = strat(rS), pg = strat(rG);
    const uS = shots.map((_, i) => guards.reduce((a, _, j) => a + pg[j] * pay[i][j], 0));
    const uG = guards.map((_, j) => shots.reduce((a, _, i) => a + ps[i] * (1 - pay[i][j]), 0));
    const vS = ps.reduce((a, p, i) => a + p * uS[i], 0), vG = pg.reduce((a, p, j) => a + p * uG[j], 0);
    for (let i = 0; i < shots.length; i++) { rS[i] += uS[i] - vS; sumS[i] += ps[i]; }
    for (let j = 0; j < guards.length; j++) { rG[j] += uG[j] - vG; sumG[j] += pg[j]; }
  }
  const tS = sumS.reduce((a, b) => a + b, 0), tG = sumG.reduce((a, b) => a + b, 0);
  const shotMix = shots.map((s, i) => ({ ...s, p: Math.round(sumS[i] / tS * 1000) / 1000 })).filter((s) => s.p >= 0.02);
  const guardMix = guards.map((x, j) => ({ x, p: Math.round(sumG[j] / tG * 1000) / 1000 })).filter((g) => g.p >= 0.02);
  const value = shotMix.reduce((a, s) => a + s.p * guardMix.reduce((b, g) => b + g.p * pay[shots.findIndex((q) => q.x === s.x && q.tx === s.tx)][guards.indexOf(g.x)], 0), 0) / (shotMix.reduce((a, s) => a + s.p, 0) * guardMix.reduce((a, g) => a + g.p, 0));
  console.log(`shootout: ${shotMix.length} shots, ${guardMix.length} keeper spots in the mix, goal rate at equilibrium ${value.toFixed(2)}`);

  // ---- evaluation: 200 live matches each ----
  const N = 200;
  const ev = async (cfg, random, base) => {
    const res = await Promise.all(Array.from({ length: N }, (_, k) => call({ seed: base + k, maxSteps: 240 * 300, cfg, random })));
    return { wins: res.filter((r) => r.winner === 0).length, draws: res.filter((r) => r.winner === -1).length, games: N };
  };
  const hardCfg = { level: 'hard', shape: mean };
  const hardVsEasy = await ev([hardCfg, { level: 'easy' }], false, 50000);
  const hardVsRandom = await ev([hardCfg], true, 60000);
  const learnedVsDefault = await ev([hardCfg, { level: 'hard', shape: B.DEFAULT_SHAPE }], false, 70000);
  const policy = {
    version: 1,
    method: 'live: cross-entropy self-play; shootout: regret matching self-play',
    live: { shape: mean },
    shootout: { shots: shotMix, guards: guardMix, goalRate: Math.round(value * 1000) / 1000 },
    eval: { hardVsEasy, hardVsRandom, learnedVsDefault },
  };
  fs.writeFileSync(OUT, JSON.stringify(policy, null, 1) + '\n');
  console.log(JSON.stringify(policy.eval), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const w of workers) w.terminate();
}
