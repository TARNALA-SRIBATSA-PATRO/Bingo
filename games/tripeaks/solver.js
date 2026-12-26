// Full-information TriPeaks solver (offline deal checking and tests). Depth-first with a memory of
// dead positions. Returns the move list that clears the peaks, or null (unsolved or out of budget).
import { rank, top } from '../solitaire/core.js';
import { TRIPEAKS_SPOTS as SPOTS } from '../solitaire/spots.js';

export function solve(board, opts, budget = 200000) {
  const index = new Map(SPOTS.map((s, i) => [s.id, i]));
  const under = SPOTS.map((s) => s.under.reduce((m, id) => m | (1 << index.get(id)), 0));
  const r = SPOTS.map((s) => rank(top(board.piles[s.id])));
  const stock = board.piles.s.c.map(rank).reverse(); // turn order
  let start = 0;
  SPOTS.forEach((s, i) => { if (board.piles[s.id].c.length) start |= 1 << i; });
  const dead = new Set();
  const path = [];
  let nodes = 0;
  const next = (a, b) => { const d = Math.abs(a - b); return d === 1 || (!!opts.wrap && d === 12); };
  const go = (mask, k, w) => {
    if (!mask) return true;
    if (++nodes > budget) return false;
    const key = `${mask}.${k}.${w}`;
    if (dead.has(key)) return false;
    for (let i = SPOTS.length - 1; i >= 0; i--) {
      if (!(mask & (1 << i)) || (mask & under[i]) || !next(r[i], w)) continue;
      path.push({ type: 'move', from: SPOTS[i].id, to: 'w', n: 1 });
      if (go(mask & ~(1 << i), k, r[i])) return true;
      path.pop();
    }
    if (k < stock.length) {
      path.push({ type: 'draw' });
      if (go(mask, k + 1, stock[k])) return true;
      path.pop();
    }
    dead.add(key);
    return false;
  };
  return go(start, 0, rank(top(board.piles.w))) ? path : null;
}
