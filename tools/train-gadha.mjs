// Offline self-play training for the Gadha bot.
//
//   node tools/train-gadha.mjs [seconds]      (default 180 s of search, well under 10 minutes)
//
// The bot scores each legal card with three small linear models (lead, follow suit, cut; see
// games/gadha/bot.js). This tunes those weights with the cross-entropy method: each generation
// samples candidate weight sets around the current mean and plays each one in one seat of
// one-round games against a table of the current champion (self-play) and the hand-set medium
// weights, at 3 to 6 players, with the same deals for every candidate. Fitness is how often the
// candidate is NOT the Gadha. The mean moves towards the best candidates; a new champion replaces
// the old one only when it beats it on a fresh set of deals. Writes games/gadha/policy.json and
// prints the final rates against easy, random and medium tables over 200 games each.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/gadha/index.js';
import { chooseWith, chooseCard, FEATURES, DEFAULT_WEIGHTS } from '../games/gadha/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'gadha', 'policy.json');
const BUDGET_S = Math.min(540, Math.max(10, Number(process.argv[2]) || 180));
const POP = 12;
const ELITE = 4;
const GAMES = 200;

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// brains[i]: a weights object, or 'easy' | 'medium' | 'random'. One round; returns the Gadha's seat or -1.
export function playRound(brains, seed) {
  const r = mulberry32(seed);
  const ids = brains.map((_, i) => 'p' + i);
  let s = rules.setup({ players: ids, options: { rounds: 1 }, rng: r, now: 0 });
  for (let step = 0; step < 20000 && s.phase !== 'over'; step++) {
    if (s.phase !== 'play') { s = rules.onDeadline(s, { rng: r, now: 0 }); continue; }
    const id = s.turn;
    const b = brains[ids.indexOf(id)];
    const v = rules.view(s, id);
    const card = typeof b === 'string' ? chooseCard(v, id, b, r) : chooseWith(b, v, id);
    s = rules.apply(s, id, { type: 'play', card }, { rng: r, now: 0 });
  }
  const g = s.history[0]?.gadha;
  return g ? ids.indexOf(g) : -1;
}

// Rate (0..1) of rounds the brain in one seat is not the Gadha, against `others`.
export function safeRate(brain, others, games, seed0) {
  let safe = 0;
  for (let g = 0; g < games; g++) {
    const n = 3 + (g % 4);
    const seat = Math.floor(g / 4) % n;
    const brains = [];
    for (let i = 0; i < n; i++) brains.push(i === seat ? brain : (typeof others === 'function' ? others(i, g) : others));
    if (playRound(brains, seed0 + g) !== seat) safe++;
  }
  return safe / games;
}

const flat = w => [...w.lead, ...w.follow, ...w.cut];
const unflat = a => {
  const L = FEATURES.lead.length;
  const F = FEATURES.follow.length;
  return { lead: a.slice(0, L), follow: a.slice(L, L + F), cut: a.slice(L + F) };
};
const round3 = w => ({ lead: w.lead.map(x => Math.round(x * 1000) / 1000), follow: w.follow.map(x => Math.round(x * 1000) / 1000), cut: w.cut.map(x => Math.round(x * 1000) / 1000) });

async function main() {
  const rng = mulberry32(20261225);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  let mean = flat(DEFAULT_WEIGHTS);
  let sd = mean.map(() => 1);
  let champ = DEFAULT_WEIGHTS;
  const start = Date.now();
  let gen = 0;
  const table = (i, g) => ((g + i) % 2 ? champ : 'medium');
  while ((Date.now() - start) / 1000 < BUDGET_S) {
    gen++;
    const seed0 = 1000 + gen * 10007;
    const cands = [];
    for (let k = 0; k < POP; k++) {
      const a = mean.map((m, i) => m + sd[i] * gauss());
      const w = unflat(a);
      cands.push({ a, w, fit: safeRate(w, table, GAMES, seed0) });
    }
    cands.sort((x, y) => y.fit - x.fit);
    const elite = cands.slice(0, ELITE);
    mean = mean.map((_, i) => elite.reduce((n, c) => n + c.a[i], 0) / ELITE);
    sd = sd.map((_, i) => Math.max(0.08, Math.sqrt(elite.reduce((n, c) => n + (c.a[i] - mean[i]) ** 2, 0) / ELITE)));
    // Champion check on fresh deals: the mean against the current champion's own rate.
    const meanW = unflat(mean);
    const seedC = 900000 + gen * 7919;
    const fm = safeRate(meanW, table, 400, seedC);
    const fc = safeRate(champ, table, 400, seedC);
    if (fm > fc) champ = meanW;
    console.log(`gen ${gen}: best ${elite[0].fit.toFixed(3)}  mean ${fm.toFixed(3)} vs champion ${fc.toFixed(3)}${fm > fc ? '  (new champion)' : ''}  ${((Date.now() - start) / 1000).toFixed(0)} s`);
  }
  const best = round3(champ);
  const N = 200;
  const vsEasy = safeRate(best, 'easy', N, 5_000_000);
  const vsRandom = safeRate(best, 'random', N, 6_000_000);
  const vsMedium = safeRate(best, 'medium', N, 7_000_000);
  const medVsEasy = safeRate('medium', 'easy', N, 5_000_000);
  const fair = [3, 4, 5, 6].reduce((n, k) => n + (k - 1) / k, 0) / 4;
  const out = {
    version: 1,
    trainedBy: 'tools/train-gadha.mjs',
    generations: gen,
    safeRate: { vsEasy, vsRandom, vsMedium, mediumVsEasy: medVsEasy, fairShare: Math.round(fair * 1000) / 1000, games: N },
    weights: best,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  console.log(`hard not-gadha rate over ${N} one-round games (3-6 players, fair share ${(fair * 100).toFixed(1)} percent):`);
  console.log(`  vs easy ${(vsEasy * 100).toFixed(1)}  vs random ${(vsRandom * 100).toFixed(1)}  vs medium ${(vsMedium * 100).toFixed(1)}; medium vs easy ${(medVsEasy * 100).toFixed(1)}`);
  console.log(`wrote ${OUT}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
