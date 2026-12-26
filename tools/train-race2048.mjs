// Tunes the Number Merge Race heuristic weights by self-play with the cross-entropy method.
//
// Fitness of a weight vector = mean of log2(score+1)-style progress over seeded games played with
// a depth-1 search (fast); the final vector is then evaluated with the real hard bot (depth 2) and
// compared to the untrained default weights. Results are written into games/race2048/policy.json.
//
//   node tools/train-race2048.mjs           train and write policy.json
//   node tools/train-race2048.mjs --eval    report numbers for the current policy.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { slide, spawn, canMove } from '../games/race2048/index.js';
import { chooseDir, DEFAULT_WEIGHTS } from '../games/race2048/bot.js';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'race2048', 'policy.json');

export function playGame(w, depth, seed, maxMoves, target = 1024) {
  let grid = new Array(16).fill(0);
  let rs = seed | 0;
  [grid, rs] = spawn(grid, rs);
  [grid, rs] = spawn(grid, rs);
  let score = 0;
  let moves = 0;
  let bestTile = 0;
  while (moves < maxMoves && canMove(grid)) {
    const dir = chooseDir(grid, w, depth);
    if (!dir) break;
    const r = slide(grid, dir);
    score += r.score;
    [grid, rs] = spawn(r.grid, rs);
    moves++;
    bestTile = Math.max(bestTile, ...grid);
    if (bestTile >= target) break;
  }
  return { score, moves, best: bestTile, reached: bestTile >= target };
}

function fitness(w, seeds) {
  let sum = 0;
  for (const s of seeds) {
    const g = playGame(w, 1, s, 400);
    sum += g.score + g.best;
  }
  return sum / seeds.length;
}

function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

export function evaluate(w, depth, n = 20, seed0 = 7000) {
  let reached = 0;
  let sc = 0;
  for (let i = 0; i < n; i++) {
    const g = playGame(w, depth, seed0 + i * 7919, 2500);
    if (g.reached) reached++;
    sc += g.score;
  }
  return { reach1024: reached / n, meanScore: Math.round(sc / n), games: n };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--eval')) {
    const p = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    console.log('default', evaluate(DEFAULT_WEIGHTS, 2), '\ntrained', evaluate(p.w, 2));
  } else {
    const r = lcg(12345);
    let mu = DEFAULT_WEIGHTS.slice();
    let sd = mu.map((m) => Math.max(0.6, Math.abs(m)));
    const POP = 24;
    const ELITE = 5;
    for (let it = 0; it < 10; it++) {
      const seeds = Array.from({ length: 8 }, (_, i) => 100 + it * 31 + i * 17);
      const pop = Array.from({ length: POP }, (_, k) => (k === 0 ? mu.slice() : mu.map((m, i) => m + sd[i] * gauss(r))));
      const scored = pop.map((w) => ({ w, f: fitness(w, seeds) })).sort((a, b) => b.f - a.f);
      const el = scored.slice(0, ELITE).map((x) => x.w);
      mu = mu.map((_, i) => el.reduce((a, w) => a + w[i], 0) / ELITE);
      sd = sd.map((_, i) => Math.max(0.05, Math.sqrt(el.reduce((a, w) => a + (w[i] - mu[i]) ** 2, 0) / ELITE)));
      console.log('iter', it, 'best fitness', Math.round(scored[0].f), 'mu', mu.map((x) => +x.toFixed(2)).join(' '));
    }
    const w = mu.map((x) => +x.toFixed(3));
    const base = evaluate(DEFAULT_WEIGHTS, 2);
    const trained = evaluate(w, 2);
    // Keep whichever vector is better on the held-out games.
    const keep = trained.reach1024 >= base.reach1024 ? w : DEFAULT_WEIGHTS;
    fs.writeFileSync(OUT, JSON.stringify({ w: keep, eval: { default: base, trained, kept: keep === w ? 'trained' : 'default' } }, null, 1) + '\n');
    console.log('default', base, 'trained', trained);
  }
}
