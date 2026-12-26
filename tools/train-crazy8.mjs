// Offline self-play training for the Crazy Eights bot.
//
//   node tools/train-crazy8.mjs [generations]
//
// The bot scores each legal action with a linear function of hand features (see games/crazy8/bot.js).
// This searches those weights with the cross-entropy method: each generation samples candidate weight
// vectors around the current mean, plays each against the current champion (heads-up, random option
// mixes, seats alternated), and moves the mean towards the best candidates. Fitness is
// the candidate's win rate. Writes games/crazy8/policy.json and prints win rates vs random and vs the
// untrained default weights.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game from '../games/crazy8/index.js';
import { chooseMove, FEATURES, DEFAULT_W } from '../games/crazy8/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'crazy8', 'policy.json');
const GENS = Number(process.argv[2]) || 30;
const POP = 20, ELITE = 5, GAMES = 300;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261225);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

// brains: seat index -> weights object, or 'random'. Returns winner seat index (round winner) or -1.
export function playGame(brains, seed, opts) {
  const r = mulberry32(seed);
  const ids = brains.map((_, i) => 'p' + i);
  let s = game.setup({ players: ids, options: { rounds: 1, turnTime: 15, ...opts }, rng: r, now: 0 });
  let now = 0;
  for (let step = 0; step < 900 && s.phase === 'play'; step++) {
    const id = s.turn;
    const brain = brains[ids.indexOf(id)];
    const v = game.view(s, id);
    let mv;
    if (brain === 'random') {
      const legal = [];
      for (const c of v.playable) legal.push(c.slice(0, -1) === '8' ? { type: 'play', card: c, suit: 'SHDC'[Math.floor(r() * 4)] } : { type: 'play', card: c });
      if (v.canDraw) legal.push({ type: 'draw' });
      if (v.canPass) legal.push({ type: 'pass' });
      // random player always plays when it can (a draw only when stuck)
      const plays = legal.filter((m) => m.type === 'play');
      const pool = plays.length ? plays : legal;
      mv = pool[Math.floor(r() * pool.length)];
    } else mv = chooseMove(v, id, brain, r, 0);
    now += 1000;
    s = game.apply(s, id, mv, { rng: r, now });
  }
  if (s.phase === 'play') return -1;
  return ids.indexOf(s.roundWinner);
}

function randOpts(r) {
  return { power: r() < 0.8 ? 1 : 0, drawUntil: r() < 0.25 ? 1 : 0 };
}

// Win rate of `cand` (seat rotated) against `others` brains over GAMES games.
function evaluate(cand, other, seed0, games = GAMES) {
  let wins = 0, played = 0;
  const r = mulberry32(seed0);
  for (let g = 0; g < games; g++) {
    const seat = g % 2;
    const brains = seat ? [other, cand] : [cand, other];
    const w = playGame(brains, seed0 * 1000 + g, randOpts(r));
    if (w >= 0) { played++; if (w === seat) wins++; }
  }
  return wins / Math.max(1, played);
}

// Fitness mixes the win rate against the champion and against a random player (both heads-up).
const fitness = (cand, champion, seed0, games = GAMES) =>
  0.5 * evaluate(cand, champion, seed0, games) + 0.5 * evaluate(cand, 'random', seed0 + 5, games);

const vec = (w) => FEATURES.map((k) => w[k]);
const unvec = (x) => Object.fromEntries(FEATURES.map((k, i) => [k, Math.round(x[i] * 1000) / 1000]));

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('train-crazy8.mjs')) {
  let mean = vec(DEFAULT_W);
  let sd = mean.map(() => 1.5);
  let champion = unvec(mean);
  for (let gen = 0; gen < GENS; gen++) {
    const cands = [];
    for (let i = 0; i < POP; i++) {
      const x = i === 0 ? mean : mean.map((m, j) => m + gauss() * sd[j]);
      const w = unvec(x);
      cands.push({ x, w, fit: fitness(w, champion, 100 + gen) });
    }
    cands.sort((a, b) => b.fit - a.fit);
    const elite = cands.slice(0, ELITE);
    const nm = mean.map((_, j) => elite.reduce((a, c) => a + c.x[j], 0) / ELITE);
    sd = sd.map((_, j) => Math.max(0.15, Math.sqrt(elite.reduce((a, c) => a + (c.x[j] - nm[j]) ** 2, 0) / ELITE) * 0.9 + 0.05));
    mean = nm.map((m, j) => 0.6 * m + 0.4 * mean[j]);
    // Confirm on fresh games before replacing the champion.
    const trial = unvec(mean);
    const conf = fitness(trial, champion, 9000 + gen, 600);
    const cur = fitness(champion, champion, 9000 + gen, 600);
    if (conf > cur) champion = trial;
    console.log(`gen ${gen + 1}/${GENS} best ${elite[0].fit.toFixed(3)} trial ${conf.toFixed(3)} champion ${cur.toFixed(3)}`);
  }
  const vsRandom = evaluate(champion, 'random', 777, 3000);
  const vsDefault = evaluate(champion, DEFAULT_W, 778, 3000);
  console.log('vs random', vsRandom.toFixed(3), 'vs default', vsDefault.toFixed(3));
  fs.writeFileSync(OUT, JSON.stringify({ w: champion, trained: { gens: GENS, vsRandom, vsDefault } }));
  console.log('wrote', OUT);
}
