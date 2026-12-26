// Shared by the race-puzzle trainers (tools/train-<id>.mjs): fits each level's pace to a target solve
// time and measures race win rates on the same seeded puzzle.
import { writeFileSync } from 'node:fs';
import { seededRng } from '../games/puzzlekit/race.js';

const LEVELS = ['easy', 'medium', 'hard'];

// One bot alone. Returns { ms (simulated thinking time), steps, solved, progress }.
export function playOut(rules, botMove, { options = {}, level, seed, botRng = seededRng(seed * 31 + 1), limitMs = Infinity, maxSteps = 3000 }) {
  let s = rules.setup({ players: ['a'], options, rng: seededRng(seed), now: 0 });
  let ms = 0;
  let steps = 0;
  while (!rules.result(s) && steps < maxSteps) {
    const view = rules.view(s, 'a');
    const { move, thinkMs } = botMove(view, 'a', level, botRng);
    if (!move || ms + thinkMs > limitMs) break;
    if (rules.validate(s, 'a', move)) break;
    ms += thinkMs;
    s = rules.apply(s, 'a', move, { now: ms });
    steps += 1;
  }
  return { ms, steps, solved: !!s.finishedBy, progress: rules.view(s, 'a').progress.a };
}

// A uniformly random legal move at the given pace.
export function randomBot(listMoves, pace) {
  return (view, id, level, rng) => {
    const all = listMoves(view);
    return { move: all[Math.floor(rng() * all.length)] || null, thinkMs: pace };
  };
}

// Share of races `a` wins (a draw counts half) over the same puzzles.
export function winRate(rules, a, b, { options = {}, games = 200, limitMs, scoring = false }) {
  let won = 0;
  for (let g = 0; g < games; g += 1) {
    const x = playOut(rules, a.bot, { options, level: a.level, seed: g + 1000, botRng: seededRng(g * 7 + 1), limitMs });
    const y = playOut(rules, b.bot, { options, level: b.level, seed: g + 1000, botRng: seededRng(g * 7 + 2), limitMs });
    let d;
    if (scoring) d = x.progress - y.progress;
    else if (x.solved || y.solved) d = (x.solved ? -x.ms : -1e12) - (y.solved ? -y.ms : -1e12);
    else d = x.progress - y.progress;
    won += d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  return won / games;
}

export function calibrate({ id, rules, botMove, policy, targetsSec, options = {}, samples = 40, randomMoves }) {
  const file = new URL(`../games/${id}/policy.json`, import.meta.url);
  const fit = { samples, options, targetSeconds: targetsSec, steps: {} };
  for (const level of LEVELS) {
    let steps = 0;
    for (let g = 0; g < samples; g += 1) steps += playOut(rules, botMove, { options, level, seed: g + 1 }).steps;
    steps /= samples;
    fit.steps[level] = +steps.toFixed(1);
    // The pace is changed in place so the loaded bot uses it at once.
    policy.pace[level] = Math.round(Math.max(300, Math.min(5200, (targetsSec[level] * 1000) / steps)));
  }
  policy.fit = fit;
  writeFileSync(file, `${JSON.stringify(policy)}\n`);
  const limitMs = 10 * 60000;
  const hard = { bot: botMove, level: 'hard' };
  const vsEasy = winRate(rules, hard, { bot: botMove, level: 'easy' }, { options, limitMs });
  const vsRandom = winRate(rules, hard, { bot: randomBot(randomMoves, policy.pace.hard), level: 'hard' }, { options, limitMs });
  console.log(`${id}: pace ${JSON.stringify(policy.pace)} steps ${JSON.stringify(fit.steps)}`);
  console.log(`${id}: hard beats easy ${(100 * vsEasy).toFixed(1)}%, beats random ${(100 * vsRandom).toFixed(1)}% (200 races each)`);
}
