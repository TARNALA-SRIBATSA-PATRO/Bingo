// Lagori bot. It sees only its own view (the court, the ball, everyone's positions) and plans with
// the real ball simulator from games/lagori/index.js:
// - knocking: searches angle x power, samples the hand shake, and maximises
//   P(hit) x (1 + knockW x expected stones), knockW learned (more stones = more to rebuild);
// - hiding: scores sampled legal spots by exposure (how many of a fan of throws from the ball's
//   origin would hit it, straight and off the walls), distance from the ball and from the stack,
//   with weights learned by tools/train-lagori.mjs;
// - hitting: searches straight and wall-bank throws at each rebuilder with shake samples.
// Easy and medium add aim noise and plan with fewer samples (policy.json).

import policy from './policy.json' with { type: 'json' };
import {
  W, D, STACK, HIDE_MIN, HIDE_MAX, KNOCK_ANGLE, POWER_MIN, POWER_MAX, DECEL,
  simulate, knockCount, speedOf, shakeDeg, gauss, angleTo, spotError, throwOrigin,
  quantizeAngle, quantizePower, quantizePos,
} from './index.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LEVELS = ['easy', 'medium', 'hard'];
const levelOf = d => (LEVELS.includes(d) ? d : 'medium');

// Power that arrives at distance d with speed `arrive` m/s.
export function powerFor(d, arrive = 3) {
  const v = Math.sqrt(arrive * arrive + 2 * DECEL * d);
  return clamp((v - speedOf(0)) / (speedOf(1) - speedOf(0)), POWER_MIN, POWER_MAX);
}

function wrap(a) {
  let x = a;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

// Common random shake samples for a level, drawn once per decision.
function shakes(rng, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(gauss(rng));
  return out;
}

export function planKnock(view, me, cfg, rng, P = policy) {
  const from = view.pos?.[me] || { x: 6, y: view.geo.throwY };
  const base = angleTo(from.x, from.y, STACK.x, STACK.y);
  const z = shakes(rng, cfg.samples);
  let best = null;
  for (let da = -2; da <= 2; da += 1) {
    for (let pw = 0.25; pw <= 1.0001; pw += 0.125) {
      const a = base + da * 0.6;
      let hits = 0, ksum = 0;
      for (const g of z) {
        const r = simulate(from.x, from.y, a + g * shakeDeg(pw), speedOf(pw), { stack: true, knock: true, fast: true });
        if (r.stackHit) { hits++; ksum += knockCount(r.stackHit.speed, r.stackHit.offset); }
      }
      const pHit = hits / z.length;
      const ek = hits ? ksum / hits : 0;
      const score = pHit * (1 + P.theta.knockW * ek);
      if (!best || score > best.score) best = { score, angle: a, power: pw };
    }
  }
  return best;
}

// Exposure of a spot to throws from `origin`: fraction of a fan of throws that hit it.
export function exposure(origin, spot, others, fan) {
  const d = Math.hypot(spot.x - origin.x, spot.y - origin.y);
  const base = angleTo(origin.x, origin.y, spot.x, spot.y);
  const pw = powerFor(d, 7);
  let hit = 0, n = 0;
  for (const da of fan) {
    const r = simulate(origin.x, origin.y, base + da, speedOf(pw), { stack: false, fast: true, players: [{ id: 'me', x: spot.x, y: spot.y }, ...others] });
    n++;
    if (r.playerHit === 'me') hit++;
  }
  return hit / n;
}

export function planHide(view, me, cfg, rng, P = policy) {
  const origin = view.ball ? throwOrigin(view.ball) : { x: STACK.x, y: D - 1 };
  const others = Object.entries(view.pos || {}).filter(([id]) => id !== me && view.team[id] === view.attack).map(([id, p]) => ({ id, x: p.x, y: p.y }));
  const [wExp, wDist, wStack] = P.theta.hide;
  const fan = cfg.fan;
  let best = null;
  const tries = cfg.spots;
  for (let i = 0; i < tries; i++) {
    const a = (i / tries) * Math.PI * 2 + rng() * 0.3;
    const dd = HIDE_MIN + (HIDE_MAX - HIDE_MIN) * (0.15 + 0.85 * rng());
    const x = quantizePos(STACK.x + Math.cos(a) * dd), y = quantizePos(STACK.y + Math.sin(a) * dd);
    if (spotError(x, y, origin, others)) continue;
    const ex = exposure(origin, { x, y }, others, fan);
    const dBall = Math.hypot(x - origin.x, y - origin.y);
    const score = -wExp * ex + wDist * Math.min(1, dBall / 10) - wStack * ((dd - HIDE_MIN) / (HIDE_MAX - HIDE_MIN));
    if (!best || score > best.score) best = { score, x, y };
  }
  if (!best) {
    // fall back to any legal spot
    for (let deg = 0; deg < 360 && !best; deg += 9) {
      for (const dd of [2.5, 1.6, 3.5]) {
        const x = quantizePos(STACK.x + Math.cos((deg * Math.PI) / 180) * dd), y = quantizePos(STACK.y + Math.sin((deg * Math.PI) / 180) * dd);
        if (!spotError(x, y, origin, others)) { best = { x, y }; break; }
      }
    }
  }
  return best || { x: STACK.x, y: STACK.y - 2 };
}

export function planHit(view, me, cfg, rng, P = policy) {
  const origin = view.ball ? throwOrigin(view.ball) : { x: STACK.x, y: D - 1 };
  const targets = Object.entries(view.pos || {}).filter(([id]) => view.team[id] === view.attack).map(([id, p]) => ({ id, x: p.x, y: p.y }));
  const stack = false; // a throw at a rebuilder flies over the low stack
  const z = shakes(rng, cfg.samples);
  let best = null;
  const consider = (a, pw) => {
    let hits = 0;
    for (const g of z) {
      const r = simulate(origin.x, origin.y, a + g * shakeDeg(pw), speedOf(pw), { stack, fast: true, players: targets });
      if (r.playerHit) hits++;
    }
    const score = hits / z.length;
    if (!best || score > best.score) best = { score, angle: a, power: pw };
  };
  for (const t of targets) {
    // straight, and off each wall (mirror image of the target)
    const aims = [[t.x, t.y]];
    if (cfg.bank) aims.push([-t.x, t.y], [2 * W - t.x, t.y], [t.x, -t.y], [t.x, 2 * D - t.y]);
    for (const [tx, ty] of aims) {
      const d = Math.hypot(tx - origin.x, ty - origin.y);
      const base = angleTo(origin.x, origin.y, tx, ty);
      for (const da of cfg.offsets) consider(base + da, powerFor(d, P.theta.arrive));
    }
  }
  if (!best) return { angle: 0, power: 0.4 };
  return best;
}

export function configFor(level, P = policy) {
  const c = P.levels[level];
  return {
    samples: c.samples, spots: c.spots, bank: c.bank,
    offsets: c.offsets, fan: P.fan, noise: c.noise,
  };
}

export function decide(view, botId, difficulty, rng, P = policy) {
  const level = levelOf(difficulty);
  const cfg = configFor(level, P);
  if (view.phase === 'place') {
    const s = planHide(view, botId, cfg, rng, P);
    return { type: 'place', x: s.x, y: s.y };
  }
  const plan = view.phase === 'knock' ? planKnock(view, botId, cfg, rng, P) : planHit(view, botId, cfg, rng, P);
  const lim = view.phase === 'knock' ? KNOCK_ANGLE : 180;
  const a = plan.angle + gauss(rng) * cfg.noise;
  const pw = plan.power + gauss(rng) * cfg.noise * 0.015;
  return {
    type: 'throw',
    angle: quantizeAngle(clamp(view.phase === 'knock' ? a : wrap(a), -lim, lim)),
    power: quantizePower(clamp(pw, POWER_MIN, POWER_MAX)),
  };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.actor !== botId || !['knock', 'place', 'hit'].includes(view.phase)) return null;
  const move = decide(view, botId, difficulty, rng);
  const thinkMs = view.phase === 'place' ? 700 + Math.floor(rng() * 900) : 1000 + Math.floor(rng() * 1200);
  return { move, thinkMs };
}
