// Spider bot. Plays from its own view only (face-down cards and the stock are unknown to it).
// Each board is valued by a few features whose weights were trained by self-play
// (tools/train-spider.mjs, policy.json).
//   easy    one move ahead with noise, deals early
//   medium  best single move, occasional slip
//   hard    searches several moves ahead before dealing a row
import { spec, TABLEAU } from './index.js';
import { runOps, rank, suit, boardKey } from '../solitaire/core.js';
import { pace, LEVEL } from '../solitaire/bots.js';
import policy from './policy.json' with { type: 'json' };

const boardOf = (view) => ({ piles: view.mine.piles, x: {} });
const seen = new Map(); // botId -> { known: boards already stood on, plan: moves still to make, hidden }
export const botForget = (botId) => { seen.delete(botId); };

export function features(b) {
  let hidden = 0, empty = 0, suited = 0, linked = 0, broken = 0, longest = 0, depth = 0;
  for (const t of TABLEAU) {
    const p = b.piles[t];
    if (!p.c.length) { empty++; continue; }
    hidden += p.d;
    depth += p.d * p.d;
    let run = 1;
    for (let i = p.d + 1; i < p.c.length; i++) {
      const a = p.c[i - 1], c = p.c[i];
      if (a && c && rank(a) === rank(c) + 1) {
        if (suit(a) === suit(c)) { suited++; run++; if (run > longest) longest = run; continue; }
        linked++;
      } else broken++;
      run = 1;
    }
  }
  return [b.piles.f0.c.length / 13, hidden, empty, suited, linked, broken, longest, depth / 5];
}
export const value = (b, w = policy.weights) => features(b).reduce((s, f, i) => s + f * w[i], 0);

// Legal table moves, built directly (the rules would allow the same ones).
export function genMoves(b) {
  const out = [];
  let spare = null;
  for (const t of TABLEAU) if (!b.piles[t].c.length) { spare = t; break; }
  for (const from of TABLEAU) {
    const p = b.piles[from];
    for (let i = p.c.length - 1; i >= p.d; i--) {
      const c = p.c[i];
      if (!c) break;
      if (i < p.c.length - 1 && !(suit(c) === suit(p.c[i + 1]) && rank(c) === rank(p.c[i + 1]) + 1)) break;
      const n = p.c.length - i;
      for (const to of TABLEAU) {
        if (to === from) continue;
        const d = b.piles[to];
        const onto = d.c.length ? d.c[d.c.length - 1] : null;
        if (!d.c.length) { if (to === spare && i > 0) out.push({ type: 'move', from, to, n }); }
        else if (onto && rank(onto) === rank(c) + 1) out.push({ type: 'move', from, to, n });
      }
    }
  }
  return out;
}

const simulate = (b, m) => runOps(b, spec.play(b, m).ops);

// Beam search over table moves: the first move of the line that reaches the best board.
function search(b, weights, { depth, width, known }) {
  let frontier = [{ b, first: null, line: [], v: value(b, weights) }];
  const visited = new Set([boardKey(b)]);
  const firsts = [];
  let best = null;
  const stop = performance.now() + 45;
  for (let d = 0; d < depth && frontier.length; d++) {
    const next = [];
    for (const node of frontier) {
      if (performance.now() > stop) break;
      for (const m of genMoves(node.b)) {
        const nb = simulate(node.b, m);
        const key = boardKey(nb);
        if (visited.has(key)) continue;
        visited.add(key);
        if (!node.first && known.has(key)) continue;
        const item = { b: nb, first: node.first || m, line: [...node.line, m], v: value(nb, weights) - d * 0.3 };
        if (!node.first) firsts.push(item);
        next.push(item);
        if (!best || item.v > best.v) best = item;
      }
    }
    next.sort((x, y) => y.v - x.v);
    frontier = next.slice(0, width);
  }
  return { best, firsts };
}

// plan (optional) receives the rest of the line, so the bot follows it through instead of
// starting a new one after every move.
export function bestMove(view, level = 'medium', rng = Math.random, known = new Set(), weights = policy.weights, plan = null) {
  const b = boardOf(view);
  const here = value(b, weights);
  const mayDeal = !spec.check(b, { type: 'draw' });
  const hard = level === 'hard';
  // Medium now and then deals a row while there was still something to do on the table.
  if (level === 'medium' && mayDeal && rng() < 0.05) return { type: 'draw' };
  let { best, firsts } = search(b, weights, { depth: 1, width: 1000, known });
  // Once the stock is gone, hard looks several moves ahead when no single move helps.
  if (hard && !b.piles.s.c.length && !(best && best.v > here)) {
    const deep = search(b, weights, { depth: 5, width: 14, known });
    if (deep.best && deep.best.v > here + 1) best = deep.best;
  }
  if (level === 'easy') {
    if (mayDeal && rng() < 0.08) return { type: 'draw' };
    const good = firsts.filter((x) => x.v > here);
    if (good.length) return good[Math.floor(rng() * good.length)].first;
    if (mayDeal) return { type: 'draw' };
    return firsts.length ? firsts[Math.floor(rng() * firsts.length)].first : null;
  }
  if (level !== 'easy' && firsts.length > 1 && rng() < (hard ? 0.1 : 0.14)) return firsts[Math.floor(rng() * firsts.length)].first;
  if (best && best.v > here) {
    if (plan) plan.splice(0, plan.length, ...best.line.slice(1));
    return best.first;
  }
  if (mayDeal) return { type: 'draw' };
  // Nothing gains: take the least harmful new move (this also fills an empty column before a deal).
  return best ? best.first : null;
}

export function botMove(view, botId, difficulty, rng = Math.random) {
  const level = LEVEL(difficulty);
  const mine = view && view.mine;
  if (!mine || mine.done || view.over) return { move: null, thinkMs: 500 };
  let mem = seen.get(botId);
  if (!mem || mine.moves === 0) seen.set(botId, (mem = { known: new Set(), plan: [], hidden: 0 }));
  const { known, plan } = mem;
  const b = boardOf(view);
  known.add(boardKey(b));
  // A card turned over changes what is possible: think again.
  const hidden = TABLEAU.reduce((n, t) => n + b.piles[t].d, 0);
  if (hidden !== mem.hidden) plan.length = 0;
  mem.hidden = hidden;
  const patience = level === 'easy' ? 25 : level === 'medium' ? 45 : 70;
  let m = null;
  if (mine.idle <= patience || mine.piles.s.c.length) {
    const next = plan.shift();
    if (next && !spec.check(b, next)) m = next;
    else {
      plan.length = 0;
      m = bestMove(view, level, rng, known, policy.weights, level === 'hard' ? plan : null);
    }
  }
  // Stuck behind the deal rule: fill the empty column with any card.
  if (!m && mine.piles.s.c.length) m = genMoves(boardOf(view))[0] || null;
  if (!m || mine.moves > 700) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng) };
  return { move: m, thinkMs: pace(m.type === 'draw' ? 'draw' : 'move', level, rng) };
}
