// Tunes the darts bot (games/darts/bot.js) against the real engine and writes games/darts/policy.json.
//
//   node tools/train-darts.mjs           calibrate and write policy.json, then evaluate
//   node tools/train-darts.mjs --eval    only evaluate the saved policy
//
// The bot's aim choice is a shot search (dynamic programming over the engine's own landing model),
// so what is learned here is how much aim noise each level adds so that it plays like a person of
// that level. For each level we search (bisection) the extra aim noise whose 3-dart average, over
// thousands of simulated visits at 501 through the real rules with the 'normal' hand, matches the
// target: easy about 26, medium about 38, hard about 56 (a strong club player). Then 200-game matches are played:
// hard vs easy and hard vs a random thrower, in 501 and Around the Clock.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/darts/index.js';
import { botMove, chooseAim, finishTable } from '../games/darts/bot.js';
import { HAND_SIGMA } from '../games/darts/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'darts', 'policy.json');
const TARGET_AVG = { easy: 26, medium: 38, hard: 56 };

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

function gauss(r) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
}

// A thrower with a given extra aim noise (mm), using the bot's aim search.
function noisyPlayer(noise) {
  return (view, id, r) => {
    const hand = view.sigma;
    const aim = chooseAim(view, id, Math.sqrt(hand * hand + noise * noise));
    const c = (v) => Math.max(-224, Math.min(224, v));
    return { type: 'throw', x: c(aim.x + gauss(r) * noise), y: c(aim.y + gauss(r) * noise) };
  };
}
const levelPlayer = (level) => (view, id, r) => botMove(view, id, level, r).move;
const randomPlayer = () => (view, id, r) => {
  const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 170;
  return { type: 'throw', x: d * Math.sin(a), y: d * Math.cos(a) };
};

// Plays one game through the real rules. players: { id: policyFn }.
export function playGame(pol, options, seed) {
  const ids = Object.keys(pol);
  const r = mulberry32(seed);
  let now = 1000;
  let s = rules.setup({ players: ids, options, rng: r, now });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 20000) {
    const actors = rules.actors(s);
    if (actors.length) {
      const id = actors[0];
      const move = pol[id](rules.view(s, id), id, r);
      now += 10;
      s = rules.apply(s, id, move, { rng: r, now });
    } else {
      now = s.deadlineAt;
      s = rules.onDeadline(s, { rng: r, now });
    }
  }
  return { result: rules.result(s), state: s };
}

// 3-dart average of a thrower over solo 501 legs (busts count as 0).
function threeDartAvg(fn, legs = 120, seed = 1) {
  let points = 0, visits = 0;
  for (let i = 0; i < legs; i++) {
    const { state } = playGame({ p: fn }, { mode: '501', hand: 'normal' }, seed + i);
    for (const v of state.history.p) { points += v.total; visits += 1; }
    // history keeps the last few visits only; count the rest from the score
    const all = state.visits.p;
    if (all > state.history.p.length) {
      const scored = 501 - state.remaining.p;
      const shown = state.history.p.reduce((a, v) => a + v.total, 0);
      points += scored - shown; visits += all - state.history.p.length;
    }
  }
  return points / Math.max(1, visits);
}

function calibrate(target) {
  let lo = 0, hi = 60;
  for (let k = 0; k < 11; k++) {
    const mid = (lo + hi) / 2;
    const avg = threeDartAvg(noisyPlayer(mid), 60, 77);
    if (avg > target) lo = mid; else hi = mid;
  }
  return Math.round(((lo + hi) / 2) * 10) / 10;
}

export function match(a, b, mode, n = 200, seed = 5) {
  let wa = 0, wb = 0, d = 0;
  for (let i = 0; i < n; i++) {
    const flip = i % 2 === 1; // alternate who throws first
    const pol = flip ? { B: b, A: a } : { A: a, B: b };
    const { result } = playGame(pol, { mode, legs: 1 }, seed + i * 31);
    if (result.draw) d++;
    else if (result.winners.includes('A')) wa++;
    else if (result.winners.includes('B')) wb++;
  }
  return { a: wa, b: wb, draw: d, rate: wa / n };
}

function evaluate() {
  const out = {};
  for (const mode of ['501', 'clock']) {
    out[mode] = {
      hardVsEasy: match(levelPlayer('hard'), levelPlayer('easy'), mode),
      hardVsRandom: match(levelPlayer('hard'), randomPlayer(), mode),
      mediumVsEasy: match(levelPlayer('medium'), levelPlayer('easy'), mode),
    };
  }
  for (const lv of ['easy', 'medium', 'hard']) out[`avg_${lv}`] = Math.round(threeDartAvg(levelPlayer(lv), 80, 900) * 10) / 10;
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t0 = Date.now();
  if (!process.argv.includes('--eval')) {
    const noise = { easy: calibrate(TARGET_AVG.easy), medium: calibrate(TARGET_AVG.medium), hard: calibrate(TARGET_AVG.hard) };
    // Solved expected-darts tables for every hand option and level (values for 2..501, 1 decimal).
    const tables = {};
    for (const [hand, hs] of Object.entries(HAND_SIGMA)) {
      for (const [lv, n] of Object.entries(noise)) {
        const E = finishTable(Math.sqrt(hs * hs + n * n));
        tables[`${hand}:${lv}`] = Array.from(E, (v, i) => (i < 2 ? (i ? 1e6 : 0) : Math.round(v * 10) / 10));
      }
    }
    fs.writeFileSync(OUT, JSON.stringify({ noise, targets: TARGET_AVG, trainedOn: '501, normal hand', tables }) + '\n');
    console.log('noise', noise);
    console.log('wrote', OUT, '- re-run with --eval to measure the saved policy');
  } else {
    console.log(JSON.stringify(evaluate(), null, 1));
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
