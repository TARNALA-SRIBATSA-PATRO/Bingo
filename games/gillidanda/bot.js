// Gilli Danda bot. It sees only its own view: past strikes with their revealed fielders, never the
// placement being set now.
// - Striking: a shot search over swing direction x power. Each candidate is flown with the real
//   simulator (games/gillidanda/index.js) over a few shake samples; the bot keeps the one with the
//   best expected dandas, where the chance of a catch comes from a belief about where this
//   captain puts fielders (their past placements plus a learned prior over the nine spots).
//   Its own pop tap and swing timing carry human-like error by level (policy.json).
// - Fielding: scores each spot by the learned prior plus where this striker's gillis have landed,
//   and takes the best three (easy and medium add noise).
// Weights and per-level errors come from tools/train-gillidanda.mjs.

import policy from './policy.json' with { type: 'json' };
import {
  SPOTS, FIELDERS, REACH_R, FAN, ANGLE_MAX, POWER_MIN, POWER_MAX, TIMING_MAX,
  launchOf, fly, dandasOf, spotXY, gauss, q1, q2,
} from './index.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LEVELS = ['easy', 'medium', 'hard'];
const levelOf = d => (LEVELS.includes(d) ? d : 'medium');
const SPOT_XY = SPOTS.map((_, i) => spotXY(i));

// Chance each spot holds a fielder, from this captain's revealed placements and the prior.
export function belief(view, P = policy) {
  const prior = P.prior;
  const sum = prior.reduce((a, b) => a + b, 0) || 1;
  const counts = new Array(SPOTS.length).fill(0);
  let n = 0;
  if (view.captain) {
    for (const s of view.shots || []) {
      if (s.captain !== view.captain || s.fieldAuto) continue;
      for (const i of s.fielders) counts[i] += 1;
      n += 1;
    }
  }
  const k = P.priorK;
  return prior.map((w, i) => clamp(((counts[i] + k * FIELDERS * (w / sum)) / (n + k)), 0, 0.97));
}

// Which spots could catch a gilli flown along `dir` with these low-flight intervals.
function catchers(dir, f) {
  const r = (dir * Math.PI) / 180;
  const ux = Math.sin(r), uy = Math.cos(r);
  const out = [];
  for (let i = 0; i < SPOT_XY.length; i++) {
    const p = SPOT_XY[i];
    const fh = p.x * ux + p.y * uy, fs = Math.abs(p.x * uy - p.y * ux);
    if (fs > REACH_R) continue;
    const a = Math.sqrt(REACH_R * REACH_R - fs * fs);
    const lo = fh - a, hi = fh + a;
    if ((lo <= f.up && hi >= 0) || (lo <= f.carry && hi >= f.down)) out.push(i);
  }
  return out;
}

// Expected dandas of a swing (no timing error) against the belief, over shake samples z.
export function value(angle, power, bel, z, pop = 0.5, timing = 0) {
  const L = launchOf(pop, timing, angle, power);
  let sum = 0;
  for (const [g1, g2] of z) {
    const dir = L.dir + g1 * L.dirSd;
    if (Math.abs(dir) > FAN) continue;
    const f = fly(dir, L.loft + g2 * 2.5, L.speed, null, false);
    let safe = 1;
    for (const i of catchers(dir, f)) safe *= 1 - bel[i];
    sum += safe * dandasOf(f.dist);
  }
  return sum / z.length;
}

export function planStrike(view, level, rng, P = policy) {
  const cfg = P.levels[level];
  const bel = belief(view, P);
  const z = [];
  for (let i = 0; i < cfg.samples; i++) z.push([gauss(rng), gauss(rng)]);
  let best = null;
  for (let a = -ANGLE_MAX; a <= ANGLE_MAX + 1e-9; a += P.angleStep) {
    for (const pw of P.powers) {
      const v = value(a, pw, bel, z);
      if (!best || v > best.v) best = { v, angle: a, power: pw };
    }
  }
  return best;
}

export function planField(view, level, rng, P = policy) {
  const cfg = P.levels[level];
  const score = P.prior.map(w => w);
  for (const s of view.shots || []) {
    if (s.id !== view.striker || s.whiff || s.wide) continue;
    const r = (s.dir * Math.PI) / 180;
    const ex = Math.sin(r) * s.dist, ey = Math.cos(r) * s.dist;
    for (let i = 0; i < SPOT_XY.length; i++) {
      const d = Math.hypot(SPOT_XY[i].x - ex, SPOT_XY[i].y - ey);
      score[i] += P.historyW * Math.exp(-(d * d) / 60);
    }
  }
  const noisy = score.map(v => v + gauss(rng) * cfg.fieldNoise);
  const order = noisy.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return order.slice(0, FIELDERS).map(x => x[1]).sort((a, b) => a - b);
}

export function decideStrike(view, level, rng, P = policy) {
  const cfg = P.levels[level];
  const plan = planStrike(view, level, rng, P);
  return {
    type: 'strike',
    pop: q2(clamp(0.5 + gauss(rng) * cfg.popSd, 0, 1)),
    timing: q2(clamp(gauss(rng) * cfg.timingSd, -TIMING_MAX, TIMING_MAX)),
    angle: q1(clamp(plan.angle + gauss(rng) * cfg.aimSd, -ANGLE_MAX, ANGLE_MAX)),
    power: q2(clamp(plan.power, POWER_MIN, POWER_MAX)),
  };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'strike') return null;
  const level = levelOf(difficulty);
  if (view.striker === botId && !view.struck) {
    return { move: decideStrike(view, level, rng), thinkMs: 1100 + Math.floor(rng() * 1100) };
  }
  if (view.captain === botId && !view.placed) {
    return { move: { type: 'field', spots: planField(view, level, rng) }, thinkMs: 700 + Math.floor(rng() * 900) };
  }
  return null;
}
