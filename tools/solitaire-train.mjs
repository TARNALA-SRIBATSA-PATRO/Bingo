// Shared by tools/train-spider.mjs, train-pyramid.mjs and train-tripeaks.mjs.
//   deals    solve deals with a full-information solver and write games/<id>/deals.js
//   train    cross-entropy search for the bot's weights by playing the deals it did not test on
//   report   hard against easy and against random legal moves on the same 200 deals
import { writeFileSync } from 'node:fs';
import { seededRng, newDealNumber, runOps } from '../games/solitaire/core.js';
import { playOne } from './solitaire-bench.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) : dflt; };
export const has = (name) => process.argv.includes(name);
const root = new URL('../games/', import.meta.url);

export function findDeals(id, rules, key, values, solveDeal, { count = 200, seconds = 120 } = {}) {
  const out = {};
  for (const v of values) {
    const rng = seededRng(1000 + v);
    const list = [];
    let tried = 0;
    const t0 = Date.now();
    while (list.length < count && Date.now() - t0 < seconds * 1000) {
      const n = newDealNumber(rng);
      const opts = { [key]: v };
      tried++;
      if (solveDeal(rules.spec.deal(n, opts), opts)) list.push(n);
    }
    out[v] = list;
    console.log(id, key, v, `${list.length} solvable of ${tried} tried`);
  }
  const body = Object.entries(out).map(([k, l]) => `  ${k}: [${l.join(',')}],`).join('\n');
  writeFileSync(new URL(`${id}/deals.js`, root), `// Deals the solver has cleared, by ${key}. Written by tools/train-${id}.mjs --deals.\nexport const SOLVABLE = {\n${body}\n};\n`);
}

// Play one deal with a fixed policy (weights) at the hard level; higher is better.
function fitness(rules, choose, weights, deals, options) {
  let total = 0;
  for (const d of deals) {
    let state = rules.setupDeal({ players: ['t'], options, deal: d, now: 0 });
    const rng = seededRng(d + 5);
    const known = new Set();
    for (let i = 0; i < 400 && !state.over; i++) {
      const view = rules.view(state, 't');
      const move = choose(view, weights, rng, known) || { type: 'resign' };
      state = rules.apply(state, 't', rules.validate(state, 't', move) ? { type: 'resign' } : move, { now: 1000 });
    }
    const b = state.boards.t;
    total += b.found / (rules.spec.total || 52) + (b.done === 'clear' ? 1 : 0);
  }
  return total / deals.length;
}

export function train(id, rules, choose, start, { options = {}, pop = 16, gens = 8, games = 24, seconds = 420 } = {}) {
  const rng = seededRng(99);
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  let mean = start.slice();
  let sd = start.map((w) => Math.abs(w) * 0.6 + 0.5);
  const t0 = Date.now();
  const pick = () => Array.from({ length: games }, () => newDealNumber(rng));
  let gen = 0;
  for (; gen < gens && Date.now() - t0 < seconds * 1000; gen++) {
    const deals = pick();
    const tried = [mean, ...Array.from({ length: pop - 1 }, () => mean.map((m, i) => m + sd[i] * gauss()))]
      .map((w) => ({ w, f: fitness(rules, choose, w, deals, options) }))
      .sort((a, b) => b.f - a.f);
    const elite = tried.slice(0, 4);
    mean = mean.map((_, i) => elite.reduce((s, e) => s + e.w[i], 0) / elite.length);
    sd = sd.map((s, i) => Math.sqrt(elite.reduce((t, e) => t + (e.w[i] - mean[i]) ** 2, 0) / elite.length) + s * 0.15);
    console.log(id, 'gen', gen, 'best', tried[0].f.toFixed(3));
  }
  const test = Array.from({ length: 60 }, (_, i) => 5000 + i);
  const before = fitness(rules, choose, start, test, options);
  const after = fitness(rules, choose, mean, test, options);
  console.log(id, 'held-out: start', before.toFixed(3), 'trained', after.toFixed(3));
  const weights = (after >= before ? mean : start).map((w) => Math.round(w * 1000) / 1000);
  writeFileSync(new URL(`${id}/policy.json`, root), JSON.stringify({ weights, trained: { gens: gen, games, fitness: Math.round(Math.max(after, before) * 1000) / 1000 } }) + '\n');
}

// A player that takes any legal move at random (stops after 300 moves).
function randomBot(rules, moves) {
  return (view, botId, _d, rng) => {
    const b = { piles: view.mine.piles, x: { recycles: view.mine.info?.recycles || 0 } };
    const list = moves(b, view.opts).filter((m) => !rules.spec.check(b, m, view.opts));
    if (!rules.spec.check(b, { type: 'draw' }, view.opts)) list.push({ type: 'draw' });
    const move = list.length && view.mine.moves < 300 ? list[Math.floor(rng() * list.length)] : { type: 'resign' };
    return { move, thinkMs: 1000 };
  };
}

export async function report(id, rules, bot, moves, { options = {}, deals = arg('--games', 200) } = {}) {
  const players = { hard: ['hard', bot.botMove], medium: ['medium', bot.botMove], easy: ['easy', bot.botMove], random: ['random', randomBot(rules, moves)] };
  const all = {};
  let worst = 0;
  for (const [name, [difficulty, move]] of Object.entries(players)) {
    all[name] = [];
    for (let d = 1; d <= deals; d++) {
      const deal = rules.spec.pickDeal(seededRng(d * 7919), { ...Object.fromEntries(Object.entries(rules.options).map(([k, o]) => [k, o.default])), ...options });
      const botId = `b-${name}-${d}`;
      let state;
      const r = await playOne({ ...rules, setupDeal: (a) => rules.setupDeal(a), apply: (s, p, m, c) => (state = rules.apply(s, p, m, c)) }, move, bot.botForget, { deal, difficulty, options, botId, rng: seededRng(d * 31 + 7) });
      if (name !== 'random') worst = Math.max(worst, r.worst);
      all[name].push({ cleared: r.cleared, found: r.found, score: state.boards[botId].score });
    }
    const list = all[name];
    console.log(id, JSON.stringify(options), name, `cleared ${list.filter((x) => x.cleared).length}/${deals}`, `cards ${(list.reduce((s, x) => s + x.found, 0) / deals).toFixed(1)}`);
  }
  // Race rule: a clear beats no clear, else the higher score, then more cards.
  const better = (a, b) => (a.cleared - b.cleared) || (a.score - b.score) || (a.found - b.found);
  for (const other of ['easy', 'random']) {
    let w = 0, t = 0;
    all.hard.forEach((h, i) => { const c = better(h, all[other][i]); if (c > 0) w++; else if (!c) t++; });
    console.log(id, `hard vs ${other}: won ${w}, drew ${t}, lost ${deals - w - t} of ${deals}`);
  }
  console.log(id, 'slowest bot call', worst.toFixed(1), 'ms');
}
export { runOps };
