// Solitaire table geometry (src/games/solitaire/layout.js): every card inside the felt, the
// top-left index of every fanned card visible, the face-up card on top of its column, stock and
// waste top-left with foundations top-right, cards as large as the room allows, and hit-testing
// that returns the pile under the finger at every card's corners.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLayout, zoneAt, overlapOrder, FAN } from '../src/games/solitaire/layout.js';
import klondike from '../../games/klondike/index.js';
import freecell from '../../games/freecell/index.js';
import { seededRng } from '../../games/solitaire/core.js';

const KLONDIKE = {
  tableau: ['t0', 't1', 't2', 't3', 't4', 't5', 't6'],
  top: [['s', 0], ['w', 1], ['f0', 3], ['f1', 4], ['f2', 5], ['f3', 6]],
  left: [['s', 'w']],
  right: [['f0', 'f1'], ['f2', 'f3']],
};
const FREECELL = {
  tableau: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7'],
  top: [['c0', 0], ['c1', 1], ['c2', 2], ['c3', 3], ['f0', 4], ['f1', 5], ['f2', 6], ['f3', 7]],
  left: [['c0', 'c1'], ['c2', 'c3']],
  right: [['f0', 'f1'], ['f2', 'f3']],
  waste: [],
};
// Felt boxes: the table area left by the game page at common screens, portrait and landscape.
const FELTS = [[300, 400], [340, 470], [392, 720], [620, 250], [895, 290], [748, 820], [1000, 600], [1260, 640], [1900, 760], [2540, 1250]];

function boardOf(rules, deal, options = {}) {
  const st = rules.setup({ players: ['p'], options, rng: seededRng(deal), now: 0 });
  return { st, board: st.boards.p.b };
}

function check(desc, board, w, h, opts = {}) {
  const L = makeLayout(desc, w, h, board, opts);
  const eps = 0.5;
  for (const c of L.cards) {
    assert.ok(c.x >= -eps && c.x + L.cardW <= w + eps, `card ${c.key} x inside at ${w}x${h}`);
    assert.ok(c.y >= -eps && c.y + L.cardH <= h + eps, `card ${c.key} y inside at ${w}x${h}`);
  }
  for (const id of desc.tableau) {
    const col = L.cards.filter((c) => c.pile === id).sort((a, b) => a.index - b.index);
    for (let i = 1; i < col.length; i++) {
      assert.ok(col[i].z > col[i - 1].z, `${id} later card on top`);
      assert.ok(col[i].y > col[i - 1].y, `${id} fans downwards`);
      // A covered face-up card shows its top-left rank and suit.
      if (col[i - 1].up) assert.ok(col[i].y - col[i - 1].y >= Math.min(FAN.upMin * L.cardH, 14) - eps, `${id} index visible at ${w}x${h}`);
    }
    if (col.length) assert.ok(col[col.length - 1].up, `${id} last card face up`);
  }
  return L;
}

test('Klondike: start of every deal fits and reads at every felt size', () => {
  for (const deal of [1, 2, 631876298 % 1000000, 4242]) {
    const { board } = boardOf(klondike, deal, { draw: 1, redeals: 0 });
    for (const [w, h] of FELTS) check(KLONDIKE, board, w, h);
  }
});

test('Klondike: stock and waste top left, foundations top right, tableau below', () => {
  const { board } = boardOf(klondike, 7, { draw: 3, redeals: 0 });
  for (const [w, h] of FELTS) {
    const L = makeLayout(KLONDIKE, w, h, board, { wasteFan: 3 });
    const P = L.piles;
    if (L.wide) {
      assert.ok(h < 480, `side layout only on short felts (${w}x${h})`);
      assert.ok(P.s.x < P.t0.x && P.f0.x > P.t6.x, 'stock left of the tableau, foundations right');
      continue;
    }
    assert.equal(P.s.y, P.w.y);
    assert.ok(P.s.x < P.w.x && P.w.x < P.f0.x, 'stock, then waste, then foundations');
    assert.ok(P.f3.x + L.cardW <= w, 'foundations inside on the right');
    assert.ok(P.t0.y >= P.s.y + L.cardH, 'tableau below the top row');
    // Draw 3 fans the waste right, short of the first foundation.
    assert.ok(P.w.x + 2 * P.w.fanStep + L.cardW <= P.f0.x + 0.5, 'waste fan clear of foundations');
  }
});

test('cards use the room: large on big screens, never wider than the columns allow', () => {
  const { board } = boardOf(klondike, 3, { draw: 1, redeals: 0 });
  const big = makeLayout(KLONDIKE, 1900, 760, board);
  assert.ok(big.cardW >= 120, `1900x760 cards ${big.cardW}px wide`);
  const phone = makeLayout(KLONDIKE, 392, 720, board);
  assert.ok(phone.cardW >= 48, `phone cards ${phone.cardW}px wide`);
  for (const [w, h] of FELTS) {
    const L = makeLayout(KLONDIKE, w, h, board);
    const used = L.piles.t6.x + L.cardW - L.piles.t0.x;
    assert.ok(used <= w, 'tableau fits the width');
  }
});

test('long columns squeeze their fan instead of running off the felt', () => {
  const { board } = boardOf(klondike, 5, { draw: 1, redeals: 0 });
  // A worst case column: 6 face-down cards under a full King to Ace run.
  const run = ['KS', 'QH', 'JS', '10H', '9S', '8H', '7S', '6H', '5S', '4H', '3S', '2H', 'AS'];
  const b = { ...board, piles: { ...board.piles, t6: { c: [null, null, null, null, null, null, ...run], d: 6 } } };
  for (const [w, h] of FELTS) check(KLONDIKE, b, w, h);
});

test('FreeCell: every deal fits and reads, cells left and foundations right', () => {
  for (const deal of [1, 3, 617, 11982]) {
    const { board } = boardOf(freecell, deal);
    for (const [w, h] of FELTS) {
      const L = check(FREECELL, board, w, h);
      if (!L.wide) assert.ok(L.piles.c3.x < L.piles.f0.x && L.piles.f0.y === L.piles.c0.y);
    }
  }
});

test('hit-test: every corner of every visible card is in its own pile', () => {
  const { board } = boardOf(klondike, 9, { draw: 3, redeals: 0 });
  const ids = ['s', 'w', 'f0', 'f1', 'f2', 'f3', ...KLONDIKE.tableau];
  for (const [w, h] of FELTS) {
    const L = makeLayout(KLONDIKE, w, h, board, { wasteFan: 3 });
    for (const c of L.cards) {
      const pts = [[c.x + 2, c.y + 2], [c.x + L.cardW - 2, c.y + 2], [c.x + 2, c.y + L.cardH - 2], [c.x + L.cardW - 2, c.y + L.cardH - 2], [c.x + L.cardW / 2, c.y + L.cardH / 2]];
      for (const [x, y] of pts) assert.equal(zoneAt(L, x, y, ids), c.pile, `${c.key} at ${x},${y} (${w}x${h})`);
    }
    // Under a column, down to the felt edge, still that column; between piles nothing is guessed wrong.
    for (const id of KLONDIKE.tableau) assert.equal(zoneAt(L, L.piles[id].x + L.cardW / 2, h - 2, ids), id);
    // A dragged card box dropped onto a pile overlaps it most.
    for (const id of ids) {
      const p = L.piles[id];
      assert.equal(overlapOrder(L, { x: p.x + 4, y: p.y + 6 }, ids)[0], id, `overlap ${id}`);
    }
  }
});

test('peaks and pyramid: every spot inside the felt and hit-testing finds the card on top', async () => {
  const { PYRAMID_SPOTS, TRIPEAKS_SPOTS } = await import('../../games/solitaire/spots.js');
  for (const [spots, cols, rowStep] of [[PYRAMID_SPOTS, 7, 0.48], [TRIPEAKS_SPOTS, 10, 0.55]]) {
    const desc = { tableau: [], grid: { cols, rowStep, spots }, bottom: [['s', 1], ['w', 2.2]], left: [['s']], right: [['w']] };
    const piles = { s: { c: [null], d: 1 }, w: { c: ['AS'], d: 0 } };
    for (const s of spots) piles[s.id] = { c: ['2S'], d: 0 };
    const ids = Object.keys(piles);
    for (const [w, h] of FELTS) {
      const L = makeLayout(desc, w, h, { piles });
      for (const id of ids) {
        const p = L.piles[id];
        assert.ok(p.x >= -1 && p.x + L.cardW <= w + 1, `${id} ${w}x${h} x ${p.x}`);
        assert.ok(p.y >= -1 && p.y + L.cardH <= h + 1, `${id} ${w}x${h} y ${p.y}`);
      }
      for (const s of spots) {
        const p = L.piles[s.id];
        assert.equal(zoneAt(L, p.x + L.cardW / 2, p.y + L.cardH * 0.25, ids), s.id);
      }
    }
  }
});
