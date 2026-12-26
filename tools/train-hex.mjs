// Offline self-play tuning for the Hex MCTS bot (games/hex/bot.js). (1+1) evolution strategy over
// the search parameters (exploration, RAVE weight, prior strengths, bridge saving in playouts): a
// mutated candidate plays the current best in colour-swapped pairs on 9x9 from random openings at a
// fixed playout budget, and replaces it when it scores clearly better. Writes games/hex/policy.json.
// Usage: node tools/train-hex.mjs [generations=40] [pairs=6] [minutes=8] [playouts=500]
import fs from 'node:fs';
import { connected, RED, BLUE } from '../games/hex/index.js';
import { mcts, DEFAULT_P } from '../games/hex/bot.js';

const OUT = new URL('../games/hex/policy.json', import.meta.url);
export function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// One game; pRed / pBlue are parameter sets. Returns RED or BLUE.
export function playGame(pRed, pBlue, rng, n = 9, playouts = 500, opening = 2) {
  const b = new Int8Array(n * n);
  let side = RED, last = -1;
  for (let ply = 0; ; ply++) {
    let cell;
    if (ply < opening) { const e = []; for (let i = 0; i < n * n; i++) if (!b[i]) e.push(i); cell = e[Math.floor(rng() * e.length)]; }
    else cell = mcts(b, n, side, last, rng, { playouts, ms: 1e9 }, side === RED ? pRed : pBlue).cell;
    b[cell] = side; last = cell;
    if (connected(b, n, side)) return side;
    side = 3 - side;
  }
}

const KEYS = ['c', 'raveK', 'priorN', 'center', 'adjOwn', 'adjOpp', 'bridge', 'reply', 'edge', 'bridgeP'];
const LIMIT = { bridgeP: [0, 1], c: [0.02, 1.5], raveK: [10, 5000], priorN: [0, 40] };

function mutate(p, sigma, rng) {
  const q = { ...p };
  for (const k of KEYS) {
    if (rng() < 0.5) continue;
    let v = q[k] * (1 + sigma * (rng() * 2 - 1)) + (rng() - 0.5) * 0.04;
    const [lo, hi] = LIMIT[k] || [-1, 1];
    q[k] = +Math.min(hi, Math.max(lo, v)).toFixed(4);
  }
  return q;
}

function duel(pA, pB, pairs, seed, playouts) {
  let s = 0;
  for (let i = 0; i < pairs; i++) for (const aRed of [true, false]) {
    const w = playGame(aRed ? pA : pB, aRed ? pB : pA, rngOf(seed * 1000 + i), 9, playouts);
    s += (w === RED) === aRed ? 1 : -1;
  }
  return s / (pairs * 2);
}

if (process.argv[1]?.endsWith('train-hex.mjs')) {
  const gens = Number(process.argv[2]) || 40, pairs = Number(process.argv[3]) || 6, minutes = Number(process.argv[4]) || 8, playouts = Number(process.argv[5]) || 500;
  const t0 = Date.now(), rng = rngOf(99);
  let best = { ...DEFAULT_P }, sigma = 0.4;
  for (let g = 0; g < gens && Date.now() - t0 < minutes * 60000; g++) {
    const cand = mutate(best, sigma, rng);
    const sc = duel(cand, best, pairs, g + 1, playouts);
    const ok = sc > 0.1;
    if (ok) best = cand; else sigma = Math.max(0.1, sigma * 0.97);
    console.log(`gen ${g} score ${sc.toFixed(3)} ${ok ? 'accept' : 'keep'} ${JSON.stringify(best)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ p: best, trainedBy: 'tools/train-hex.mjs' }) + '\n');
  console.log('wrote', OUT.pathname);
}
