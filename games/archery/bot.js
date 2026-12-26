// Archery bot. It sees the same wind and distance a person sees (its own view only).
// Aim = the drag-free textbook angle for the chosen power, plus a learned correction for drag,
// wind and gusts; power is learned too (more power = flatter, less wind time, more hand shake).
// Both come from a small linear model over (distance, wind) features whose weights
// tools/train-archery.mjs learns by repeated simulated shooting (cross-entropy method) against
// the real engine, saved to policy.json. Easy and medium add aim noise calibrated by the trainer.

import policy from './policy.json' with { type: 'json' };
import {
  GRAVITY, ARCHER, TARGET, ANGLE_MIN, ANGLE_MAX, POWER_MIN, POWER_MAX,
  speedOf, quantizeAngle, quantizePower, gauss,
} from './index.js';

export const N_POWER = 5;
export const N_ANGLE = 9;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Feature scaling shared with the trainer.
export function features(distance, wind) {
  const d = distance / 70;
  const wx = (wind?.x || 0) / 6;
  const wy = (wind?.y || 0) / 6;
  return { d, wx, wy };
}

// Drag-free launch angle (degrees) that reaches (distance, target height) at this power; flat arc.
export function baseAngle(distance, power) {
  const v = speedOf(power);
  const h = TARGET.y - ARCHER.y;
  const g = GRAVITY;
  const disc = v ** 4 - g * (g * distance * distance + 2 * h * v * v);
  if (disc < 0) return 45;
  return (Math.atan((v * v - Math.sqrt(disc)) / (g * distance)) * 180) / Math.PI;
}

// theta: [P0..P4, A0..A8]. Returns unquantized { angle, power }.
export function aimWith(theta, distance, wind) {
  const { d, wx, wy } = features(distance, wind);
  const p = theta;
  const power = clamp(p[0] + p[1] * d + p[2] * d * d + p[3] * wy * d + p[4] * wx * d, POWER_MIN, POWER_MAX);
  const a = p.slice(N_POWER);
  const corr = a[0] + a[1] * d + a[2] * d * d + a[3] * wy + a[4] * wy * d + a[5] * wy * d * d
    + a[6] * wx * d + a[7] * wx * d * d + a[8] * d * d * d;
  const angle = clamp(baseAngle(distance, power) + corr, ANGLE_MIN, ANGLE_MAX);
  return { angle, power };
}

export function botAim(view, difficulty, rng, theta = policy.theta, noise = policy.noise) {
  const { angle, power } = aimWith(theta, view.distance, view.wind);
  const sd = (noise && noise[difficulty]) || 0;
  const a = sd ? angle + gauss(rng) * sd : angle;
  const pw = sd ? power + gauss(rng) * sd * 0.02 : power;
  return {
    type: 'shoot',
    angle: quantizeAngle(clamp(a, ANGLE_MIN, ANGLE_MAX)),
    power: quantizePower(clamp(pw, POWER_MIN, POWER_MAX)),
  };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'aim' || view.shooter !== botId) return null;
  const level = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
  const move = botAim(view, level, rng);
  const thinkMs = 1200 + Math.floor(rng() * 1300);
  return { move, thinkMs };
}
