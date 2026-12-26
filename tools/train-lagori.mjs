// Tunes the Lagori bot by self-play against the real rules (games/lagori/index.js) and writes
// games/lagori/policy.json.
//
//   node tools/train-lagori.mjs            train and write games/lagori/policy.json
//   node tools/train-lagori.mjs --eval     only evaluate the saved policy (200 games per pairing)
//
// 1. Coordinate search over the hard bot's weights (knockW: value of a knocked stone; arrive: how
//    hard to throw at a rebuilder; hide: exposure / distance-from-ball / distance-from-stack
//    weights). Each candidate plays short self-play matches against the current best (common
//    seeds, both seatings) and replaces it when it scores more on average.
// 2. Calibrates easy and medium aim noise so their hit rate on sampled throwing situations is a
//    set fraction of the hard bot's.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules, { STACK, HIDE_MIN, HIDE_MAX, simulate, speedOf, shakeDeg, gauss, angleTo, spotError, throwOrigin, W, D } from '../games/lagori/index.js';
import { decide, powerFor } from '../games/lagori/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'lagori', 'policy.json');

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Random legal mover: the baseline "random" opponent.
export function randomMove(view, id, rng) {
  if (view.phase === 'place') {
    const origin = view.ball ? throwOrigin(view.ball) : { x: 6, y: 15 };
    const others = Object.entries(view.pos).filter(([o]) => o !== id && view.team[o] === view.attack).map(([, p]) => p);
    for (let i = 0; i < 200; i++) {
      const a = rng() * Math.PI * 2, d = HIDE_MIN + rng() * (HIDE_MAX - HIDE_MIN);
      const x = Math.round((STACK.x + Math.cos(a) * d) * 100) / 100, y = Math.round((STACK.y + Math.sin(a) * d) * 100) / 100;
      if (!spotError(x, y, origin, others)) return { type: 'place', x, y };
    }
    return { type: 'place', x: STACK.x, y: STACK.y - 2 };
  }
  const lim = view.phase === 'knock' ? 60 : 180;
  return { type: 'throw', angle: Math.round((-lim + rng() * 2 * lim) * 10) / 10, power: Math.round((0.15 + rng() * 0.85) * 100) / 100 };
}

// One match. `agents` maps seat 0 / seat 1 to (view, id, rng) -> move. Returns team scores.
export function playMatch(agents, seed, { rounds = 4, players = 2 } = {}) {
  const rng = mulberry32(seed);
  const ids = ['p0', 'p1', 'p2', 'p3'].slice(0, players);
  let s = rules.setup({ players: ids, options: { rounds }, rng, now: 0 });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 2000) {
    const act = rules.actors(s);
    if (act.length) {
      const id = act[0];
      const team = s.team[id];
      const move = agents[team](rules.view(s, id), id, rng);
      if (rules.validate(s, id, move)) throw new Error(`illegal ${JSON.stringify(move)} (${rules.validate(s, id, move)})`);
      s = rules.apply(s, id, move, { rng, now: s.deadlineAt - 1 });
    } else s = rules.onDeadline(s, { rng, now: s.deadlineAt });
  }
  return { scores: s.scores.slice(), result: rules.result(s), state: s };
}

const botAgent = (level, P) => (view, id, rng) => decide(view, id, level, rng, P);

function compare(Pa, Pb, games, seed0) {
  let diff = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 2;
    const agents = seat ? [botAgent('hard', Pb), botAgent('hard', Pa)] : [botAgent('hard', Pa), botAgent('hard', Pb)];
    const { scores } = playMatch(agents, seed0 + (g >> 1), { rounds: 2 });
    diff += seat ? scores[1] - scores[0] : scores[0] - scores[1];
  }
  return diff / games;
}

function train(P0) {
  let best = JSON.parse(JSON.stringify(P0));
  const grid = {
    knockW: [0, 0.08, 0.15, 0.3, 0.6],
    arrive: [5.5, 6.5, 8, 10],
    hide0: [1, 3, 6],
    hide1: [0, 0.5, 1.5],
    hide2: [-0.5, 0, 0.5],
  };
  const get = (P, k) => (k.startsWith('hide') ? P.theta.hide[Number(k[4])] : P.theta[k]);
  const set = (P, k, v) => { const Q = JSON.parse(JSON.stringify(P)); if (k.startsWith('hide')) Q.theta.hide[Number(k[4])] = v; else Q.theta[k] = v; return Q; };
  let seed = 5000;
  for (let pass = 0; pass < 2; pass++) {
    for (const k of Object.keys(grid)) {
      for (const v of grid[k]) {
        if (v === get(best, k)) continue;
        const cand = set(best, k, v);
        const d = compare(cand, best, 24, seed);
        seed += 100;
        if (d > 0.25) { console.log(`pass ${pass} ${k}=${v} beats ${get(best, k)} by ${d.toFixed(2)}`); best = cand; }
      }
    }
  }
  return best;
}

// Throwing situations: a rebuilder somewhere legal, the ball somewhere outside the chalk circle.
function situations(n, seed) {
  const r = mulberry32(seed);
  const out = [];
  while (out.length < n) {
    const a = r() * Math.PI * 2, d = HIDE_MIN + r() * (HIDE_MAX - HIDE_MIN);
    const spot = { x: STACK.x + Math.cos(a) * d, y: STACK.y + Math.sin(a) * d };
    const ball = throwOrigin({ x: 0.3 + r() * (W - 0.6), y: 0.3 + r() * (D - 0.6) });
    if (spotError(Math.round(spot.x * 100) / 100, Math.round(spot.y * 100) / 100, ball, [])) continue;
    out.push({ spot, ball, seed: Math.floor(r() * 1e9) });
  }
  return out;
}

function hitRate(P, level, sits) {
  let hits = 0;
  for (const s of sits) {
    const rng = mulberry32(s.seed);
    const view = {
      phase: 'hit', actor: 'h', attack: 0, team: { r: 0, h: 1 }, standing: 3,
      pos: { r: { x: Math.round(s.spot.x * 100) / 100, y: Math.round(s.spot.y * 100) / 100 } }, ball: s.ball,
    };
    const m = decide(view, 'h', level, rng, P);
    const sim = simulate(s.ball.x, s.ball.y, m.angle + gauss(rng) * shakeDeg(m.power), speedOf(m.power), { players: [{ id: 'r', ...view.pos.r }] });
    if (sim.playerHit) hits++;
  }
  return hits / sits.length;
}

function calibrate(P, level, target, sits) {
  let lo = 0, hi = 20;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    const Q = JSON.parse(JSON.stringify(P));
    Q.levels[level].noise = mid;
    if (hitRate(Q, level, sits) > target) lo = mid; else hi = mid;
  }
  return Number(((lo + hi) / 2).toFixed(2));
}

export function evaluateLevels(P, games = 200, seed = 900) {
  const out = {};
  const pair = (name, A, B) => {
    let w = 0, l = 0, d = 0;
    for (let g = 0; g < games; g++) {
      const seat = g % 2;
      const agents = seat ? [B, A] : [A, B];
      const { scores } = playMatch(agents, seed + g, { rounds: 4 });
      const mine = seat ? scores[1] : scores[0], theirs = seat ? scores[0] : scores[1];
      if (mine > theirs) w++; else if (mine < theirs) l++; else d++;
    }
    out[name] = { win: w, loss: l, draw: d };
  };
  pair('hard-vs-easy', botAgent('hard', P), botAgent('easy', P));
  pair('hard-vs-random', botAgent('hard', P), randomMove);
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const t0 = Date.now();
  let P = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  if (!process.argv.includes('--eval')) {
    P = train(P);
    const sits = situations(300, 77);
    P.levels.hard.noise = 0.4;
    const hard = hitRate(P, 'hard', sits);
    P.levels.medium.noise = calibrate(P, 'medium', hard * 0.7, sits);
    P.levels.easy.noise = calibrate(P, 'easy', hard * 0.4, sits);
    console.log('hit rates: hard', hard.toFixed(3), 'medium', hitRate(P, 'medium', sits).toFixed(3), 'easy', hitRate(P, 'easy', sits).toFixed(3));
    fs.writeFileSync(OUT, JSON.stringify(P) + '\n');
    console.log(`trained in ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${OUT}`);
  }
  if (process.argv.includes('--eval') || process.argv.includes('--full')) console.log(evaluateLevels(P));
  else console.log(evaluateLevels(P, 40));
}
