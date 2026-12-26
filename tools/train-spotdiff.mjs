// Tunes the Spot the Difference bot (games/spotdiff/policy.json). A race has no opponent to
// out-think, so this fits the per-turn chance of spotting a difference by simulation until the
// easy, medium and hard bots find all 7 (medium puzzle) in about 170, 120 and 80 seconds, then
// reports win rates over 200 games. Usage: node tools/train-spotdiff.mjs
import { writeFileSync } from 'node:fs';
import rules from '../games/spotdiff/index.js';
import { botMove, POLICY } from '../games/spotdiff/bot.js';
import { race, play, mkRng } from './race-sim.mjs';

const TARGET_S = { easy: 170, medium: 120, hard: 80 };
const bot = (d) => (v, id, r) => botMove(v, id, d, r);
for (const [d, target] of Object.entries(TARGET_S)) {
  let lo = 0.03;
  let hi = 0.9;
  for (let it = 0; it < 9; it += 1) {
    POLICY.levels[d].find = (lo + hi) / 2;
    const rng = mkRng(11);
    let total = 0;
    for (let g = 0; g < 30; g += 1) total += play(rules, { difficulty: 'medium' }, { a: bot(d) }, rng).now;
    if (total / 30 / 1000 > target) lo = POLICY.levels[d].find; else hi = POLICY.levels[d].find;
  }
  POLICY.levels[d].find = +((lo + hi) / 2).toFixed(3);
}
writeFileSync(new URL('../games/spotdiff/policy.json', import.meta.url), `${JSON.stringify(POLICY)}\n`);
console.log(POLICY.levels);
const random = (v, id, r) => ({ move: { type: 'tap', x: r() * 1200, y: r() * 900 }, thinkMs: 2000 });
for (const [name, other] of Object.entries({ easy: bot('easy'), medium: bot('medium'), random })) {
  const out = race(rules, { difficulty: 'medium' }, bot('hard'), other, 200, mkRng(5));
  console.log(`hard vs ${name}: hard wins ${out.a}, ${name} wins ${out.b}, draws ${out.draws} (mean ${out.seconds}s)`);
}
