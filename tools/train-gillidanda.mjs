// Tunes the Gilli Danda bot by self-play against the real rules (games/gillidanda/index.js) and
// writes games/gillidanda/policy.json.
//
//   node tools/train-gillidanda.mjs           train and write policy.json, then a short evaluation
//   node tools/train-gillidanda.mjs --eval    only evaluate the saved policy (200 games per pairing)
//
// 1. Fictitious self-play for the fielding prior: the hard striker plays strikes against the
//    current prior; the prior moves toward where those strikes would have been caught (the running
//    average of each spot's catch rate), so captains learn where good strikers hit, and strikers learn (through their
//    belief, which starts from the same prior) where captains field. 6 iterations.
// 2. The weight of a striker's own history in fielding (historyW) by a small grid search on
//    catches per strike in self-play.
// 3. Calibrates each level's swing-timing error so its average strike on an open field hits a
//    target (hard 58, medium 40, easy 25 dandas).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules, { SPOTS, strike } from '../games/gillidanda/index.js';
import { botMove, decideStrike, planField } from '../games/gillidanda/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'gillidanda', 'policy.json');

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

const emptyView = { phase: 'strike', captain: 'c', striker: 's', shots: [] };

// Where a policy's hard strikes would be caught: catch count per spot over n strikes.
function catchMap(P, n, seed) {
  const r = mulberry32(seed);
  const hits = new Array(SPOTS.length).fill(0);
  for (let k = 0; k < n; k++) {
    const mv = decideStrike(emptyView, 'hard', r, P);
    for (let i = 0; i < SPOTS.length; i++) {
      const out = strike(mv, [i], mulberry32(seed * 31 + k), false);
      if (out.caught) hits[i] += 1;
    }
  }
  return hits.map(h => h / n);
}

function fieldPrior(P0) {
  let P = structuredClone(P0);
  P.prior = new Array(SPOTS.length).fill(1);
  const acc = new Array(SPOTS.length).fill(0);
  for (let it = 0; it < 6; it++) {
    const m = catchMap(P, 120, 500 + it);
    const total = m.reduce((a, b) => a + b, 0) || 1;
    // fictitious play: the prior is the average of every iteration's catch map (plus a floor),
    // which settles instead of chasing the latest best response
    for (let i = 0; i < acc.length; i++) acc[i] += (m[i] / total) * SPOTS.length;
    P.prior = acc.map(a => Number((0.3 + a / (it + 1)).toFixed(4)));
    console.log(`prior iteration ${it}: catch rate if every spot were fielded ${(total).toFixed(3)}`);
  }
  return P;
}

// Plays a match with agents [fn(view, id, rng)] per seat; returns totals and catches.
export function playMatch(agents, seed, players = 2, rounds = 2) {
  const ids = ['p0', 'p1', 'p2', 'p3'].slice(0, players);
  const rng = mulberry32(seed);
  let now = 0;
  let s = rules.setup({ players: ids, options: { rounds }, rng, now });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 400) {
    const acts = rules.actors(s);
    if (!acts.length) { now = s.deadlineAt; s = rules.onDeadline(s, { rng, now }); continue; }
    for (const id of acts) {
      const out = agents[ids.indexOf(id)](rules.view(s, id), id, rng);
      if (!out || rules.validate(s, id, out.move)) { now = s.deadlineAt; s = rules.onDeadline(s, { rng, now }); break; }
      s = rules.apply(s, id, out.move, { rng, now });
      if (s.phase !== 'strike') break;
    }
  }
  const caught = s.shots.filter(x => x.caught).length;
  return { totals: ids.map(id => s.totals[id]), result: rules.result(s), caught, shots: s.shotN };
}

const botAgent = (level, P) => (view, id, rng) => {
  if (P === undefined) return botMove(view, id, level, rng);
  if (view.striker === id && !view.struck) return { move: decideStrike(view, level, rng, P) };
  if (view.captain === id && !view.placed) return { move: { type: 'field', spots: planField(view, level, rng, P) } };
  return null;
};

export function randomMove(view, id, rng) {
  if (view.striker === id && !view.struck) {
    return { move: { type: 'strike', pop: Math.round(rng() * 100) / 100, timing: Math.round((rng() * 2 - 1) * 100) / 100, angle: Math.round(rng() * 72 - 36), power: Math.round((0.1 + rng() * 0.9) * 100) / 100 } };
  }
  if (view.captain === id && !view.placed) {
    const all = SPOTS.map((_, i) => i);
    const spots = [];
    while (spots.length < 3) spots.push(all.splice(Math.floor(rng() * all.length), 1)[0]);
    return { move: { type: 'field', spots } };
  }
  return null;
}

function tuneHistory(P0) {
  let best = null;
  for (const w of [0, 0.5, 1, 2, 4]) {
    const P = { ...structuredClone(P0), historyW: w };
    let caught = 0, shots = 0;
    for (let g = 0; g < 30; g++) {
      const m = playMatch([botAgent('hard', P), botAgent('hard', P)], 7000 + g);
      caught += m.caught; shots += m.shots;
    }
    const rate = caught / shots;
    console.log(`historyW ${w}: catches per strike ${rate.toFixed(3)}`);
    if (!best || rate > best.rate) best = { rate, w };
  }
  return { ...P0, historyW: best.w };
}

function meanOpenField(P, level, n, seed) {
  const r = mulberry32(seed);
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const mv = decideStrike({ ...emptyView, captain: null }, level, r, P);
    sum += strike(mv, [], mulberry32(seed + k), false).dandas;
  }
  return sum / n;
}

function calibrate(P, level, target) {
  let lo = 0.02, hi = 1.2;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    P.levels[level].timingSd = Number(mid.toFixed(3));
    if (meanOpenField(P, level, 160, 321) > target) lo = mid; else hi = mid;
  }
  P.levels[level].timingSd = Number(((lo + hi) / 2).toFixed(3));
  return P;
}

export function evaluateLevels(P, games = 200, seed = 900) {
  const out = {};
  const pair = (name, A, B) => {
    let w = 0, l = 0, d = 0;
    for (let g = 0; g < games; g++) {
      const seat = g % 2;
      const m = playMatch(seat ? [B, A] : [A, B], seed + g);
      const mine = m.totals[seat], theirs = m.totals[1 - seat];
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
    P = fieldPrior(P);
    P = tuneHistory(P);
    P = calibrate(P, 'hard', 58);
    P = calibrate(P, 'medium', 40);
    P = calibrate(P, 'easy', 25);
    for (const lv of ['easy', 'medium', 'hard']) console.log(lv, 'open-field mean', meanOpenField(P, lv, 300, 99).toFixed(1), 'timingSd', P.levels[lv].timingSd);
    fs.writeFileSync(OUT, JSON.stringify(P) + '\n');
    console.log(`trained in ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${OUT}`);
  }
  console.log(evaluateLevels(P, process.argv.includes('--eval') ? 200 : 40));
}
