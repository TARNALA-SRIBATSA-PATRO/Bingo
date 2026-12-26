// Shared solitaire core: cards, seeded deals, the pile machine and its undo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rank, suit, isRed, face, altBelow, isAltRun, isSuitRun, dealDeck, seededRng, pile, applyOp, undoOp,
  runOps, unrunOps, visibleBoard, canFound, foundationFor, foundationCount, hiddenCount, newDealNumber, MAX_DEAL,
} from './core.js';

test('card helpers', () => {
  assert.equal(rank('AS'), 1);
  assert.equal(rank('10H'), 10);
  assert.equal(rank('KD'), 13);
  assert.equal(rank(null), 0);
  assert.equal(suit('QC'), 'C');
  assert.equal(face('AS#1'), 'AS');
  assert.equal(rank('7H#1'), 7);
  assert.ok(isRed('5D') && !isRed('5S'));
  assert.ok(altBelow('6H', '7S'));
  assert.ok(!altBelow('6S', '7S'));
  assert.ok(isAltRun(['9H', '8S', '7D']));
  assert.ok(!isAltRun(['9H', '8S', '6D']));
  assert.ok(isSuitRun(['9H', '8H', '7H']));
  assert.ok(!isSuitRun(['9H', '8S']));
});

test('deals are seeded, complete and distinct', () => {
  const a = dealDeck(42), b = dealDeck(42), c = dealDeck(43);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(new Set(a).size, 52);
  const two = dealDeck(5, { decks: 2 });
  assert.equal(two.length, 104);
  assert.equal(new Set(two).size, 104, 'second copies carry a #1 suffix');
  const spider1 = dealDeck(5, { decks: 2, suits: ['S'] });
  assert.equal(spider1.length, 104);
  assert.ok(spider1.every((c) => suit(c) === 'S'));
  const r = seededRng(9);
  for (let i = 0; i < 100; i++) { const n = newDealNumber(r); assert.ok(n >= 1 && n <= MAX_DEAL); }
});

test('ops apply and undo exactly, without mutating', () => {
  const b0 = { piles: { s: pile(['AS', '2S', '3S'], 3), w: pile([]), t0: pile(['KH', 'QS'], 1), t1: pile(['JH'], 0), f0: pile([]) }, x: {} };
  const snap = JSON.stringify(b0);
  const ops = [
    { k: 'dl', f: 's', t: 'w', n: 2 },
    { k: 'mv', f: 't0', t: 't1', n: 1 },
    { k: 'fl', p: 't0' },
    { k: 'mv', f: 'w', t: 'f0', n: 1 },
  ];
  const b1 = runOps(b0, ops);
  assert.equal(JSON.stringify(b0), snap, 'input untouched');
  assert.deepEqual(b1.piles.w.c, ['3S']);
  assert.deepEqual(b1.piles.s.c, ['AS']);
  assert.deepEqual(b1.piles.f0.c, ['2S']);
  assert.deepEqual(b1.piles.t1.c, ['JH', 'QS']);
  assert.equal(b1.piles.t0.d, 0);
  assert.deepEqual(unrunOps(b1, ops), b0);
  // Recycle the waste.
  const b2 = runOps(b0, [{ k: 'dl', f: 's', t: 'w', n: 3 }]);
  const rc = { k: 'rc', f: 'w', t: 's', n: 3 };
  const b3 = applyOp(b2, rc);
  assert.deepEqual(b3.piles.s.c, ['AS', '2S', '3S']);
  assert.equal(b3.piles.s.d, 3);
  assert.deepEqual(undoOp(b3, rc), b2);
});

test('visible board hides face-down cards, foundations', () => {
  const b = { piles: { t0: pile(['KH', 'QS', 'JD'], 2), f0: pile(['AH']), f1: pile([]) }, x: {} };
  const v = visibleBoard(b);
  assert.deepEqual(v.piles.t0.c, [null, null, 'JD']);
  assert.equal(hiddenCount(b), 2);
  assert.equal(foundationCount(b), 1);
  assert.ok(canFound('2H', b.piles.f0));
  assert.ok(!canFound('2S', b.piles.f0));
  assert.ok(canFound('AS', b.piles.f1));
  assert.equal(foundationFor(b, '2H', ['f0', 'f1']), 'f0');
  assert.equal(foundationFor(b, 'AD', ['f0', 'f1']), 'f1');
  assert.equal(foundationFor(b, '5D', ['f0', 'f1']), null);
});
