// Self-play training of the mahjong bot (games/mahjong/policy.json): a cross-entropy search over the
// pair-scoring weights (pairs cleared per deal), then pace calibration and race win rates.
// Usage: node tools/train-mahjong.mjs
import rules from '../games/mahjong/index.js';
import { botMove, POLICY } from '../games/mahjong/bot.js';
import { seededRng } from '../games/puzzlekit/race.js';
import { deal, reshuffle, bestPair, geometry, openPairs, LAYOUT_IDS } from '../games/mahjong/field.js';
import { calibrate } from './puzzle-bench.mjs';

const GENERATIONS = 14;
const POP = 30;
const KEEP = 7;
const DEALS = 30;

function cleared(weights, seed) {
  const layout = LAYOUT_IDS[seed % LAYOUT_IDS.length];
  const rng = seededRng(seed);
  let { tiles } = deal(layout, rng);
  let pairs = 0;
  let shuffles = 3;
  while (pairs < 72) {
    const pair = bestPair(layout, tiles, weights);
    if (pair) {
      tiles = [...tiles];
      tiles[pair[0]] = -1;
      tiles[pair[1]] = -1;
      pairs += 1;
      continue;
    }
    const next = shuffles > 0 ? reshuffle(layout, tiles, rng) : null;
    if (!next) break;
    tiles = next;
    shuffles -= 1;
  }
  return { pairs, shuffles, done: pairs === 72 };
}

function score(weights, from, n) {
  let sum = 0;
  let done = 0;
  for (let s = from; s < from + n; s += 1) {
    const r = cleared(weights, s);
    sum += r.pairs + (r.done ? 6 + 2 * r.shuffles : 0);
    done += r.done ? 1 : 0;
  }
  return { fit: sum / n, done: done / n };
}

const rng = seededRng(2026);
const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
let mean = [...POLICY.weights];
let sd = mean.map(() => 1.5);
const start = Date.now();
for (let gen = 0; gen < GENERATIONS && Date.now() - start < 5 * 60000; gen += 1) {
  const pop = Array.from({ length: POP }, () => mean.map((m, k) => m + sd[k] * gauss()));
  const ranked = pop.map((w) => ({ w, ...score(w, 5000 + gen * DEALS, DEALS) })).sort((a, b) => b.fit - a.fit).slice(0, KEEP);
  mean = mean.map((_, k) => ranked.reduce((s, r) => s + r.w[k], 0) / KEEP);
  sd = sd.map((_, k) => Math.sqrt(ranked.reduce((s, r) => s + (r.w[k] - mean[k]) ** 2, 0) / KEEP) + 0.15);
  console.log(`generation ${gen + 1}: fit ${ranked[0].fit.toFixed(1)}, cleared ${(100 * ranked[0].done).toFixed(0)}%`);
}
const before = score(POLICY.weights, 90000, 200);
const after = score(mean, 90000, 200);
console.log(`held-out clear rate: start ${(100 * before.done).toFixed(1)}%, trained ${(100 * after.done).toFixed(1)}%`);
if (after.fit > before.fit) POLICY.weights = mean.map((v) => +v.toFixed(3));
POLICY.trained = { deals: DEALS * POP, clearRate: +Math.max(before.done, after.done).toFixed(3) };

calibrate({
  id: 'mahjong', rules, botMove, policy: POLICY, options: { layout: 'temple' },
  targetsSec: { easy: 330, medium: 250, hard: 170 },
  randomMoves: (view) => {
    const { board } = view.mine;
    return openMoves(view.puzzle.layout, board);
  },
});

function openMoves(layout, board) {
  const pairs = openPairs(geometry(layout), board.tiles).map(([a, b]) => ({ type: 'pair', a, b }));
  return pairs.length || !board.shuffles ? pairs : [{ type: 'shuffle' }];
}
