// Tunes the hard runner bot's policy (games/<id>/policy.json) by cross-entropy-method self-play on
// the real simulation: jump/slide timing lead, how far ahead it plans lanes and how much it goes for
// coins. Score = metres + 2 x coins over fixed seeds, 3 minute cap per run. Under a minute.
//
//   node tools/train-runner.mjs galirunner
//   node tools/train-runner.mjs pahadidash
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { playRun, DEFAULT_POLICY } from '../games/runner/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RANGES = { jumpLead: [4, 14], slideLead: [2, 14], look: [16, 60], coinW: [0, 1.2] };
const KEYS = Object.keys(RANGES);

function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }
const clamp = (k, v) => Math.min(RANGES[k][1], Math.max(RANGES[k][0], v));
const round = (k, v) => (k === 'coinW' ? Math.round(v * 100) / 100 : Math.round(v));

export function score(cfg, policy, seeds, maxTicks = 3 * 3600) {
  let sum = 0;
  for (let i = 0; i < seeds.length; i++) {
    const r = playRun(cfg, seeds[i], 'hard', { botKey: i + 1, maxTicks, policy });
    sum += r.m + 2 * r.c;
  }
  return sum / seeds.length;
}

export async function train(id, { iters = 8, pop = 16, elite = 4, nSeeds = 16, log = console.log } = {}) {
  const cfg = (await import(pathToFileURL(path.join(HERE, '..', 'games', id, 'config.js')).href)).default;
  const r = rng(12345);
  const seeds = Array.from({ length: nSeeds }, (_, i) => (i + 1) * 2654435761 >>> 0);
  let mean = { ...DEFAULT_POLICY };
  let sd = Object.fromEntries(KEYS.map((k) => [k, (RANGES[k][1] - RANGES[k][0]) / 4]));
  let best = { p: { ...mean }, s: score(cfg, mean, seeds) };
  log(`${id} start ${best.s.toFixed(0)}`);
  for (let it = 0; it < iters; it++) {
    const cands = [];
    for (let i = 0; i < pop; i++) {
      const p = {};
      for (const k of KEYS) p[k] = round(k, clamp(k, mean[k] + sd[k] * gauss(r)));
      cands.push({ p, s: score(cfg, p, seeds) });
    }
    cands.sort((a, b) => b.s - a.s);
    const top = cands.slice(0, elite);
    for (const k of KEYS) {
      const m = top.reduce((a, c) => a + c.p[k], 0) / elite;
      const v = top.reduce((a, c) => a + (c.p[k] - m) ** 2, 0) / elite;
      mean[k] = m;
      sd[k] = Math.max(Math.sqrt(v), (RANGES[k][1] - RANGES[k][0]) / 40);
    }
    if (top[0].s > best.s) best = top[0];
    log(`${id} iter ${it + 1}: best ${top[0].s.toFixed(0)} overall ${best.s.toFixed(0)} ${JSON.stringify(best.p)}`);
  }
  return best;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['galirunner', 'pahadidash'];
  for (const id of ids) {
    const t0 = Date.now();
    const best = await train(id);
    const out = path.join(HERE, '..', 'games', id, 'policy.json');
    fs.writeFileSync(out, JSON.stringify(best.p) + '\n');
    console.log(`${id}: wrote ${out} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
}
