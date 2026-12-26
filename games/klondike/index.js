// Klondike Solitaire rules module (games/README.md contract), built on the shared solitaire core.
// Seven tableau columns (1..7 cards, top card face up), a stock and a waste pile, four foundations.
// Build down in alternate colours; only a King (or a run headed by one) fills an empty column.
// Draw one or three from the stock; turning the waste back over is unlimited or limited to three.
//
// Standard scoring: waste to tableau +5, to a foundation +10, turning a tableau card over +5,
// a card back off a foundation -15, turning the waste over -100 (draw one) or -20 (draw three).
// The score never goes below 0. Clearing the table adds a time bonus.
//
// Played alone, or as a race for 2-4 players on the same deal (see games/solitaire/core.js).
import {
  makeRace, dealDeck, pile, rank, isRed, top, topUp, upCards, canFound, flipIfNeeded,
  readPileMove, readMove, greedyFinish, foundationCount, isAltRun,
} from '../solitaire/core.js';

export const TABLEAU = ['t0', 't1', 't2', 't3', 't4', 't5', 't6'];
export const FOUNDATIONS = ['f0', 'f1', 'f2', 'f3'];
export const PILES = ['s', 'w', ...FOUNDATIONS, ...TABLEAU];

export const SCORE = { wasteToTableau: 5, toFoundation: 10, turnOver: 5, offFoundation: -15, recycle1: -100, recycle3: -20 };

const OPTIONS = {
  draw: { values: [1, 3], default: 1 },
  // How many times the waste may be turned back into the stock: 0 = no limit.
  redeals: { values: [0, 3], default: 0 },
};

export function deal(number) {
  const cards = dealDeck(number);
  const piles = {};
  let k = 0;
  for (let i = 0; i < 7; i++) {
    const col = cards.slice(k, k + i + 1);
    k += i + 1;
    piles[TABLEAU[i]] = pile(col, i);
  }
  const rest = cards.slice(k);
  piles.s = pile(rest, rest.length);
  piles.w = pile([], 0);
  for (const f of FOUNDATIONS) piles[f] = pile([], 0);
  return { piles, x: { recycles: 0 } };
}

const canRecycle = (board, opts) => opts.redeals === 0 || (board.x?.recycles || 0) < opts.redeals;

function checkMove(board, move, opts) {
  if (move.type === 'draw') {
    if (readMove(move, ['type'])) return 'bad-move';
    if (board.piles.s.c.length) return null;
    if (!board.piles.w.c.length) return 'stock-empty';
    return canRecycle(board, opts) ? null : 'no-redeals';
  }
  if (move.type !== 'move') return 'bad-move';
  if (move.from === 's') return 'bad-pile';
  const err = readPileMove(board, move);
  if (err) return err;
  const { from, to } = move;
  const n = move.n === undefined ? 1 : move.n;
  if (from === 's') return 'bad-pile';
  if (to === 's' || to === 'w') return 'bad-target';
  if (from[0] !== 't' && n !== 1) return 'one-card-only';
  const src = board.piles[from];
  const moving = src.c.slice(src.c.length - n);
  if (moving.some((c) => !c)) return 'not-face-up';
  if (to[0] === 'f') {
    if (n !== 1) return 'one-card-only';
    if (from[0] === 'f') return 'bad-target';
    return canFound(moving[0], board.piles[to]) ? null : 'no-fit';
  }
  // To a tableau column.
  if (n > 1 && !isAltRun(moving)) return 'not-a-run';
  const dst = board.piles[to];
  const onto = top(dst);
  if (!onto) return rank(moving[0]) === 13 ? null : 'kings-only';
  if (dst.d === dst.c.length) return 'no-fit';
  return rank(onto) === rank(moving[0]) + 1 && isRed(onto) !== isRed(moving[0]) ? null : 'no-fit';
}

function playMove(board, move, opts) {
  if (move.type === 'draw') {
    const s = board.piles.s;
    if (s.c.length) return { ops: [{ k: 'dl', f: 's', t: 'w', n: Math.min(opts.draw, s.c.length) }], score: 0 };
    const x = { ...board.x, recycles: (board.x?.recycles || 0) + 1 };
    return { ops: [{ k: 'rc', f: 'w', t: 's', n: board.piles.w.c.length }], score: opts.draw === 1 ? SCORE.recycle1 : SCORE.recycle3, x };
  }
  const { from, to } = move;
  const n = move.n === undefined ? 1 : move.n;
  const ops = [{ k: 'mv', f: from, t: to, n }];
  let score = 0;
  if (to[0] === 'f') score += SCORE.toFoundation;
  else if (from === 'w') score += SCORE.wasteToTableau;
  else if (from[0] === 'f') score += SCORE.offFoundation;
  if (from[0] === 't') {
    const src = board.piles[from];
    if (src.c.length > n && src.d === src.c.length - n) {
      ops.push({ k: 'fl', p: from });
      score += SCORE.turnOver;
    }
  }
  return { ops, score };
}

// Finishing is automatic once every tableau card is face up and the rest can go home in order
// (drawing from the stock when needed).
function autoPlan(board, opts) {
  for (const t of TABLEAU) if (board.piles[t].d > 0) return null;
  if (board.piles.s.c.some((c) => !c)) {
    // A view (stock cards unknown) can only finish when the stock and waste are empty.
    if (board.piles.s.c.length || board.piles.w.c.length) return null;
  }
  return greedyFinish(spec, board, opts, {
    sources: ['w', ...TABLEAU],
    refill: (b) => (b.piles.s.c.length || (b.piles.w.c.length && canRecycle(b, opts)) ? { type: 'draw' } : null),
  });
}

// True when nothing left can move the game forward. It only uses what a player can see, so it is
// false while the stock still has cards to turn.
export function isStuck(board, opts) {
  const { piles } = board;
  if (piles.s.c.length) return false;
  const waste = canRecycle(board, opts) ? piles.w.c : piles.w.c.slice(-1);
  const targets = [...FOUNDATIONS, ...TABLEAU];
  // Any waste card that could be reached and placed somewhere.
  for (const card of waste) {
    const probe = { ...board, piles: { ...piles, w: pile([card], 0) } };
    if (targets.some((to) => !checkMove(probe, { type: 'move', from: 'w', to }, opts))) return false;
  }
  for (const from of TABLEAU) {
    const p = piles[from];
    for (let n = 1; n <= p.c.length - p.d; n++) {
      const rest = p.c.length - n; // cards left behind
      for (const to of targets) {
        if (to === from || checkMove(board, { type: 'move', from, to, n }, opts)) continue;
        if (to[0] === 'f') return false;
        if (rest === p.d && (p.d > 0 || piles[to].c.length)) return false; // turns a card or frees a column
        if (rest > p.d && FOUNDATIONS.some((f) => canFound(p.c[rest - 1], piles[f]))) return false;
      }
    }
  }
  // A card taken back off a foundation only helps if another card can then be built on it.
  const loose = [...waste, ...TABLEAU.map((t) => piles[t].c[piles[t].d]).filter(Boolean)];
  for (const from of FOUNDATIONS) {
    const card = top(piles[from]);
    if (!card || !TABLEAU.some((to) => !checkMove(board, { type: 'move', from, to }, opts))) continue;
    if (loose.some((c) => rank(c) === rank(card) - 1 && isRed(c) !== isRed(card))) return false;
  }
  return true;
}

export const spec = {
  id: 'klondike',
  total: 52,
  options: OPTIONS,
  pileIds: () => PILES,
  deal: (number) => deal(number),
  check: checkMove,
  play: playMove,
  autoPlan,
  cleared: (b) => foundationCount(b) === 52,
  // 2 points for every second under 15 minutes.
  clearBonus: (secs) => Math.max(0, (900 - secs) * 2),
  viewX: (b, opts) => ({
    recycles: b.x?.recycles || 0,
    redealsLeft: opts.redeals === 0 ? null : Math.max(0, opts.redeals - (b.x?.recycles || 0)),
    canRecycle: !b.piles.s.c.length && b.piles.w.c.length > 0 && canRecycle(b, opts),
  }),
  progress: (b) => {
    let hidden = 0;
    for (const t of TABLEAU) hidden += b.piles[t].d;
    return foundationCount(b) * 2 - hidden * 3;
  },
};

export { canRecycle, topUp, upCards, flipIfNeeded };

export default makeRace(spec);
