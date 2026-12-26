// TriPeaks rules module (games/README.md contract), built on the shared solitaire core.
// Twenty-eight cards in three overlapping peaks, one card face up on the waste, 23 in the stock.
// Take an uncovered card that is one rank above or below the waste card (suits do not matter);
// with wrap on, a King and an Ace are next to each other too. Turning the stock ends a streak.
//
// Scoring: the n-th card of a streak is worth n points, clearing a peak top +25, a clear gives 50
// plus 5 for every card left in the stock and a time bonus. Piles: p0..p27, 's' stock, 'w' waste.
import { makeRace, dealDeck, newDealNumber, pile, rank, top, readMove, readPileMove, runOps } from '../solitaire/core.js';
import { TRIPEAKS_SPOTS as SPOTS, coveredBy, holds, occupied } from '../solitaire/spots.js';
import { SOLVABLE } from './deals.js';

export { SPOTS };
export const PILES = ['s', 'w', ...SPOTS.map((s) => s.id)];
export const SCORE = { peak: 25, clear: 50, stockCard: 5 };
const BY_ID = new Map(SPOTS.map((s) => [s.id, s]));
const OPTIONS = { wrap: { values: [1, 0], default: 1 } };
const listOf = (opts) => SOLVABLE[opts.wrap] || [];

export function deal(number, opts = { wrap: 1 }) {
  const cards = dealDeck(number);
  const piles = {};
  SPOTS.forEach((s, i) => { piles[s.id] = pile([cards[i]], s.under.length ? 1 : 0); });
  const rest = cards.slice(SPOTS.length);
  piles.w = pile([rest.pop()], 0);
  piles.s = pile(rest, rest.length);
  return { piles, x: { streak: 0, checked: listOf(opts).includes(number) } };
}

export function adjacent(a, b, wrap) {
  const d = Math.abs(rank(a) - rank(b));
  return d === 1 || (!!wrap && d === 12);
}

function check(board, move, opts) {
  if (move.type === 'draw') {
    if (readMove(move, ['type'])) return 'bad-move';
    return board.piles.s.c.length ? null : 'stock-empty';
  }
  if (move.type !== 'move') return 'bad-move';
  const err = readPileMove(board, move);
  // A face-down card reports 'not-face-up' from the shared check.
  if (err) return err;
  const { from, to } = move;
  if (move.n !== undefined && move.n !== 1) return 'one-card-only';
  if (from[0] !== 'p') return 'bad-pile';
  if (to !== 'w') return 'bad-target';
  const s = BY_ID.get(from);
  if (!s || coveredBy(board, s)) return 'covered';
  const c = top(board.piles[from]);
  return c && adjacent(c, top(board.piles.w), opts.wrap) ? null : 'not-next';
}

function play(board, move) {
  if (move.type === 'draw') return { ops: [{ k: 'dl', f: 's', t: 'w', n: 1 }], score: 0, x: { ...board.x, streak: 0 } };
  const ops = [{ k: 'mv', f: move.from, t: 'w', n: 1 }];
  const after = runOps(board, ops);
  for (const s of SPOTS) {
    const p = after.piles[s.id];
    if (p.d && p.d === p.c.length && !coveredBy(after, s)) ops.push({ k: 'fl', p: s.id });
  }
  const streak = (board.x?.streak || 0) + 1;
  let score = streak;
  if (BY_ID.get(move.from).row === 0) score += SCORE.peak;
  if (!occupied(after, SPOTS)) score += SCORE.clear + SCORE.stockCard * after.piles.s.c.length;
  return { ops, score, x: { ...board.x, streak } };
}

export const spec = {
  id: 'tripeaks',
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
  clearBonus: (secs) => Math.max(0, 300 - secs),
  viewX: (b) => ({ streak: b.x?.streak || 0, checked: !!b.x?.checked }),
  progress: (b) => SPOTS.length - occupied(b, SPOTS),
};

export default makeRace(spec);
