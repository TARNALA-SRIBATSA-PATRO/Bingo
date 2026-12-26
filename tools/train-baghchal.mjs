// Offline self-play training for the Bagh-Chal evaluation weights (8 features, see
// games/baghchal/bot.js). (1+1) evolution strategy: a mutated candidate plays the current best in
// pairs of games with swapped sides (tigers and goats) and shared random openings, on both boards;
// it replaces the best when it scores clearly better. Writes games/baghchal/policy.json.
// Usage: node tools/train-baghchal.mjs [generations=60] [pairs=8] [minutes=8]
import fs from 'node:fs';
import { GEO, legalActions, playAction, decided, GOAT, TIGER } from '../games/baghchal/index.js';
import { search, DEFAULT_W } from '../games/baghchal/bot.js';

const OUT = new URL('../games/baghchal/policy.json', import.meta.url);
export function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function startPos(v = 'baghchal', target = 5) {
  const g = GEO[v];
  const b = Array(g.n).fill(0);
  for (const t of g.tigers) b[t] = TIGER;
  return { v, b, hand: g.goats, cap: 0, side: GOAT, target };
}

// Plays one game. choose(side, pos) -> action. Returns 'tigers', 'goats' or 'draw'.
export function playGame(choose, rng, { v = 'baghchal', opening = 2, maxPlies = 260 } = {}) {
  let p = startPos(v);
  const seen = new Map();
  let quiet = 0;
  for (let ply = 0; ply < maxPlies; ply++) {
    const d = decided(p);
    if (d) return d;
    const acts = legalActions(p);
    const a = ply < opening ? acts[Math.floor(rng() * acts.length)] : choose(p.side, p);
    const placing = p.hand > 0;
    p = playAction(p, a);
    if (!placing) quiet = a.length > 2 ? 0 : quiet + 1;
    if (quiet >= 100) return 'draw';
    const k = p.b.join('') + p.side + p.hand;
    const n = (seen.get(k) || 0) + 1; seen.set(k, n);
    if (n >= 3) return 'draw';
  }
  return 'draw';
}

const searcher = (w, depth, budget) => (side, pos) => search(pos, depth, budget, w).action;

// Score of A against B: A plays tigers once and goats once per pair, on alternating boards.
function duel(wA, wB, pairs, seed, depth = 3, budget = 1500) {
  let s = 0;
  for (let i = 0; i < pairs; i++) {
    const v = i % 3 === 2 ? 'aadu' : 'baghchal';
    for (const aSide of [GOAT, TIGER]) {
      const rng = rngOf(seed * 1000 + i);
      const A = searcher(wA, depth, budget), B = searcher(wB, depth, budget);
      const r = playGame((side, pos) => (side === aSide ? A : B)(side, pos), rng, { v });
      const aWon = (r === 'tigers' && aSide === TIGER) || (r === 'goats' && aSide === GOAT);
      s += r === 'draw' ? 0 : aWon ? 1 : -1;
    }
  }
  return s / (pairs * 2);
}

if (process.argv[1]?.endsWith('train-baghchal.mjs')) {
  const gens = Number(process.argv[2]) || 60;
  const pairs = Number(process.argv[3]) || 8;
  const minutes = Number(process.argv[4]) || 8;
  const t0 = Date.now();
  const rng = rngOf(4242);
  let best = DEFAULT_W.slice();
  let sigma = 0.35;
  for (let g = 0; g < gens && Date.now() - t0 < minutes * 60000; g++) {
    const cand = best.map((v, i) => (i === 0 ? v : +(v + v * sigma * (rng() * 2 - 1) + (rng() - 0.5) * 0.4).toFixed(3)));
    const sc = duel(cand, best, pairs, g + 1);
    const ok = sc > 0.06;
    if (ok) best = cand; else sigma = Math.max(0.1, sigma * 0.97);
    console.log(`gen ${g} score ${sc.toFixed(3)} ${ok ? 'accept' : 'keep'} ${JSON.stringify(best)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ w: best, trainedBy: 'tools/train-baghchal.mjs', note: 'captured,mobility,threats,trapped,edgeGoats,freeAround,hand,openGoats' }) + '\n');
  console.log('wrote', OUT.pathname);
}
