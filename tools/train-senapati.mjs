// Offline self-play training for the Senapati bot weights (games/senapati/bot.js): rank values, the
// belief prior (banner and traps on the back row), and the move-scoring terms. (1+1) evolution
// strategy: a mutated candidate plays the current best in seat-swapped pairs with shared seeds, each
// side seeing only its own view; it replaces the best when it scores clearly better.
// Writes games/senapati/policy.json.
// Usage: node tools/train-senapati.mjs [generations=80] [pairs=20] [minutes=8]
import fs from 'node:fs';
import game from '../games/senapati/index.js';
import { chooseMove, chooseLayout, DEFAULT_W } from '../games/senapati/bot.js';

const OUT = new URL('../games/senapati/policy.json', import.meta.url);
export function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Plays one game; wA plays seat aSeat. Returns +1 / 0 / -1 for A.
export function playGame(wA, wB, aSeat, rng) {
  const ids = ['p0', 'p1'];
  let s = game.setup({ players: ids, options: {}, now: 0 });
  const wOf = (seat) => (seat === aSeat ? wA : wB);
  for (let seat = 0; seat < 2; seat++) s = game.apply(s, ids[seat], { type: 'setup', layout: chooseLayout('hard', rng, wOf(seat)) }, { now: 0 });
  for (let i = 0; i < 600 && s.phase === 'play'; i++) {
    const seat = ids.indexOf(s.turn);
    const m = chooseMove(game.view(s, s.turn), 'hard', rng, wOf(seat));
    s = game.apply(s, s.turn, { type: 'move', from: m.from, to: m.to }, { now: 0 });
  }
  if (!s.winner) return 0;
  return s.winner === ids[aSeat] ? 1 : -1;
}

function mutate(w, sigma, rng) {
  const q = JSON.parse(JSON.stringify(w));
  const j = (v) => +(v * (1 + sigma * (rng() * 2 - 1))).toFixed(3);
  for (const k of Object.keys(q)) {
    if (k === 'v') { q.v = q.v.map((v, i) => (i === 0 || i === 8 || rng() < 0.5 ? v : j(v))); continue; }
    if (rng() < 0.5) continue;
    q[k] = j(q[k]);
    if (k === 'flagCorner' || k === 'strongFront' || k === 'blind') q[k] = Math.min(1, Math.max(0, q[k]));
  }
  return q;
}

function duel(wA, wB, pairs, seed) {
  let s = 0;
  for (let i = 0; i < pairs; i++) for (const aSeat of [0, 1]) s += playGame(wA, wB, aSeat, rngOf(seed * 1000 + i));
  return s / (pairs * 2);
}

if (process.argv[1]?.endsWith('train-senapati.mjs')) {
  const gens = Number(process.argv[2]) || 80, pairs = Number(process.argv[3]) || 20, minutes = Number(process.argv[4]) || 8;
  const t0 = Date.now(), rng = rngOf(31);
  let best = JSON.parse(JSON.stringify(DEFAULT_W)), sigma = 0.35;
  for (let g = 0; g < gens && Date.now() - t0 < minutes * 60000; g++) {
    const cand = mutate(best, sigma, rng);
    const sc = duel(cand, best, pairs, g + 1);
    const ok = sc > 0.08;
    if (ok) best = cand; else sigma = Math.max(0.1, sigma * 0.97);
    console.log(`gen ${g} score ${sc.toFixed(3)} ${ok ? 'accept' : 'keep'} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ w: best, trainedBy: 'tools/train-senapati.mjs' }) + '\n');
  console.log('wrote', OUT.pathname, JSON.stringify(best));
}
