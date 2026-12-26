// Calibrates the Sudoku Duel bot (games/sudoku/policy.json). Not reinforcement learning: it fits
// the per-difficulty speed multiplier so a bot's expected solve time on a medium classic puzzle
// hits the target (easy 9 min, medium 6 min, hard 4 min) given the per-technique step costs.
// Usage: node tools/train-sudoku.mjs [puzzles=60]
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { generate, geometry, nextStep, TECH_NAMES } from '../games/sudoku/solver.js';

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, '..', 'games', 'sudoku', 'policy.json');
const policy = JSON.parse(readFileSync(file, 'utf8'));
const N = Number(process.argv[2]) || 60;
const TARGET_MIN = { easy: 9, medium: 6, hard: 4 };

let seed = 20240607;
const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const g = geometry('classic');
const counts = { naked: 0, hidden: 0, pair: 0, pointing: 0, guess: 0 };
let baseMs = 0;
for (let p = 0; p < N; p += 1) {
  const { givens } = generate('classic', 'medium', rng);
  const grid = givens.slice();
  for (;;) {
    const s = nextStep(g, grid);
    if (!s) break;
    const name = TECH_NAMES[s.tech];
    counts[name] += 1;
    baseMs += policy.cost[name];
    grid[s.idx] = s.d;
  }
}
baseMs /= N;
for (const k of Object.keys(counts)) counts[k] = +(counts[k] / N).toFixed(1);
const speed = {};
for (const d of Object.keys(TARGET_MIN)) {
  // A slip costs a second of delay and one wasted step on average.
  const overhead = 1 + policy.slip[d];
  speed[d] = +((TARGET_MIN[d] * 60000) / (baseMs * overhead)).toFixed(3);
}
policy.speed = speed;
policy.fit = { puzzles: N, stepsPerPuzzle: counts, baseMsAtSpeed1: Math.round(baseMs), targetMinutes: TARGET_MIN };
writeFileSync(file, JSON.stringify(policy));
console.log('steps per medium puzzle:', counts);
console.log('base ms at speed 1:', Math.round(baseMs), ' speeds:', speed);
