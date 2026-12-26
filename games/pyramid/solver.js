// Full-information Pyramid solver (offline deal checking, tests, and the hard bot once it has seen
// the whole stock). Depth-first with a memory of dead positions, from any point of a game.
// Returns the moves that clear the pyramid, or null (unsolved or out of budget).
import { rank, top } from '../solitaire/core.js';
import { PYRAMID_SPOTS as SPOTS } from '../solitaire/spots.js';

// board must have no unknown cards.
export function solve(board, opts, budget = 200000) {
  const index = new Map(SPOTS.map((s, i) => [s.id, i]));
  const under = SPOTS.map((s) => s.under.reduce((m, id) => m | (1 << index.get(id)), 0));
  const pr = SPOTS.map((s) => rank(top(board.piles[s.id])));
  let start = 0;
  SPOTS.forEach((s, i) => { if (board.piles[s.id].c.length) start |= 1 << i; });
  // The waste (bottom to top) followed by the stock in turn order: one fixed sequence.
  const seq = board.piles.w.c.concat(board.piles.s.c.slice().reverse()).map(rank);
  const passes = opts.passes - (board.x?.recycles || 0);
  const gone = new Uint8Array(seq.length);
  const dead = new Set();
  const path = [];
  let nodes = 0;
  let goneKey = 0n;
  const wasteTop = (k) => { let i = k - 1; while (i >= 0 && gone[i]) i--; return i; };
  const take = (i, on) => { gone[i] = on ? 1 : 0; goneKey ^= 1n << BigInt(i); };

  // k = how many cards of seq are on the waste side.
  const go = (mask, k, left) => {
    if (!mask) return true;
    if (++nodes > budget) return false;
    const key = `${mask}.${k}.${left}.${goneKey}`;
    if (dead.has(key)) return false;
    const open = [];
    for (let i = 0; i < SPOTS.length; i++) if (mask & (1 << i) && !(mask & under[i])) open.push(i);
    const step = (move, m, used = -1) => {
      path.push(move);
      if (used >= 0) take(used, true);
      const ok = go(m, k, left);
      if (used >= 0) take(used, false);
      if (!ok) path.pop();
      return ok;
    };
    const w = wasteTop(k);
    // A King costs nothing to take.
    for (const i of open) {
      if (pr[i] === 13) {
        const ok = step({ type: 'move', from: SPOTS[i].id, to: 'f0', n: 1 }, mask & ~(1 << i));
        if (!ok) dead.add(key);
        return ok;
      }
    }
    for (let a = 0; a < open.length; a++) {
      for (let b = a + 1; b < open.length; b++) {
        const i = open[a], j = open[b];
        if (pr[i] + pr[j] === 13 && step({ type: 'move', from: SPOTS[i].id, to: SPOTS[j].id, n: 1 }, mask & ~(1 << i) & ~(1 << j))) return true;
      }
    }
    if (w >= 0) {
      for (const i of open) {
        if (pr[i] + seq[w] === 13 && step({ type: 'move', from: 'w', to: SPOTS[i].id, n: 1 }, mask & ~(1 << i), w)) return true;
      }
      if (seq[w] === 13 && step({ type: 'move', from: 'w', to: 'f0', n: 1 }, mask, w)) return true;
    }
    let n = k;
    while (n < seq.length && gone[n]) n++;
    if (n < seq.length) {
      path.push({ type: 'draw' });
      if (go(mask, n + 1, left)) return true;
      path.pop();
    } else if (left > 1 && w >= 0) {
      path.push({ type: 'draw' });
      if (go(mask, 0, left - 1)) return true;
      path.pop();
    }
    dead.add(key);
    return false;
  };
  return go(start, board.piles.w.c.length, passes) ? path : null;
}
