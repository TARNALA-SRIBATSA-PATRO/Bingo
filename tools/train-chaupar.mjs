// Offline self-play training for the hard Chaupar bot (REINFORCE with a baseline).
// The policy is a softmax over a linear score of move features (games/chaupar/bot.js moveFeatures).
// Self-play: games among the learner and a pool of opponents (frozen copies of itself, the simple
// heuristic and random movers), mostly with four pieces each, some with two. Reward per game:
// +1 for a win, -1/(n-1) otherwise. Seeded, so a run is reproducible. Writes games/chaupar/policy.json.
//
//   node tools/train-chaupar.mjs [games=6000] [seed=7]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game, { stepInPlace, simpleChoice } from '../games/chaupar/index.js';
import { moveFeatures, N_FEATURES, FEATURES, hardChoice } from '../games/chaupar/bot.js';

const GAMES = Number(process.argv[2]) || 6000;
const SEED = Number(process.argv[3]) || 7;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Plays one game; `pickers[i](state, pid, legal)` returns a piece. Returns the final state.
export function playGame(pickers, rng, options = {}) {
  const ids = pickers.map((_, i) => 'p' + i);
  const s = game.setup({ players: ids, options, rng, now: 0 });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 50000) {
    const pid = s.turn;
    if (s.phase === 'throw') { stepInPlace(s, pid, { type: 'throw' }, rng); continue; }
    const piece = pickers[ids.indexOf(pid)](s, pid, s.legal);
    stepInPlace(s, pid, { type: 'move', piece }, rng);
  }
  return s;
}

export const randomPick = (rng) => (s, pid, legal) => legal[Math.floor(rng() * legal.length)];
export const heuristicPick = (s, pid, legal) => simpleChoice(s, pid, legal, s.throw.value, s.throw.grace);
export const greedyPick = (w) => (s, pid, legal) => hardChoice(s, pid, legal, s.throw.value, s.throw.grace, w);

function train() {
  const rng = mulberry32(SEED);
  const w = new Array(N_FEATURES).fill(0);
  const m = new Array(N_FEATURES).fill(0), v = new Array(N_FEATURES).fill(0); // Adam
  const lr = 0.02, b1 = 0.9, b2 = 0.999, tau = 0.5;
  let baseline = 0, step = 0;
  for (let g = 0; g < GAMES; g++) {
    const trace = [];
    const learner = (s, pid, legal) => {
      if (legal.length === 1) return legal[0];
      const fs_ = legal.map((i) => moveFeatures(s, pid, i, s.throw.value, s.throw.grace));
      const sc = fs_.map((f) => f.reduce((a, x, k) => a + x * w[k], 0) / tau);
      const mx = Math.max(...sc);
      const ex = sc.map((x) => Math.exp(x - mx));
      const z = ex.reduce((a, b) => a + b, 0);
      const pr = ex.map((x) => x / z);
      let r = rng(), j = 0;
      while (j < pr.length - 1 && (r -= pr[j]) > 0) j++;
      const grad = new Array(N_FEATURES).fill(0);
      for (let k = 0; k < N_FEATURES; k++) {
        let e = 0;
        for (let a = 0; a < legal.length; a++) e += pr[a] * fs_[a][k];
        grad[k] = (fs_[j][k] - e) / tau;
      }
      trace.push(grad);
      return legal[j];
    };
    const opp = () => {
      const r = rng();
      if (r < 0.45) return heuristicPick;
      if (r < 0.85) return greedyPick(w.slice());
      return randomPick(rng);
    };
    const n = rng() < 0.6 ? 2 : 4;
    const pickers = [learner];
    for (let i = 1; i < n; i++) pickers.push(opp());
    const rot = Math.floor(rng() * n);
    const seated = pickers.slice(rot).concat(pickers.slice(0, rot));
    const options = { pieces: rng() < 0.3 ? 2 : 4, shells: rng() < 0.6 ? 6 : 7 };
    const s = playGame(seated, rng, options);
    const me = 'p' + seated.indexOf(learner);
    const R = (s.winners || []).includes(me) ? 1 : -1 / (n - 1);
    const adv = R - baseline;
    baseline += 0.01 * (R - baseline);
    if (!trace.length) continue;
    const G = new Array(N_FEATURES).fill(0);
    for (const gr of trace) for (let k = 0; k < N_FEATURES; k++) G[k] += gr[k];
    step++;
    for (let k = 0; k < N_FEATURES; k++) {
      const gk = (adv * G[k]) / Math.sqrt(trace.length);
      m[k] = b1 * m[k] + (1 - b1) * gk;
      v[k] = b2 * v[k] + (1 - b2) * gk * gk;
      const mh = m[k] / (1 - b1 ** step), vh = v[k] / (1 - b2 ** step);
      w[k] += lr * mh / (Math.sqrt(vh) + 1e-8);
    }
    if ((g + 1) % 1000 === 0) console.log(`game ${g + 1}`, w.map((x) => x.toFixed(2)).join(' '));
  }
  return w;
}

// Win rate of the greedy policy (2 players, seats alternate) against `oppMaker` opponents.
export function evaluate(w, oppMaker, games, seed, options = {}) {
  const rng = mulberry32(seed);
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 2;
    const pickers = [0, 1].map((i) => (i === seat ? greedyPick(w) : oppMaker(rng)));
    const s = playGame(pickers, rng, options);
    if ((s.winners || []).includes('p' + seat)) wins++;
  }
  return wins / games;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const t0 = Date.now();
  const w = train();
  const r = (x) => Math.round(x * 1000) / 1000;
  const evals = {
    vsRandom: evaluate(w, (rng) => randomPick(rng), 200, 101, { pieces: 4 }),
    vsRandom2: evaluate(w, (rng) => randomPick(rng), 200, 404, { pieces: 2 }),
    vsMedium: evaluate(w, () => heuristicPick, 200, 202, { pieces: 4 }),
  };
  console.log('eval', evals, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const out = {
    version: 1,
    method: 'REINFORCE self-play, linear softmax policy over move features',
    games: GAMES, seed: SEED,
    features: FEATURES,
    weights: w.map(r),
    eval: Object.fromEntries(Object.entries(evals).map(([k, x]) => [k, r(x)])),
  };
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'chaupar', 'policy.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  console.log('wrote', file);
}
