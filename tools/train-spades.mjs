#!/usr/bin/env node
/**
 * Fits the Spades bot's bidding by self-play and writes games/spades/policy.json: a ridge least
 * squares estimate of tricks from hand features, then the rounding offset and the nil risk limit
 * with the best team score difference for a test team against a team on the current values.
 * Usage: node tools/train-spades.mjs [--hands 4000] [--evals 1500] [--seed 9]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/spades/index.js';
import { botMove, features, setModel, getModel, FEATURES } from '../games/spades/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = { hands: 4000, evals: 1500, seed: 9 };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k in args) args[k] = Number(process.argv[i + 1]);
}
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = ['a', 'b', 'c', 'd'];

// One hand with medium bots; `modelFor(seat)` sets the bidding values before that seat bids.
function playHand(rng, modelFor) {
  let s = rules.setup({ players: P, options: {}, rng, now: 0 });
  const feats = P.map(id => features(s.hands[id]));
  while (s.phase !== 'roundEnd') {
    if (s.phase === 'trick') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    if (s.phase === 'bid' && modelFor) setModel(modelFor(P.indexOf(id)));
    s = rules.apply(s, id, botMove(rules.view(s, id), id, 'medium', rng).move, { rng, now: 0 });
  }
  return { s, feats };
}

const F = FEATURES.length;
function ridge(rows, lambda = 1) {
  const A = Array.from({ length: F }, () => new Array(F).fill(0));
  const b = new Array(F).fill(0);
  for (const { f, won } of rows) for (let i = 0; i < F; i++) { b[i] += f[i] * won; for (let j = 0; j < F; j++) A[i][j] += f[i] * f[j]; }
  for (let i = 1; i < F; i++) A[i][i] += lambda;
  for (let c = 0; c < F; c++) {
    let p = c; for (let r = c + 1; r < F; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < F; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < F; j++) A[r][j] -= k * A[c][j]; b[r] -= k * b[c]; }
  }
  return b.map((v, i) => v / A[i][i]);
}

const rng = makeRng(args.seed);
for (let it = 0; it < 3; it++) {
  const rows = [];
  for (let h = 0; h < args.hands; h++) {
    const { s, feats } = playHand(rng);
    P.forEach((id, i) => { if (s.bids[id] > 0) rows.push({ f: feats[i], won: s.won[id] }); });
  }
  const weights = ridge(rows).map(x => Math.round(x * 1e4) / 1e4);
  setModel({ weights });
  const mse = rows.reduce((a, r) => a + (r.f.reduce((x, v, i) => x + v * weights[i], 0) - r.won) ** 2, 0) / rows.length;
  console.log(`fit ${it + 1}: rows ${rows.length}, trick MSE ${mse.toFixed(3)}`);
}

function diff(test, base) {
  let d = 0;
  for (let h = 0; h < args.evals; h++) {
    const team = h % 2;
    const { s } = playHand(makeRng(args.seed * 7919 + (h >> 1)), seat => (seat % 2 === team ? test : base));
    const t = s.history[0].teams;
    // Bags cost more than their one point because every tenth one loses 100.
    const val = x => x.points - (x.won > x.contract ? (x.won - x.contract) * 8 : 0);
    d += val(t[team]) - val(t[1 - team]);
  }
  return d / args.evals;
}

for (const [key, values] of [['offset', [-1.1, -0.8, -0.6, -0.4, -0.2, 0, 0.2]], ['nilMax', [-1, 0.15, 0.35, 0.6, 0.9, 1.3]], ['offset', [-0.9, -0.7, -0.5, -0.3, -0.1]]]) {
  const base = getModel();
  let best = { v: base[key], d: diff(base, base) };
  for (const v of values) {
    const d = diff({ ...base, [key]: v }, base);
    console.log(`${key} ${v}: ${d.toFixed(2)}`);
    if (d > best.d + 0.5) best = { v, d };
  }
  setModel({ ...base, [key]: best.v });
  console.log(`${key} = ${best.v}`);
}

const m = getModel();
fs.writeFileSync(path.join(here, '..', 'games', 'spades', 'policy.json'), JSON.stringify({ version: 1, trainedBy: 'tools/train-spades.mjs', features: FEATURES, ...m }, null, 1) + '\n');
console.log('wrote policy', m);
