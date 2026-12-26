// Basketball Shootout bot. It sees only its own view (the spot it stands at, never the wobble
// seed). Aim comes from a shot search over the same physics the engine uses: for each spot
// distance, tools/train-basketball.mjs searched launch angle and power for the shot that goes in
// most often under the engine's hand wobble and saved it to policy.json. Easy and medium add their
// own aim noise, calibrated by the trainer to target make rates. A spot that is not in the table
// (never in a normal game) gets a quick search on the spot, well under 100 ms.

import policy from './policy.json' with { type: 'json' };
import { simulate, ANGLE_MIN, ANGLE_MAX, G, RIM_Y, RELEASE_Y, SPEED_MIN, SPEED_SPAN } from './physics.js';
import { gauss, quantAngle, quantPower, spotOf } from './index.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const key = (d) => Number(d).toFixed(1);

// Best calm-hand shot at distance d by a quick search: the middle of the widest run of makes.
export function searchShot(d) {
  let best = null;
  for (let a = 44; a <= 60; a += 4) {
    // the no-bounce speed that drops through the ring centre, then a sweep around it
    const t = (a * Math.PI) / 180;
    const h = RIM_Y - RELEASE_Y;
    const den = 2 * Math.cos(t) ** 2 * (d * Math.tan(t) - h);
    if (den <= 0) continue;
    const p0 = (Math.sqrt((G * d * d) / den) - SPEED_MIN) / SPEED_SPAN;
    let run = 0, start = 0;
    for (let i = -30; i <= 30; i++) {
      const p = p0 + i * 0.003;
      if (p >= 0 && p <= 1 && simulate(d, a, p).made) {
        if (!run) start = p;
        run++;
        if (!best || run > best.run) best = { run, angle: a, power: start + (p - start) / 2 };
      } else run = 0;
    }
  }
  return best ? { angle: best.angle, power: best.power } : { angle: 52, power: 0.5 };
}

export function aimFor(d, table = policy.table) {
  return table[key(d)] || searchShot(d);
}

export function botAim(d, difficulty, rng, pol = policy) {
  const base = aimFor(d, pol.table);
  const n = pol.noise[difficulty] || pol.noise.medium;
  return {
    type: 'shoot',
    angle: quantAngle(clamp(base.angle + gauss(rng) * n.a, ANGLE_MIN, ANGLE_MAX)),
    power: quantPower(clamp(base.power + gauss(rng) * n.p, 0, 1)),
  };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'shoot') return null;
  const rack = view.racks?.[botId];
  if (!rack || rack.done) return null;
  if (view.mode === 'turns' && view.shooter !== botId) return null;
  const spot = view.spots?.[spotOf(rack.ball)];
  if (!spot) return null;
  const level = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
  const move = botAim(spot.d, level, rng);
  // set, rise, release: a little longer when walking to a new spot
  const walk = rack.ball % 5 === 0 && rack.ball > 0 ? 500 : 0;
  const base = level === 'hard' ? 650 : level === 'medium' ? 800 : 950;
  return { move, thinkMs: base + walk + Math.floor(rng() * 450) };
}
