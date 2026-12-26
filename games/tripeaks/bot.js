// TriPeaks bot. Plays from its own view only (face-down cards and the stock are unknown to it).
// Chains are ranked by trained weights (tools/train-tripeaks.mjs, policy.json).
//   easy    plays the first card that fits, sometimes turns the stock instead
//   medium  best single card
//   hard    follows the best chain it can see to the end
import { SPOTS, adjacent } from './index.js';
import { rank, top } from '../solitaire/core.js';
import { pace, LEVEL } from '../solitaire/bots.js';
import policy from './policy.json' with { type: 'json' };

const index = new Map(SPOTS.map((s, i) => [s.id, i]));
const UNDER = SPOTS.map((s) => s.under.reduce((m, id) => m | (1 << index.get(id)), 0));

function read(view) {
  const p = view.mine.piles;
  let mask = 0;
  const cards = SPOTS.map((s, i) => { if (p[s.id].c.length) mask |= 1 << i; return p[s.id].c.length ? p[s.id].c[0] : null; });
  return { mask, cards, waste: top(p.w) };
}

// Value of a chain: cards taken, face-down cards it turns up, peak tops, and what stays playable.
export function bestChain(view, depth, w = policy.weights) {
  const { mask, cards, waste } = read(view);
  const wrap = view.opts.wrap;
  const streak = view.mine.info?.streak || 0;
  let nodes = 0;
  const leaf = (m, last) => {
    // Ranks left open that could follow the last card, and how many cards are open at all.
    let fit = 0, open = 0;
    for (let i = 0; i < SPOTS.length; i++) {
      if (!(m & (1 << i)) || (m & UNDER[i]) || !cards[i]) continue;
      open++;
      if (adjacent(cards[i], last, wrap)) fit++;
    }
    return w[3] * open + w[4] * fit;
  };
  const go = (m, last, d, len) => {
    let best = { v: leaf(m, last), move: null };
    if (d >= depth || nodes > 3000) return best;
    for (let i = 0; i < SPOTS.length; i++) {
      if (!(m & (1 << i)) || (m & UNDER[i]) || !cards[i] || !adjacent(cards[i], last, wrap)) continue;
      nodes++;
      const after = m & ~(1 << i);
      // Face-down cards this removal would turn over.
      let turns = 0;
      for (let j = 0; j < SPOTS.length; j++) if (!cards[j] && (after & (1 << j)) && (UNDER[j] & (1 << i)) && !(after & UNDER[j])) turns++;
      const gain = w[0] + w[1] * turns + (SPOTS[i].row === 0 ? w[2] : 0) + 0.05 * (streak + len);
      const rest = go(after, cards[i], d + 1, len + 1);
      // Cards higher in the peaks are worth a little more.
      const v = gain + 0.1 * (3 - SPOTS[i].row) + rest.v;
      if (v > best.v || best.move === null) best = { v, move: { type: 'move', from: SPOTS[i].id, to: 'w', n: 1 } };
    }
    return best;
  };
  return go(mask, waste, 0, 0).move;
}

export function bestMove(view, level = 'medium', rng = Math.random, weights = policy.weights) {
  const draw = view.mine.piles.s.c.length ? { type: 'draw' } : null;
  if (level === 'easy') {
    if (draw && rng() < 0.2) return draw;
    const { mask, cards, waste } = read(view);
    const fits = [];
    for (let i = 0; i < SPOTS.length; i++) {
      if ((mask & (1 << i)) && !(mask & UNDER[i]) && cards[i] && adjacent(cards[i], waste, view.opts.wrap)) fits.push({ type: 'move', from: SPOTS[i].id, to: 'w', n: 1 });
    }
    return fits.length ? fits[Math.floor(rng() * fits.length)] : draw;
  }
  return bestChain(view, level === 'hard' ? 9 : 1, weights) || draw;
}

export function botMove(view, botId, difficulty, rng = Math.random) {
  const level = LEVEL(difficulty);
  const mine = view && view.mine;
  if (!mine || mine.done || view.over) return { move: null, thinkMs: 500 };
  const m = bestMove(view, level, rng);
  if (!m) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng) };
  return { move: m, thinkMs: pace(m.type === 'draw' ? 'draw' : 'move', level, rng) };
}
