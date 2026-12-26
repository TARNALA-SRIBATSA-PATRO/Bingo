// Calibrates the Jigsaw bot (games/jigsaw/policy.json). Not reinforcement learning: a jigsaw race
// has no opponent to out-think, only a pace to match. Fits the milliseconds per piece so that the
// easy, medium and hard bots finish a 24-piece puzzle in about 130, 95 and 68 seconds, then
// reports simulated race win rates over 200 games. Usage: node tools/train-jigsaw.mjs
import { writeFileSync, readFileSync } from 'node:fs';
import rules from '../games/jigsaw/index.js';
import { race, mkRng } from './race-sim.mjs';

const file = new URL('../games/jigsaw/policy.json', import.meta.url);
const policy = JSON.parse(readFileSync(file, 'utf8'));
const TARGET_S = { easy: 130, medium: 95, hard: 68 };
for (const [d, s] of Object.entries(TARGET_S)) policy.ms[d] = Math.round((s * 1000) / (24 * policy.size[24]));
writeFileSync(file, `${JSON.stringify(policy)}\n`);
const { botMove, POLICY } = await import('../games/jigsaw/bot.js');
Object.assign(POLICY.ms, policy.ms);

const random = (view, id, d, rng) => ({
  move: { type: 'drop', p: Math.floor(rng() * view.pieces), x: rng() * 1200, y: rng() * 900, r: 0 },
  thinkMs: 2000,
});
const hard = (v, id, r) => botMove(v, id, 'hard', r);
const others = { easy: (v, id, r) => botMove(v, id, 'easy', r), medium: (v, id, r) => botMove(v, id, 'medium', r), random: (v, id, r) => random(v, id, 'x', r) };
console.log('ms per piece', policy.ms);
for (const [name, other] of Object.entries(others)) {
  const out = race(rules, { pieces: 24 }, hard, other, 200, mkRng(5));
  console.log(`hard vs ${name}: hard wins ${out.a}, ${name} wins ${out.b}, draws ${out.draws} (mean ${out.seconds}s)`);
}
