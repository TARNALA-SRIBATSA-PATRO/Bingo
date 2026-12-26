// Spider rules module (games/README.md contract), built on the shared solitaire core.
// Two decks (104 cards) in ten columns, with one, two or four suits. Build down regardless of suit,
// but only a same-suit run moves together. A full run of one suit, King down to Ace, leaves the
// table. The stock deals one card to every column, only while no column is empty.
//
// Scoring: turning a card over +10, a finished run +100, plus a time bonus for clearing the table.
// The pile 'f0' holds the finished runs.
import { makeRace, dealDeck, newDealNumber, pile, rank, top, isSuitRun, runOps, readMove, readPileMove, SUITS } from '../solitaire/core.js';
import { SOLVABLE } from './deals.js';

export const TABLEAU = Array.from({ length: 10 }, (_, i) => `t${i}`);
export const PILES = ['s', 'f0', ...TABLEAU];
export const SCORE = { turnOver: 10, run: 100 };
export const SUIT_SETS = { 1: ['S'], 2: ['S', 'H'], 4: SUITS };

const OPTIONS = { suits: { values: [1, 2, 4], default: 1 } };
const listOf = (opts) => SOLVABLE[opts.suits] || [];

export function deal(number, opts = { suits: 1 }) {
  const cards = dealDeck(number, { decks: 2, suits: SUIT_SETS[opts.suits] });
  const piles = {};
  let k = 0;
  TABLEAU.forEach((t, i) => {
    const n = i < 4 ? 6 : 5;
    piles[t] = pile(cards.slice(k, k + n), n - 1);
    k += n;
  });
  const rest = cards.slice(k);
  piles.s = pile(rest, rest.length);
  piles.f0 = pile([], 0);
  return { piles, x: { checked: listOf(opts).includes(number) } };
}

// The stock may deal when every column has a card (or when too few cards are left to fill them).
export function canDeal(board) {
  if (!board.piles.s.c.length) return 'stock-empty';
  let cards = 0, empty = 0;
  for (const t of TABLEAU) { const n = board.piles[t].c.length; cards += n; if (!n) empty++; }
  return empty && cards >= TABLEAU.length ? 'fill-first' : null;
}

function check(board, move) {
  if (move.type === 'draw') return readMove(move, ['type']) ? 'bad-move' : canDeal(board);
  if (move.type !== 'move') return 'bad-move';
  const err = readPileMove(board, move);
  if (err) return err;
  const { from, to } = move;
  if (from[0] !== 't') return 'bad-pile';
  if (to[0] !== 't') return 'bad-target';
  const n = move.n === undefined ? 1 : move.n;
  const src = board.piles[from];
  const moving = src.c.slice(src.c.length - n);
  if (moving.some((c) => !c)) return 'not-face-up';
  if (n > 1 && !isSuitRun(moving)) return 'not-a-run';
  const dst = board.piles[to];
  const onto = top(dst);
  if (!dst.c.length) return null;
  return onto && rank(onto) === rank(moving[0]) + 1 ? null : 'no-fit';
}

// A King-to-Ace run of one suit on top of a column, face up.
export function fullRun(p) {
  const n = p.c.length;
  if (n - p.d < 13) return false;
  const run = p.c.slice(n - 13);
  return !!run[0] && rank(run[0]) === 13 && isSuitRun(run);
}

function play(board, move) {
  const ops = [];
  let b = board;
  let score = 0;
  const run = (op) => { ops.push(op); b = runOps(b, [op]); };
  const turn = (id) => {
    const p = b.piles[id];
    if (p.c.length && p.d === p.c.length) { run({ k: 'fl', p: id }); score += SCORE.turnOver; }
  };
  const collect = (id) => {
    if (!fullRun(b.piles[id])) return;
    run({ k: 'mv', f: id, t: 'f0', n: 13 });
    score += SCORE.run;
    turn(id);
  };
  if (move.type === 'draw') {
    for (const t of TABLEAU) {
      if (!b.piles.s.c.length) break;
      run({ k: 'dl', f: 's', t, n: 1 });
    }
    for (const t of TABLEAU) collect(t);
  } else {
    run({ k: 'mv', f: move.from, t: move.to, n: move.n === undefined ? 1 : move.n });
    turn(move.from);
    collect(move.to);
  }
  return { ops, score };
}

export const spec = {
  id: 'spider',
  total: 104,
  options: OPTIONS,
  pileIds: () => PILES,
  deal,
  // Only deals the solver has cleared are handed out; any other deal number is marked unchecked.
  pickDeal: (rng, opts) => {
    const list = listOf(opts);
    return list.length ? list[Math.min(list.length - 1, Math.floor(rng() * list.length))] : newDealNumber(rng);
  },
  check,
  play,
  autoPlan: () => null,
  cleared: (b) => b.piles.f0.c.length === 104,
  clearBonus: (secs) => Math.max(0, 1800 - secs),
  viewX: (b) => ({ checked: !!b.x?.checked, stockDeals: Math.ceil(b.piles.s.c.length / 10) }),
  progress: (b) => {
    let hidden = 0;
    for (const t of TABLEAU) hidden += b.piles[t].d;
    return b.piles.f0.c.length * 3 - hidden * 2;
  },
};

export default makeRace(spec);
