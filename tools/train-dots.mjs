#!/usr/bin/env node
/**
 * train-dots.mjs
 * Learns the Dots and Boxes hard bot's value weights by self-play and writes games/dots/policy.json.
 *
 * The hard bot's tactics (take free boxes, never draw a third side while a safe line exists,
 * chain counting and the double-cross in the endgame) are fixed. What it learns is how to choose
 * among safe lines: each candidate is scored with weights . features(board after the line)
 * (games/dots/bot.js FEATURES), which in practice teaches it to steer the parity of the chain
 * fight so that the opponent is the one forced to open the first long chain.
 *
 * Training samples safe lines from a softmax over those scores and follows the Monte Carlo policy
 * gradient (REINFORCE): after each game every sampled decision is pushed by
 * (return - baseline) * (x_chosen - E[x]). Return: +1 win, -1 loss, 0 draw. A running mean of the
 * return per opponent is the baseline. Opponents: the learner itself, the hard bot with its current
 * greedy weights, the medium bot and a greedy baseline. Seeded, so runs are reproducible.
 *
 * Usage: node tools/train-dots.mjs [--episodes 30000] [--seed 7] [--eval 600] [--out path]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game from '../games/dots/index.js';
import {
  botMove, fromView, features, score, hardLine, safeLines, captureLines, greedyLine, randomLine,
  setWeights, FEATURES, F,
} from '../games/dots/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = { episodes: 30000, seed: 7, eval: 600, out: path.join(here, '..', 'games', 'dots', 'policy.json') };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k in args) args[k] = k === 'out' ? process.argv[i + 1] : Number(process.argv[i + 1]);
}

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Agents: (view, id, rng) -> move
const agentFor = (kind, w) => (view, id, rng) => {
  if (kind === 'greedy' || kind === 'random') {
    const bd = fromView(view);
    const l = kind === 'greedy' ? greedyLine(bd, rng) : randomLine(bd, rng);
    const m = bd.g.moves[l];
    return { o: m.o, r: m.r, c: m.c };
  }
  return botMove(view, id, kind, rng, w ? { weights: w } : {}).move;
};

export function playGame(agents, size, rng) {
  const ids = agents.map((_, i) => 'p' + i);
  let s = game.setup({ players: ids, options: { size }, now: 0 });
  while (!s.over) {
    const id = s.turn;
    const mv = agents[ids.indexOf(id)](game.view(s, id), id, rng);
    s = game.apply(s, id, mv, { rng, now: 0 });
  }
  return game.result(s);
}

const softmaxPick = (scores, T, rng) => {
  const mx = Math.max(...scores);
  const e = scores.map((s) => Math.exp((s - mx) / T));
  const z = e.reduce((a, b) => a + b, 0);
  let u = rng() * z;
  for (let i = 0; i < e.length; i++) { u -= e[i]; if (u <= 0) return { i, p: e.map((x) => x / z) }; }
  return { i: e.length - 1, p: e.map((x) => x / z) };
};

function learnerAgent(w, trace, T) {
  return (view, id, rng) => {
    const bd = fromView(view);
    let l;
    if (!captureLines(bd).length && safeLines(bd).length) {
      const safe = safeLines(bd);
      const first = view.active[0] === id;
      const xs = safe.map((s) => features(bd, s, first));
      const { i, p } = softmaxPick(xs.map((x) => score(x, w)), T, rng);
      const g = Array(F).fill(0);
      for (let k = 0; k < xs.length; k++) for (let f = 0; f < F; f++) g[f] -= p[k] * xs[k][f];
      for (let f = 0; f < F; f++) g[f] += xs[i][f];
      trace.push(g);
      l = safe[i];
    } else l = hardLine(bd, view, id, rng, { weights: w });
    const m = bd.g.moves[l];
    return { o: m.o, r: m.r, c: m.c };
  };
}

export function winRate(a, b, games, size, seed) {
  const rng = makeRng(seed);
  let w = 0, d = 0;
  for (let i = 0; i < games; i++) {
    const swap = i % 2 === 1;
    const res = playGame(swap ? [b, a] : [a, b], size, rng);
    const me = swap ? 'p1' : 'p0';
    if (res.draw && res.winners.includes(me)) d++;
    else if (res.winners.includes(me)) w++;
  }
  return { win: w / games, draw: d / games };
}

function train() {
  const rng = makeRng(args.seed);
  const w = Array(F).fill(0);
  const base = {};
  const T = 0.25;
  const t0 = Date.now();
  for (let ep = 1; ep <= args.episodes; ep++) {
    const lr = 0.05 * (1 - ep / args.episodes) + 0.005;
    const size = [3, 4, 4, 5][Math.floor(rng() * 4)];
    const oppKind = ['self', 'hard', 'medium', 'greedy'][Math.floor(rng() * 4)];
    const tA = [], tB = [];
    const A = learnerAgent(w, tA, T);
    const B = oppKind === 'self' ? learnerAgent(w, tB, T) : agentFor(oppKind, oppKind === 'hard' ? w.slice() : null);
    const swap = rng() < 0.5;
    const res = playGame(swap ? [B, A] : [A, B], size, rng);
    const idA = swap ? 'p1' : 'p0', idB = swap ? 'p0' : 'p1';
    const ret = (id) => (res.draw && res.winners.includes(id) ? 0 : res.winners.includes(id) ? 1 : -1);
    const upd = (trace, R) => {
      const key = oppKind;
      const b = base[key] ?? 0;
      base[key] = b + 0.01 * (R - b);
      const adv = R - b;
      for (const g of trace) for (let f = 0; f < F; f++) w[f] += (lr * adv * g[f]) / Math.max(1, trace.length / 4);
    };
    upd(tA, ret(idA));
    if (oppKind === 'self') upd(tB, ret(idB));
    if (ep % 5000 === 0) console.log(`episode ${ep}  ${((Date.now() - t0) / 1000).toFixed(1)}s  weights ${w.map((x) => x.toFixed(3)).join(' ')}`);
  }
  return w;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const w = train();
  const zero = Array(F).fill(0);
  const E = args.eval;
  const learned = agentFor('hard', w), plain = agentFor('hard', zero);
  const evals = {
    learnedVsUntrained4x4: winRate(learned, plain, E, 4, 101),
    learnedVsUntrained5x5: winRate(learned, plain, E, 5, 102),
    hardVsGreedy4x4: winRate(learned, agentFor('greedy'), E, 4, 103),
    hardVsMedium4x4: winRate(learned, agentFor('medium'), E, 4, 104),
    mediumVsRandom4x4: winRate(agentFor('medium'), agentFor('random'), E, 4, 105),
  };
  console.log(JSON.stringify(evals, null, 1));
  const out = {
    version: 1,
    trainedWith: `tools/train-dots.mjs --episodes ${args.episodes} --seed ${args.seed}`,
    features: FEATURES,
    weights: w.map((x) => Math.round(x * 10000) / 10000),
    eval: Object.fromEntries(Object.entries(evals).map(([k, v]) => [k, { win: +v.win.toFixed(3), draw: +v.draw.toFixed(3) }])),
  };
  fs.writeFileSync(args.out, JSON.stringify(out, null, 1) + '\n');
  setWeights(out.weights);
  console.log('wrote', args.out);
}
