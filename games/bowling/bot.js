// Bowling bot. It sees only its own view (the standing pins). It plays a shot found by searching
// the real lane simulation (physics.js):
// - At a full rack it rolls a learned strike line (tools/train-bowling.mjs found the hook line
//   that carries best when the release is a little off, saved in policy.json).
// - At a spare leave it tries straight balls at every standing pin from both sides of the
//   approach, keeps the few that clear the most pins, then re-checks those with a shaky release
//   and picks the one that holds up best.
// Easy and medium release with more wobble (noise calibrated by the trainer to average scores).

import policy from './policy.json' with { type: 'json' };
import { roll, quantize, PINS, X_MAX, ANGLE_MAX } from './physics.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LEVELS = ['easy', 'medium', 'hard'];

export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Release wobble: sd of [x, angle, hook, speed].
export function noiseOf(level, pol = policy) {
  const k = (pol.noise && pol.noise[level]) ?? 1;
  const base = pol.base || [0.02, 0.12, 0.05, 0.04];
  return base.map((b) => b * k);
}

export function wobble(m, sd, rng) {
  return quantize({
    x: clamp(m.x + gauss(rng) * sd[0], -X_MAX, X_MAX),
    angle: clamp(m.angle + gauss(rng) * sd[1], -ANGLE_MAX, ANGLE_MAX),
    hook: clamp(m.hook + gauss(rng) * sd[2], -1, 1),
    speed: clamp(m.speed + gauss(rng) * sd[3], 0, 1),
  });
}

// Straight ball from x0 that crosses lane position xt at depth y (small-angle aim).
function aimAt(x0, xt, y, speed) {
  const deg = ((xt - x0) / y) * 57.29578;
  return { x: x0, angle: clamp(deg, -ANGLE_MAX, ANGLE_MAX), hook: 0, speed };
}

// Candidate spare shots for the standing pins.
export function spareCandidates(standing) {
  const xs = new Set();
  let ySum = 0, n = 0;
  for (let i = 0; i < 10; i++) {
    if (!standing[i]) continue;
    ySum += PINS[i][1]; n++;
    for (const o of [-0.08, -0.04, 0, 0.04, 0.08]) xs.add(Math.round((PINS[i][0] + o) * 50) / 50);
  }
  const y = n ? ySum / n : PINS[0][1];
  const out = [];
  for (const xt of xs) {
    // cross-lane: start on the far side from the target
    const x0 = xt > 0 ? -0.25 : xt < 0 ? 0.25 : 0;
    out.push(aimAt(x0, xt, y, 0.85));
  }
  return out;
}

const down = (standing, m) => roll(standing, quantize(m)).down.length;

// Best aim for these standing pins (the wobble is added after). Deterministic given rng.
export function chooseShot(standing, rng, pol = policy) {
  const full = standing.every(Boolean);
  if (full && pol.strike && pol.strike.length) {
    const line = pol.strike[Math.floor(rng() * pol.strike.length) % pol.strike.length];
    return { x: line[0], angle: line[1], hook: line[2], speed: line[3] };
  }
  const cands = spareCandidates(standing).map((m) => ({ m, v: down(standing, m) }));
  cands.sort((a, b) => b.v - a.v);
  const top = cands.slice(0, 4);
  const checkSd = noiseOf('hard', pol);
  let best = top[0];
  let bestScore = -1;
  for (const c of top) {
    let sum = c.v;
    for (let k = 0; k < 5; k++) sum += down(standing, wobble(c.m, checkSd, rng));
    if (sum > bestScore) { bestScore = sum; best = c; }
  }
  return best ? best.m : { x: 0, angle: 0, hook: 0, speed: 0.6 };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'aim' || view.turn !== botId || !Array.isArray(view.pins)) return null;
  const level = LEVELS.includes(difficulty) ? difficulty : 'medium';
  const aim = chooseShot(view.pins, rng);
  const m = wobble(aim, noiseOf(level), rng);
  return { move: { type: 'bowl', ...m }, thinkMs: 900 + Math.floor(rng() * 1100) };
}

// A random bowler (the baseline the tests measure against).
export function randomMove(rng) {
  return quantize({ x: (rng() * 2 - 1) * X_MAX, angle: (rng() * 2 - 1) * 2.5, hook: rng() * 2 - 1, speed: rng() });
}
