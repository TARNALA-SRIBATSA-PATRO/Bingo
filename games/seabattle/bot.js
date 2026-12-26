// Sea Battle bot. Uses only its own view.
//  - Shooting (hard): hunt/target with a probability-density map over the ships still afloat
//    (every legal position of every remaining ship, boosted when it covers an unsunk hit),
//    gently weighted by the learned prior of where players tend to place ships.
//  - Placement (hard): samples many legal layouts and keeps the one that sits on the cells
//    opponents shoot at earliest, using the avoid map learned by self-play
//    (tools/train-seabattle.mjs -> policy.json).
//  - Medium mixes in random shots / fewer layout samples; easy is mostly random.
// The learned part is the placement policy and the prior; the density hunter itself is a fixed
// algorithm (see the training script for how the numbers are produced and measured).

import policy from './policy.json' with { type: 'json' };
import { N, FLEET, shipCells, randomFleet, checkFleet } from './index.js';

const AVOID = Array.isArray(policy.avoid) && policy.avoid.length === N * N ? policy.avoid : Array(N * N).fill(0);
const PRIOR = Array.isArray(policy.prior) && policy.prior.length === N * N ? policy.prior : Array(N * N).fill(1);
export const PRIOR_POWER = 0.3;

const pick = (rng, n) => Math.min(n - 1, Math.floor(Math.min(Math.max(Number(rng()) || 0, 0), 0.999999) * n));

// info: { shots:[{r,c,res}], sunk:[ship], afloat:[len], noTouch }
export function analyse(info) {
  const shot = new Uint8Array(N * N);      // any cell already fired at
  const blocked = new Uint8Array(N * N);   // cannot hold an unsunk ship
  const hit = new Uint8Array(N * N);       // unsunk hit
  for (const s of info.shots) {
    const k = s.r * N + s.c;
    shot[k] = 1;
    if (s.res === 'miss') blocked[k] = 1; else hit[k] = 1;
  }
  for (const ship of info.sunk) {
    for (const [r, c] of shipCells(ship)) {
      const k = r * N + c;
      blocked[k] = 1; hit[k] = 0;
      if (info.noTouch) {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < N && cc < N && !shot[rr * N + cc]) blocked[rr * N + cc] = 1;
        }
      }
    }
  }
  // A cell next to a sunk ship that was shot is already marked; unshot ones just stay unshootable
  // by density, which is the point of no-touch.
  return { shot, blocked, hit };
}

export function densityMap(info, prior = PRIOR) {
  const { shot, blocked, hit } = analyse(info);
  const dens = new Float64Array(N * N);
  let anyHit = false;
  for (let k = 0; k < N * N; k++) if (hit[k]) { anyHit = true; break; }
  for (const len of info.afloat) {
    for (let dir = 0; dir < 2; dir++) {
      const maxR = dir ? N - len : N - 1, maxC = dir ? N - 1 : N - len;
      for (let r = 0; r <= maxR; r++) for (let c = 0; c <= maxC; c++) {
        let ok = true, h = 0;
        for (let i = 0; i < len; i++) {
          const k = dir ? (r + i) * N + c : r * N + c + i;
          if (blocked[k]) { ok = false; break; }
          if (hit[k]) h++;
        }
        if (!ok) continue;
        const w = anyHit ? (h ? Math.pow(40, h) : 1) : 1;
        for (let i = 0; i < len; i++) {
          const k = dir ? (r + i) * N + c : r * N + c + i;
          if (!shot[k]) dens[k] += w * (prior ? Math.pow(prior[k] || 1, PRIOR_POWER) : 1);
        }
      }
    }
  }
  return { dens, shot, hit };
}

function unshot(shot) {
  const out = [];
  for (let k = 0; k < N * N; k++) if (!shot[k]) out.push(k);
  return out;
}

export function huntShot(info, rng, prior = PRIOR) {
  const { dens, shot } = densityMap(info, prior);
  let best = -1, ties = [];
  for (let k = 0; k < N * N; k++) {
    if (shot[k]) continue;
    if (dens[k] > best + 1e-9) { best = dens[k]; ties = [k]; } else if (Math.abs(dens[k] - best) <= 1e-9) ties.push(k);
  }
  if (!ties.length) return unshot(shot)[0];
  return ties[pick(rng, ties.length)];
}

function neighbourShot(info, rng) {
  const { shot, hit } = analyse(info);
  const c = [];
  for (let k = 0; k < N * N; k++) {
    if (!hit[k]) continue;
    const r = Math.floor(k / N), col = k % N;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = col + dc;
      if (rr >= 0 && cc >= 0 && rr < N && cc < N && !shot[rr * N + cc]) c.push(rr * N + cc);
    }
  }
  return c.length ? c[pick(rng, c.length)] : -1;
}

const LEVEL = {
  easy: { chase: 0.08, hunt: 0, layouts: 1 },
  medium: { chase: 0.6, hunt: 0.6, layouts: 8 },
  hard: { chase: 1, hunt: 1, layouts: 60 },
};

// Choose a target cell index (0..99) from a plain info object. Exported for training and tests.
export function chooseCell(info, difficulty, rng) {
  const L = LEVEL[difficulty] || LEVEL.hard;
  const { shot } = analyse(info);
  if (L.hunt >= 1) return huntShot(info, rng);
  if (rng() < L.hunt) return huntShot(info, rng);
  if (rng() < L.chase) {
    const n = neighbourShot(info, rng);
    if (n >= 0) return n;
  }
  const free = unshot(shot);
  return free[pick(rng, free.length)];
}

export function layoutScore(ships) {
  let s = 0;
  for (const sh of ships) for (const [r, c] of shipCells(sh)) s += AVOID[r * N + c];
  return s;
}

export function chooseLayout(difficulty, noTouch, rng) {
  const L = LEVEL[difficulty] || LEVEL.hard;
  let best = null, bestScore = Infinity;
  for (let i = 0; i < L.layouts; i++) {
    const ships = randomFleet(rng, noTouch);
    const sc = layoutScore(ships) + (rng() - 0.5) * 0.4; // small noise: avoid being predictable
    if (sc < bestScore) { best = ships; bestScore = sc; }
  }
  return best;
}

export function infoFromView(view, botId) {
  const foe = view.players.find((p) => p !== botId);
  return { shots: view.shots[botId], sunk: view.sunk[foe], afloat: view.afloat[foe], noTouch: !!view.options.noTouch };
}

export function botMove(view, botId, difficulty = 'hard', rng = Math.random) {
  if (view.phase === 'place') {
    const ships = chooseLayout(difficulty, !!view.options.noTouch, rng);
    return { move: { type: 'place', ships }, thinkMs: 700 + Math.floor(rng() * 1300) };
  }
  const k = chooseCell(infoFromView(view, botId), difficulty, rng);
  const think = difficulty === 'easy' ? 400 + rng() * 900 : 600 + rng() * 1500;
  return { move: { type: 'fire', r: Math.floor(k / N), c: k % N }, thinkMs: Math.round(think) };
}

export { FLEET, checkFleet };
