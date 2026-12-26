// Pyramid bot. Plays from its own view only: the pyramid and waste are face up, the stock is not.
// Removals are ranked by trained weights (tools/train-pyramid.mjs, policy.json).
//   easy    takes any pair it spots, sometimes turns the stock past one
//   medium  best single removal by the weights
//   hard    looks ahead over removals, and once it has seen the whole stock go by, plans it through
import { spec, PILES, SPOTS, playable, canRecycle } from './index.js';
import { solve } from './solver.js';
import { runOps, rank, top } from '../solitaire/core.js';
import { coveredBy, holds, occupied } from '../solitaire/spots.js';
import { pace, LEVEL } from '../solitaire/bots.js';
import policy from './policy.json' with { type: 'json' };

const boardOf = (view) => ({ piles: view.mine.piles, x: { recycles: view.mine.info?.recycles || 0 } });
const memory = new Map(); // botId -> { order: stock cards as they were turned, plan }
export const botForget = (botId) => { memory.delete(botId); };

// Every removal open right now.
export function removals(b) {
  const open = [];
  for (const s of SPOTS) if (holds(b, s.id) && !coveredBy(b, s)) open.push(s.id);
  if (b.piles.w.c.length) open.push('w');
  const out = [];
  for (let i = 0; i < open.length; i++) {
    const a = rank(playable(b, open[i]));
    if (a === 13) { out.push({ type: 'move', from: open[i], to: 'f0', n: 1 }); continue; }
    for (let j = i + 1; j < open.length; j++) if (a + rank(playable(b, open[j])) === 13) out.push({ type: 'move', from: open[i], to: open[j], n: 1 });
  }
  return out;
}

// [cards off, rows emptied, uncovered cards, waste cards spent, cards whose partners all sit below them]
export function features(b) {
  let open = 0, stuck = 0, rows = 0;
  const rowLeft = [0, 0, 0, 0, 0, 0, 0];
  const byRank = Array(14).fill(0);
  for (const s of SPOTS) if (holds(b, s.id)) { rowLeft[s.row]++; byRank[rank(top(b.piles[s.id]))]++; if (!coveredBy(b, s)) open++; }
  for (const n of rowLeft) if (!n) rows++;
  // How many cards of each rank are still anywhere in the game.
  const spent = Array(14).fill(0);
  for (const c of b.piles.f0.c) if (c) spent[rank(c)]++;
  for (const s of SPOTS) {
    if (!holds(b, s.id)) continue;
    const r = rank(top(b.piles[s.id]));
    if (r === 13) continue;
    const want = 13 - r;
    let below = 0;
    const stack = [...s.under];
    const done = new Set();
    while (stack.length) {
      const id = stack.pop();
      if (done.has(id) || !holds(b, id)) continue;
      done.add(id);
      if (rank(top(b.piles[id])) === want) below++;
      stack.push(...SPOTS[Number(id.slice(1))].under);
    }
    if (4 - spent[want] - below <= 0) stuck++;
  }
  return [SPOTS.length - occupied(b, SPOTS), rows, open, b.piles.f0.c.length - (SPOTS.length - occupied(b, SPOTS)), stuck];
}
export const value = (b, w = policy.weights) => features(b).reduce((s, f, i) => s + f * w[i], 0);
const simulate = (b, m, opts) => runOps(b, spec.play(b, m, opts).ops);

function lookahead(b, opts, depth, w, seen) {
  let best = value(b, w);
  if (!depth) return best;
  for (const m of removals(b)) {
    const nb = simulate(b, m, opts);
    const v = lookahead(nb, opts, depth - 1, w, seen);
    if (v > best) best = v;
    if (++seen.n > 250) break;
  }
  return best;
}

export function bestMove(view, level = 'medium', rng = Math.random, weights = policy.weights) {
  const opts = view.opts;
  const b = boardOf(view);
  const list = removals(b);
  const draw = !spec.check(b, { type: 'draw' }, opts) ? { type: 'draw' } : null;
  if (level === 'easy') {
    if (list.length && !(draw && rng() < 0.3)) return list[Math.floor(rng() * list.length)];
    return draw || list[0] || null;
  }
  const hard = level === 'hard';
  const here = value(b, weights);
  let best = null;
  for (const m of list) {
    const nb = simulate(b, m, opts);
    let v = value(nb, weights);
    if (hard) v = lookahead(nb, opts, 2, weights, { n: 0 });
    v += rng() * (hard ? 0.001 : 1.5);
    if (!best || v > best.v) best = { m, v };
  }
  // Keep a waste card back when using it gains too little and the stock can still be turned.
  if (best && (best.v - here > weights[5] || !draw)) return best.m;
  return draw || (best ? best.m : null);
}

// The stock order, learnt by watching it go by once (nothing is read that was not shown).
function remember(view, botId) {
  const mine = view.mine;
  let mem = memory.get(botId);
  if (!mem || mine.moves === 0) memory.set(botId, (mem = { order: [], plan: null, tried: false }));
  return mem;
}

function known(view, mem) {
  const b = boardOf(view);
  const stock = b.piles.s.c;
  // The unturned cards of the next passes are the ones seen before, in the same order.
  if (!b.x.recycles) return null;
  const onWaste = new Set(b.piles.w.c);
  const gone = new Set(b.piles.f0.c);
  const rest = mem.order.filter((c) => !onWaste.has(c) && !gone.has(c));
  if (rest.length !== stock.length) return null;
  return { piles: { ...b.piles, s: { c: rest.slice().reverse(), d: rest.length } }, x: b.x };
}

export function botMove(view, botId, difficulty, rng = Math.random) {
  const level = LEVEL(difficulty);
  const mine = view && view.mine;
  if (!mine || mine.done || view.over) return { move: null, thinkMs: 500 };
  const b = boardOf(view);
  const mem = remember(view, botId);
  const w = top(b.piles.w);
  if (w && !b.x.recycles && !mem.order.includes(w)) mem.order.push(w);
  let m = null;
  if (level === 'hard') {
    if (!mem.plan && !mem.tried) {
      const full = known(view, mem);
      if (full) { mem.tried = true; mem.plan = solve(full, view.opts, 4000); }
    }
    if (mem.plan?.length) {
      const next = mem.plan.shift();
      if (!spec.check(b, next, view.opts)) m = next;
      else mem.plan = null;
    }
  }
  if (!m) m = bestMove(view, level, rng);
  if (!m) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng) };
  return { move: m, thinkMs: pace(m.type === 'draw' ? 'draw' : 'move', level, rng) };
}
export { PILES, canRecycle };
