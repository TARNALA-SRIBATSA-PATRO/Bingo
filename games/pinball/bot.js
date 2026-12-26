// Pinball bots: a controller that plays the same simulation the players run (games/arcade/bot.js
// paces it and makes verified checkpoints).
//
// Every tick it predicts where each ball will be a few ticks ahead and flips when that point lies
// over the lower flipper's hitting zone (a stretch along the flipper and a height above it). It lets
// go once no ball is near the flipper any more, launches a ball resting on the plunger, and the hard
// level nudges once when a ball heads down the middle. Every level reacts only with some
// probability each tick and its look-ahead wobbles by a few ticks (more on easy), both drawn from a
// hash of (bot, tick), so a bot needs no memory. The
// hard level's zone, look-ahead and plunger power come from tools/train-pinball.mjs (policy.json).
import { hash32, dsin, dcos } from '../arcade/core.js';
import { makeArcadeBot } from '../arcade/bot.js';
import DEF, { FLIPPERS, FL_LEN, FL_RB, FL_RT, FL_REST, R, G, laneReady } from './sim.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const DEFAULT_POLICY = { lead: 3, smin: 0.25, smax: 1.05, hmax: 22, power: 88, nudge: 1 };

export const SKILL = {
  easy: { react: 0.22, jitter: 3, lead: 0, smin: 0.1, smax: 1.1, hmax: 12, power: [45, 100], nudge: 0 },
  medium: { react: 0.55, jitter: 2, lead: 1, smin: 0.2, smax: 1.05, hmax: 18, power: [70, 100], nudge: 0 },
  hard: { react: 0.9, jitter: 1, policy: true },
};

const CR = dcos(FL_REST);
const SR = dsin(FL_REST);
const PRESS = ['L', 'R'];
const LET = ['K', 'S'];

// Is the ball at (x, y) over flipper i's hitting zone?
function overZone(i, x, y, z) {
  const f = FLIPPERS[i];
  const rx = x - f.x;
  const ry = y - f.y;
  const s = rx * f.sx * CR + ry * SR;
  if (s < z.smin * FL_LEN || s > z.smax * FL_LEN) return false;
  const rad = FL_RB + ((FL_RT - FL_RB) * Math.min(s, FL_LEN)) / FL_LEN;
  const h = rx * f.sx * SR - ry * CR - rad - R;
  return h > -6 && h < z.hmax;
}

export function wants(sim, i, z) {
  const dt = z.lead / 60;
  for (const b of sim.b) {
    if (b.m !== 0 || b.y < 560) continue;
    if (b.vy < -250) continue;
    const x = b.x + b.vx * dt;
    const y = b.y + b.vy * dt + 0.5 * G * dt * dt;
    if (overZone(i, x, y, z) || overZone(i, b.x, b.y, z)) return true;
  }
  return false;
}

function near(sim, i) {
  const f = FLIPPERS[i];
  for (const b of sim.b) {
    if (b.m !== 0) continue;
    const dx = b.x - (f.x + f.sx * FL_LEN * 0.5);
    const dy = b.y - f.y;
    if (dx * dx + dy * dy < 60 * 60 && b.vy > -500) return true;
  }
  return false;
}

export function makeController({ seed, key, difficulty, policy }) {
  const skill = SKILL[difficulty] || SKILL.medium;
  const pol = { ...DEFAULT_POLICY, ...(policy || POLICY || {}) };
  const z = skill.policy ? { lead: pol.lead, smin: pol.smin, smax: pol.smax, hmax: pol.hmax } : { ...skill };
  const lead = z.lead;
  const h = (key ^ seed) >>> 0;
  return {
    act(sim) {
      const out = [];
      for (const b of sim.b) {
        if (!laneReady(b)) continue;
        if (b.st < 20) break; // let it settle a moment, like a person
        let p = pol.power;
        if (!skill.policy) p = skill.power[0] + (hash32(h, sim.t) % (skill.power[1] - skill.power[0] + 1));
        out.push(['P', p]);
        break;
      }
      if (sim.tl) return out;
      for (let i = 0; i < 2; i++) {
        const fl = sim.fl[i];
        // Timing jitter: the look-ahead wobbles by up to `jitter` ticks every few ticks.
        const j = skill.jitter;
        z.lead = Math.max(0, lead + (hash32(h ^ 0x51, (sim.t >> 3) * 2 + i) % (2 * j + 1)) - j);
        const want = wants(sim, i, z);
        if (want && !fl.p) {
          const roll = hash32(h, sim.t * 2 + i) / 4294967296;
          if (roll < skill.react) out.push([PRESS[i], 0]);
        } else if (!want && fl.p && !fl.rq && !near(sim, i)) out.push([LET[i], 0]);
        else if (!want && fl.p && !fl.rq && sim.t - fl.pt > 40) out.push([LET[i], 0]);
      }
      if ((skill.policy ? pol.nudge : skill.nudge) && sim.tm === 0) {
        for (const b of sim.b) {
          if (b.m === 0 && b.y > 690 && b.y < 730 && b.x > 160 && b.x < 206 && b.vy > 0) { out.push(['N', 0]); break; }
        }
      }
      return out;
    },
  };
}

export const { botMove } = makeArcadeBot(DEF, makeController, POLICY);
