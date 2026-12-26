// Fits the Math Duel bot's response-time and error model (games/math/policy.json).
//
// The bot solves every question exactly; what difficulty changes is how fast it answers and how
// often it slips. Each difficulty has two learned parameters, `speed` (log-time shift) and `err`
// (log error-rate multiplier). A cross-entropy policy search tunes them so that, against a
// simulated population of reference human players, the bot wins about:
//   easy 30 %   medium 50 %   hard 70 %       (draws count as half a win)
// Matches are played through the real rules module (games/math/index.js), mixed levels, 1v1,
// 10 questions, 15 s per question.
//
//   node tools/train-math.mjs            train and write policy.json
//   node tools/train-math.mjs --eval     only report the win rates of the current policy.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import rules from '../games/math/index.js';
import { botMove, sampleResponse, gauss, slip, solve, POLICY } from '../games/math/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'math', 'policy.json');

export const TARGETS = { easy: 0.3, medium: 0.5, hard: 0.7 };

// Shared operation table: median solve time (ms) per question kind for a typical person, and the
// chance of a slip. Both the bot and the reference humans use it; the bot's learned parameters and
// each human's personal skill shift it.
export const BASE = {
  readMs: 650,
  sigma: 0.35,
  sizeCoef: 0.35,
  ops: {
    add: { ms: 1700, err: 0.04 },
    sub: { ms: 2100, err: 0.06 },
    mul: { ms: 2300, err: 0.07 },
    div: { ms: 2700, err: 0.08 },
    square: { ms: 3000, err: 0.10 },
    pct: { ms: 4000, err: 0.12 },
    two: { ms: 4600, err: 0.14 },
  },
};

export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One reference human: a personal speed and accuracy drawn from the population.
function drawHuman(rng) {
  return { speed: 0.3 * gauss(rng), err: 0.5 * gauss(rng) };
}

function humanMove(view, human, rng) {
  const tokens = view.q.expr;
  const answer = solve(tokens);
  const r = sampleResponse(tokens, human, BASE, rng);
  return { ms: r.ms, value: r.wrong ? slip(tokens, answer, r.kind, rng) : answer };
}

// Plays one bot-vs-human match through the rules module. Returns 1 win, 0.5 draw, 0 loss.
export function playMatch(policy, difficulty, seed, opts = {}) {
  const rng = rngFrom(seed);
  const level = opts.level || ['easy', 'medium', 'hard'][Math.floor(rng() * 3)];
  const human = drawHuman(rng);
  let now = 1_000_000;
  let s = rules.setup({ players: ['bot', 'human'], options: { level, questions: 10, time: 15 }, rng, now });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 200) {
    if (s.phase === 'question') {
      const limit = s.endsAt - s.startedAt;
      const b = botMove(rules.view(s, 'bot'), 'bot', difficulty, rng, policy);
      const h = humanMove(rules.view(s, 'human'), human, rng);
      const events = [
        { id: 'bot', ms: b.thinkMs, value: b.move.answer },
        { id: 'human', ms: h.ms, value: h.value },
      ].filter((e) => e.ms < limit).sort((x, y) => x.ms - y.ms);
      const start = s.startedAt;
      for (const e of events) {
        if (s.phase !== 'question') break;
        s = rules.apply(s, e.id, { answer: e.value }, { rng, now: start + Math.round(e.ms) });
      }
      if (s.phase === 'question') s = rules.onDeadline(s, { rng, now: s.endsAt });
      now = s.endsAt;
    }
    s = rules.onDeadline(s, { rng, now: s.endsAt });
  }
  const r = rules.result(s);
  if (r.draw) return 0.5;
  return r.winners.includes('bot') ? 1 : 0;
}

export function winRate(policy, difficulty, n, seed0 = 1, opts) {
  let w = 0;
  for (let i = 0; i < n; i++) w += playMatch(policy, difficulty, seed0 + i * 7919, opts);
  return w / n;
}

function withParams(diff, p) {
  return { base: BASE, difficulty: { [diff]: p } };
}

// Cross-entropy search over (speed, err) for one difficulty.
function fit(diff, rng) {
  const target = TARGETS[diff];
  let mean = [0, 0];
  let sd = [0.6, 0.8];
  let best = null;
  for (let it = 0; it < 10; it++) {
    const pop = [];
    for (let k = 0; k < 16; k++) {
      const p = { speed: mean[0] + sd[0] * gauss(rng), err: mean[1] + sd[1] * gauss(rng) };
      const wr = winRate(withParams(diff, p), diff, 300, 1000 + it * 100000 + k * 1000);
      // Keep speed and accuracy moving together: a fast bot that keeps blundering feels odd.
      const score = Math.abs(wr - target) + 0.02 * Math.abs(p.speed - 0.6 * p.err);
      pop.push({ p, wr, score });
    }
    pop.sort((a, b) => a.score - b.score);
    const elite = pop.slice(0, 4);
    mean = [avg(elite.map((e) => e.p.speed)), avg(elite.map((e) => e.p.err))];
    sd = [Math.max(0.03, std(elite.map((e) => e.p.speed))), Math.max(0.05, std(elite.map((e) => e.p.err)))];
    if (!best || elite[0].score < best.score) best = elite[0];
    console.log(`${diff} iter ${it}: speed ${mean[0].toFixed(3)} err ${mean[1].toFixed(3)} best wr ${elite[0].wr.toFixed(3)}`);
  }
  // Settle on the converged mean if it is on target, else the best sample.
  const m = { speed: mean[0], err: mean[1] };
  const mwr = winRate(withParams(diff, m), diff, 1500, 777);
  const bwr = winRate(withParams(diff, best.p), diff, 1500, 777);
  const pickP = Math.abs(mwr - target) <= Math.abs(bwr - target) ? m : best.p;
  return { speed: round3(pickP.speed), err: round3(pickP.err) };
}

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const std = (a) => { const m = avg(a); return Math.sqrt(avg(a.map((x) => (x - m) ** 2))); };
const round3 = (x) => Math.round(x * 1000) / 1000;

export function report(policy, n = 3000) {
  const out = {};
  for (const d of ['easy', 'medium', 'hard']) out[d] = winRate(policy, d, n, 424242);
  return out;
}

async function main() {
  if (process.argv.includes('--eval')) {
    const r = report(POLICY);
    for (const d of Object.keys(r)) console.log(`${d}: bot wins ${(r[d] * 100).toFixed(1)} % (target ${TARGETS[d] * 100} %)`);
    return;
  }
  const rng = rngFrom(20261218);
  const difficulty = {};
  for (const d of ['easy', 'medium', 'hard']) difficulty[d] = fit(d, rng);
  const policy = { version: 1, targets: TARGETS, base: BASE, difficulty };
  const r = report(policy);
  policy.achieved = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round3(v)]));
  fs.writeFileSync(OUT, JSON.stringify(policy, null, 2) + '\n');
  for (const d of Object.keys(r)) console.log(`${d}: bot wins ${(r[d] * 100).toFixed(1)} % (target ${TARGETS[d] * 100} %)`);
  console.log(`wrote ${OUT}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
