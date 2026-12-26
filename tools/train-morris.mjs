// Offline self-play training for the Nine Men's Morris evaluation weights (8 features, see
// games/morris/bot.js). (1+1) evolution strategy: a mutated candidate plays the current best in
// pairs of games with swapped colours and shared random openings; it replaces the best when it
// scores clearly better. Writes games/morris/policy.json.
// Usage: node tools/train-morris.mjs [generations=60] [pairs=12] [minutes=8]
import fs from 'node:fs';
import { legalActions, playAction, loser, PIECES } from '../games/morris/index.js';
import { search, DEFAULT_W } from '../games/morris/bot.js';

const OUT = new URL('../games/morris/policy.json', import.meta.url);
export function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const startPos = (flying = true) => ({ b: Array(24).fill(0), hand: [0, PIECES, PIECES], side: 1, pending: false, flying });
const key = (p) => p.b.join('') + p.side + (p.pending ? 'r' : '');

// Plays one game. choose(side, pos) -> action. Returns 1 / 2 for the winner, 0 for a draw.
export function playGame(choose, rng, opening = 4, maxPlies = 220) {
  let p = startPos();
  const seen = new Map();
  let quiet = 0;
  for (let ply = 0; ply < maxPlies; ply++) {
    const lost = loser(p);
    if (lost) return 3 - lost;
    const acts = legalActions(p);
    const a = ply < opening ? acts[Math.floor(rng() * acts.length)] : choose(p.side, p);
    const moving = p.hand[p.side] === 0 && !p.pending;
    const removing = p.pending;
    p = playAction(p, a);
    quiet = removing ? 0 : moving ? quiet + 1 : quiet;
    if (quiet >= 50) return 0;
    if (!p.pending) { const k = key(p); const n = (seen.get(k) || 0) + 1; seen.set(k, n); if (n >= 3) return 0; }
  }
  return 0;
}

const searcher = (w, depth, budget) => (side, pos) => search(pos, depth, budget, w).action;

// Score of A against B over `pairs` colour-swapped game pairs (+1 win, 0 draw, -1 loss per game).
function duel(wA, wB, pairs, seed, depth = 3, budget = 1500) {
  let s = 0;
  for (let i = 0; i < pairs; i++) {
    for (const aSide of [1, 2]) {
      const rng = rngOf(seed * 1000 + i);
      const A = searcher(wA, depth, budget), B = searcher(wB, depth, budget);
      const r = playGame((side, pos) => (side === aSide ? A : B)(side, pos), rng);
      s += r === 0 ? 0 : r === aSide ? 1 : -1;
    }
  }
  return s / (pairs * 2);
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('train-morris.mjs')) {
  const gens = Number(process.argv[2]) || 60;
  const pairs = Number(process.argv[3]) || 12;
  const minutes = Number(process.argv[4]) || 8;
  const t0 = Date.now();
  const rng = rngOf(2024);
  let best = DEFAULT_W.slice();
  let sigma = 0.35;
  for (let g = 0; g < gens && Date.now() - t0 < minutes * 60000; g++) {
    const cand = best.map((v, i) => (i === 0 ? v : +(v + v * sigma * (rng() * 2 - 1) + (rng() - 0.5) * 0.4).toFixed(3)));
    const sc = duel(cand, best, pairs, g + 1);
    const ok = sc > 0.08;
    if (ok) best = cand; else sigma = Math.max(0.1, sigma * 0.97);
    console.log(`gen ${g} score ${sc.toFixed(3)} ${ok ? 'accept' : 'keep'} ${JSON.stringify(best)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ w: best, trainedBy: 'tools/train-morris.mjs', note: 'pieces,hand,mills,twos,mobility,blocked,double,fly' }) + '\n');
  console.log('wrote', OUT.pathname);
}
