// Live-match helpers shared by the board (one device) and the headless bot-vs-bot runs.
import { newWorld, step, H } from './physics.js';
import { aiTarget } from './bot.js';

export const IDLE_STEPS = 240 * 5; // a puck crawling for 5 s is served again by the side it is on
export const SLOW = 0.06;

// Track a slow puck; returns the seat that should serve again, or -1.
export function idleCheck(world, mem) {
  const p = world.puck;
  if (p.vx * p.vx + p.vy * p.vy < SLOW * SLOW) mem.idle = (mem.idle || 0) + 1; else mem.idle = 0;
  if (mem.idle >= IDLE_STEPS) { mem.idle = 0; return p.y > H / 2 ? 0 : 1; }
  return -1;
}

// Play a whole live match bot against bot without drawing anything (tests and training).
// cfg: [{ level, shape? }, { level, shape? }]. Returns { winner: seat, score: [a, b], steps }.
export function playLive(cfg, { goals = 5, seed = 1, maxSteps = 240 * 600 } = {}) {
  let world = newWorld(seed % 2);
  const mem = [{ seed: seed * 7 + 1 }, { seed: seed * 13 + 5 }];
  const idle = {};
  const score = [0, 0];
  let steps = 0;
  while (steps < maxSteps && score[0] < goals && score[1] < goals) {
    const a = aiTarget(world, 0, cfg[0].level, mem[0], cfg[0].shape);
    const b = aiTarget(world, 1, cfg[1].level, mem[1], cfg[1].shape);
    const ev = step(world, [a.target, b.target], [a.speed, b.speed]);
    steps++;
    if (ev.goal >= 0) {
      score[1 - ev.goal] += 1;
      world = newWorld(ev.goal);
      continue;
    }
    const again = idleCheck(world, idle);
    if (again >= 0) world = newWorld(again);
  }
  return { winner: score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1, score, steps };
}
