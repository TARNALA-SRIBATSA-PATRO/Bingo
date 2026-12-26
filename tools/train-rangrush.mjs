// Offline self-play training for the Rang Rush bot.
//
//   node tools/train-rangrush.mjs [generations]
//
// The bot scores each legal action with a linear function of hand features (see games/rangrush/bot.js).
// This searches those weights with the cross-entropy method: each generation samples candidate weight
// vectors around the current mean and plays each against the current champion (heads-up and in
// three-player games, random option mixes, seats rotated); the mean moves towards the best
// candidates and replaces the champion only when it wins a fresh confirmation match. Fitness mixes
// the win rate against the champion and against a random player. Writes games/rangrush/policy.json.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game from '../games/rangrush/index.js';
import { chooseMove, FEATURES, DEFAULT_W } from '../games/rangrush/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'rangrush', 'policy.json');
const GENS = Number(process.argv[2]) || 25;
const POP = 18, ELITE = 5, GAMES = 240;

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261225);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

function randomMove(v, r) {
  const plays = [];
  for (const c of v.playable) plays.push(c === 'W' || c === 'T' ? { type: 'play', card: c, color: 'MPRL'[Math.floor(r() * 4)] } : { type: 'play', card: c });
  const pool = plays.length ? plays : [v.canDraw ? { type: 'draw' } : { type: 'pass' }];
  return pool[Math.floor(r() * pool.length)];
}

// brains: seat index -> weights object, or 'random'. Every brain calls its last card. Returns the
// round winner's seat index, or -1.
export function playGame(brains, seed, opts) {
  const r = mulberry32(seed);
  const ids = brains.map((_, i) => 'p' + i);
  let s = game.setup({ players: ids, options: { target: 0, turnTime: 20, ...opts }, rng: r, now: 0 });
  let now = 0;
  for (let step = 0; step < 1500 && s.phase === 'play'; step++) {
    const id = s.turn;
    const brain = brains[ids.indexOf(id)];
    const v = game.view(s, id);
    let mv = brain === 'random' ? randomMove(v, r) : chooseMove(v, id, brain, r, 0);
    if (mv.type === 'play' && v.hand.length === 2) mv = { ...mv, call: true };
    now += 1000;
    s = game.apply(s, id, mv, { rng: r, now });
  }
  if (s.phase === 'play') return -1;
  return ids.indexOf(s.roundWinner);
}

const randOpts = (r) => ({ stacking: r() < 0.7 ? 1 : 0 });

// Win rate of `cand` against `other` over `games` games: heads-up and three-handed (cand in one seat).
export function evaluate(cand, other, seed0, games = GAMES) {
  let wins = 0, played = 0, expect = 0;
  const r = mulberry32(seed0);
  for (let g = 0; g < games; g++) {
    const n = g % 3 === 2 ? 3 : 2;
    const seat = Math.floor(g / 3) % n;
    const brains = Array.from({ length: n }, (_, i) => (i === seat ? cand : other));
    const w = playGame(brains, seed0 * 1000 + g, randOpts(r));
    if (w >= 0) { played++; expect += 1 / n; if (w === seat) wins++; }
  }
  // Normalised so 0.5 means "as good as the opponent" whatever the table size.
  return played ? (wins / played) / (expect / played) / 2 : 0;
}

const fitness = (cand, champion, seed0, games = GAMES) =>
  0.6 * evaluate(cand, champion, seed0, games) + 0.4 * evaluate(cand, 'random', seed0 + 5, games);

const vec = (w) => FEATURES.map((k) => w[k]);
const unvec = (x) => Object.fromEntries(FEATURES.map((k, i) => [k, Math.round(x[i] * 1000) / 1000]));

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('train-rangrush.mjs')) {
  let mean = vec(DEFAULT_W);
  let sd = mean.map(() => 1.2);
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
    sd = sd.map((_, j) => Math.max(0.12, Math.sqrt(elite.reduce((a, c) => a + (c.x[j] - nm[j]) ** 2, 0) / ELITE) * 0.9 + 0.05));
    mean = nm.map((m, j) => 0.6 * m + 0.4 * mean[j]);
    const trial = unvec(mean);
    const conf = evaluate(trial, champion, 9000 + gen, 600);
    if (conf > 0.515) champion = trial;
    console.log(`gen ${gen + 1}/${GENS} best ${elite[0].fit.toFixed(3)} trial-vs-champion ${conf.toFixed(3)}${conf > 0.515 ? ' (new champion)' : ''}`);
  }
  const vsRandom = evaluate(champion, 'random', 777, 2000);
  const vsDefault = evaluate(champion, DEFAULT_W, 778, 2000);
  console.log('vs random', vsRandom.toFixed(3), 'vs default', vsDefault.toFixed(3));
  fs.writeFileSync(OUT, JSON.stringify({ w: champion, trained: { gens: GENS, vsRandom: Math.round(vsRandom * 1000) / 1000, vsDefault: Math.round(vsDefault * 1000) / 1000 } }));
  console.log('wrote', OUT);
}
