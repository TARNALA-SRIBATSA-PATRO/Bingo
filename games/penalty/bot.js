// Penalty Shootout bot. It sees only its own view: the kicks already taken (where each crossed the
// line and which zone the keeper chose) and whether the other side has chosen, never their pending
// choice.
//
// policy.json comes from tools/train-penalty.mjs: a table of candidate shots, the measured goal
// rate of each against each of the six dives (the real flight with the engine's own shake,
// sampled many times), and the mixed strategies for kicker and keeper found by self-play regret
// matching on that table (an equilibrium: neither side gains by changing alone).
// Hard plays the equilibrium and leans towards the best answer to what this opponent has done so
// far; medium plays the equilibrium with a less steady aim; easy picks shots and dives loosely.

import policy from './policy.json' with { type: 'json' };
import { judge, AIM_X, AIM_Y_MIN, AIM_Y_MAX, gauss } from './physics.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const ZN = 6;

function sample(weights, rng) {
  let sum = 0;
  for (const w of weights) sum += w;
  let r = rng() * sum;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0) return i; }
  return weights.length - 1;
}

// What this opponent has done as kicker: where each kick crossed the line.
function opponentShots(view, botId) {
  return (view.kicks || []).filter((k) => k.by !== botId && k.cross);
}
// What this opponent has done as keeper: the zones they dived to.
function opponentDives(view, botId) {
  return (view.kicks || []).filter((k) => k.by === botId && Number.isInteger(k.zone)).map((k) => k.zone);
}

export function chooseZone(view, botId, level, rng, pol = policy) {
  if (level === 'easy') return Math.floor(rng() * ZN) % ZN;
  const eq = pol.keeper.slice();
  if (level === 'medium') return sample(eq.map((p) => 0.7 * p + 0.3 / ZN), rng);
  // hard: blend the equilibrium with a best answer to this kicker's shots so far
  const shots = opponentShots(view, botId);
  if (!shots.length) return sample(eq, rng);
  const save = new Array(ZN).fill(0);
  shots.forEach((k, i) => {
    const w = 1 + i * 0.5; // later kicks count more
    for (let z = 0; z < ZN; z++) if (judge(k.cross, z, 0) !== 'goal') save[z] += w;
  });
  const best = Math.max(...save);
  const br = save.map((v) => (v === best ? 1 : 0));
  const wBr = Math.min(0.45, 0.1 * shots.length);
  return sample(eq.map((p, z) => (1 - wBr) * p + wBr * br[z] / br.reduce((a, b) => a + b, 0)), rng);
}

export function chooseShot(view, botId, level, rng, pol = policy) {
  const C = pol.cands;
  let idx;
  if (level === 'easy') {
    idx = Math.floor(rng() * C.length) % C.length;
  } else if (level === 'medium') {
    idx = sample(pol.kicker, rng);
  } else {
    // hard: re-weight the equilibrium shots by how they fare against this keeper's habits
    const dives = opponentDives(view, botId);
    const q = pol.keeper.slice();
    if (dives.length) {
      const w = Math.min(0.5, 0.12 * dives.length);
      const freq = new Array(ZN).fill(0);
      for (const z of dives) freq[z] += 1 / dives.length;
      for (let z = 0; z < ZN; z++) q[z] = (1 - w) * q[z] + w * freq[z];
    }
    const vals = C.map((_, c) => { let v = 0; for (let z = 0; z < ZN; z++) v += q[z] * pol.M[c][z]; return v; });
    const top = Math.max(...vals);
    const weights = pol.kicker.map((p, c) => (p + 0.002) * Math.exp(25 * (vals[c] - top)));
    idx = sample(weights, rng);
  }
  const [x, y, power, curve] = C[idx];
  const sd = pol.noise[level] || 0;
  return {
    type: 'kick',
    x: r2(clamp(x + gauss(rng) * sd, -AIM_X, AIM_X)),
    y: r2(clamp(y + gauss(rng) * sd * 0.6, AIM_Y_MIN, AIM_Y_MAX)),
    curve: r2(clamp(curve, -1, 1)),
    power: r2(clamp(power + gauss(rng) * sd * 0.1, 0, 1)),
  };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'choose') return null;
  const level = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
  const thinkMs = 900 + Math.floor(rng() * 1500);
  if (view.kicker === botId && !view.chosen?.kick) return { move: chooseShot(view, botId, level, rng), thinkMs };
  if (view.keeper === botId && !view.chosen?.dive) return { move: { type: 'dive', zone: chooseZone(view, botId, level, rng) }, thinkMs };
  return null;
}
