// Trains the Brainvita position weights and records solution lines; writes games/brainvita/policy.json.
// 1. Cross-entropy search over the weights: how few marbles a very narrow beam search leaves.
// 2. For every board and start hole, a solution with those weights (used by the hard bot, the hint,
//    the random start pool and the "perfect finish" rule).
// Run: node tools/train-brainvita.mjs   (a few minutes)
import fs from 'node:fs';
import { SHAPES, startCells } from '../games/brainvita/shapes.js';
import { beam, finishHoles, encodeLine, DEFAULT_EVAL } from '../games/brainvita/solver.js';

let seed = 20261;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rng())) * Math.cos(2 * Math.PI * rng());
const T0 = Date.now();

const SAMPLES = [
  ['english', [16, 1, 4, 9, 14, 23, 28]],
  ['french', [2, 5, 11, 17]],
  ['triangle', [0, 3, 4]],
  ['diamond', [3, 6, 18]],
];

function loss(w) {
  let sum = 0;
  for (const [id, holes] of SAMPLES) {
    const shape = SHAPES[id];
    for (const h of holes) sum += beam(shape, startCells(shape, h), { w, width: 12 }).left - 1;
  }
  return sum;
}

let mean = DEFAULT_EVAL.slice();
let dev = [0.6, 2, 0.8, 0.4, 1.5];
let best = { w: DEFAULT_EVAL.slice(), v: loss(DEFAULT_EVAL) };
console.log('default loss', best.v);
for (let gen = 0; gen < 8 && Date.now() - T0 < 240000; gen++) {
  const pop = Array.from({ length: 20 }, () => {
    const w = mean.map((m, i) => +(m + dev[i] * gauss()).toFixed(3));
    return { w, v: loss(w) };
  }).sort((a, b) => a.v - b.v);
  const elite = pop.slice(0, 5);
  mean = mean.map((_, i) => elite.reduce((a, e) => a + e.w[i], 0) / elite.length);
  dev = dev.map((_, i) => Math.sqrt(elite.reduce((a, e) => a + (e.w[i] - mean[i]) ** 2, 0) / elite.length) + 0.05);
  if (pop[0].v < best.v) best = pop[0];
  console.log('gen', gen, 'best', pop[0].v, 'overall', best.v, `${((Date.now() - T0) / 1000) | 0}s`);
}
const w = best.w;

// Widths tried in turn: [beam width, random jitter].
const PLAN = [[60, 0], [200, 0], [600, 0], [600, 4], [2000, 0], [2000, 4]];

function search(shape, hole, target, plan) {
  let top = null;
  for (const [width, jitter] of plan) {
    for (const weights of [w, DEFAULT_EVAL]) {
      const r = beam(shape, startCells(shape, hole), { target, width, w: weights, rng: jitter ? rng : null, jitter });
      if (!top || r.left < top.left || (r.solved && !top.solved)) top = r;
      if (top.solved) return top;
    }
  }
  return top;
}

const boards = {};
for (const shape of Object.values(SHAPES)) {
  const entry = { line: [], left: [], finish: [] };
  // Mirror-image start holes have mirror-image solutions: search once per class.
  const done = new Map();
  for (let h = 0; h < shape.n; h++) {
    const mirror = shape.syms.map((p) => [p, p[h]]).find(([, x]) => done.has(x));
    if (mirror) {
      const [p, x] = mirror;
      const from = done.get(x);
      const back = []; // inverse permutation
      p.forEach((v, i) => { back[v] = i; });
      const jumps = from.path.map((i) => {
        const j = shape.jumps[i];
        return shape.jumps.findIndex((k) => k.from === back[j.from] && k.to === back[j.to]);
      });
      entry.line[h] = encodeLine(jumps);
      entry.left[h] = from.left;
      entry.finish[h] = from.finish < 0 ? -1 : h;
      continue;
    }
    const possible = finishHoles(shape, startCells(shape, h));
    let r = null;
    let finish = -1;
    if (possible.includes(h)) {
      r = search(shape, h, h, PLAN);
      if (r.solved) finish = h;
    }
    if (!r || !r.solved) r = search(shape, h, null, possible.length ? PLAN : PLAN.slice(0, 3));
    done.set(h, { path: r.path, left: r.left, finish });
    entry.line[h] = encodeLine(r.path);
    entry.left[h] = r.left;
    entry.finish[h] = finish;
    console.log(shape.id, h, 'left', r.left, finish >= 0 ? 'ends on start' : '', `${((Date.now() - T0) / 1000) | 0}s`);
  }
  boards[shape.id] = entry;
}

fs.writeFileSync(new URL('../games/brainvita/policy.json', import.meta.url), `${JSON.stringify({ w, boards })}\n`);
console.log('wrote policy.json', `${((Date.now() - T0) / 1000) | 0}s`);
