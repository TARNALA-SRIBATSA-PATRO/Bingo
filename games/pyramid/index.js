// Pyramid rules module (games/README.md contract), built on the shared solitaire core.
// Twenty-eight cards in a pyramid of seven rows, the other 24 in the stock. Take off pairs that add
// to 13 (Ace 1, Jack 11, Queen 12) from the uncovered pyramid cards and the top of the waste; a
// King (13) goes on its own. Clear the pyramid. The stock may be gone through once or three times.
//
// Scoring: 5 for each pyramid card taken off, a bonus for each emptied row, a time bonus for a
// clear. Piles: p0..p27 the pyramid, 's' stock, 'w' waste, 'f0' cards taken off.
import { makeRace, dealDeck, newDealNumber, pile, rank, top, readMove, readPileMove, runOps } from '../solitaire/core.js';
import { PYRAMID_SPOTS as SPOTS, coveredBy, holds, occupied } from '../solitaire/spots.js';
import { SOLVABLE } from './deals.js';

export { SPOTS };
export const PILES = ['s', 'w', 'f0', ...SPOTS.map((s) => s.id)];
export const SCORE = { card: 5, row: [100, 60, 40, 30, 25, 20, 15] };
const BY_ID = new Map(SPOTS.map((s) => [s.id, s]));
const OPTIONS = { passes: { values: [1, 3], default: 3 } };
const listOf = (opts) => SOLVABLE[opts.passes] || [];

export function deal(number, opts = { passes: 3 }) {
  const cards = dealDeck(number);
  const piles = {};
  SPOTS.forEach((s, i) => { piles[s.id] = pile([cards[i]], 0); });
  const rest = cards.slice(SPOTS.length);
  piles.s = pile(rest, rest.length);
  piles.w = pile([], 0);
  piles.f0 = pile([], 0);
  return { piles, x: { recycles: 0, checked: listOf(opts).includes(number) } };
}

export const canRecycle = (b, opts) => !b.piles.s.c.length && b.piles.w.c.length > 0 && (b.x?.recycles || 0) < opts.passes - 1;

// The card a move could take from a pile: an uncovered pyramid card, or the top of the waste.
export function playable(board, id) {
  if (id === 'w') return top(board.piles.w);
  const s = BY_ID.get(id);
  return s && holds(board, id) && !coveredBy(board, s) ? top(board.piles[id]) : null;
}

function check(board, move, opts) {
  if (move.type === 'draw') {
    if (readMove(move, ['type'])) return 'bad-move';
    if (board.piles.s.c.length) return null;
    if (!board.piles.w.c.length) return 'stock-empty';
    return canRecycle(board, opts) ? null : 'no-redeals';
  }
  if (move.type !== 'move') return 'bad-move';
  const err = readPileMove(board, move);
  if (err) return err;
  const { from, to } = move;
  if (move.n !== undefined && move.n !== 1) return 'one-card-only';
  if (from !== 'w' && from[0] !== 'p') return 'bad-pile';
  const a = playable(board, from);
  if (!a) return 'covered';
  if (to === 'f0') return rank(a) === 13 ? null : 'not-13';
  if (to !== 'w' && to[0] !== 'p') return 'bad-target';
  const b = playable(board, to);
  if (!b) return holds(board, to) ? 'covered' : 'bad-target';
  return rank(a) + rank(b) === 13 ? null : 'not-13';
}

function play(board, move, opts) {
  if (move.type === 'draw') {
    if (board.piles.s.c.length) return { ops: [{ k: 'dl', f: 's', t: 'w', n: 1 }], score: 0 };
    return { ops: [{ k: 'rc', f: 'w', t: 's', n: board.piles.w.c.length }], score: 0, x: { ...board.x, recycles: (board.x?.recycles || 0) + 1 } };
  }
  const { from, to } = move;
  const ops = (to === 'f0' ? [from] : [from, to]).map((f) => ({ k: 'mv', f, t: 'f0', n: 1 }));
  const after = runOps(board, ops);
  let score = 0;
  const rows = new Set();
  for (const id of [from, to]) {
    const s = BY_ID.get(id);
    if (s) { score += SCORE.card; rows.add(s.row); }
  }
  for (const r of rows) if (SPOTS.every((s) => s.row !== r || !holds(after, s.id))) score += SCORE.row[r];
  return { ops, score };
}

export const spec = {
  id: 'pyramid',
  total: SPOTS.length,
  options: OPTIONS,
  pileIds: () => PILES,
  deal,
  pickDeal: (rng, opts) => {
    const list = listOf(opts);
    return list.length ? list[Math.min(list.length - 1, Math.floor(rng() * list.length))] : newDealNumber(rng);
  },
  check,
  play,
  autoPlan: () => null,
  cleared: (b) => occupied(b, SPOTS) === 0,
  found: (b) => SPOTS.length - occupied(b, SPOTS),
  clearBonus: (secs) => 100 + Math.max(0, 600 - secs),
  viewX: (b, opts) => ({
    recycles: b.x?.recycles || 0,
    passesLeft: Math.max(0, opts.passes - 1 - (b.x?.recycles || 0)),
    canRecycle: canRecycle(b, opts),
    checked: !!b.x?.checked,
  }),
  progress: (b) => SPOTS.length - occupied(b, SPOTS),
};

export default makeRace(spec);
