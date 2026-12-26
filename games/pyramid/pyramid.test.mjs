// Pyramid: deal, legal and hostile moves, the stock and its passes, scoring, undo, race, proven
// deals, determinism and the bots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { deal, SPOTS } from './index.js';
import { botMove, botForget } from './bot.js';
import { solve } from './solver.js';
import { SOLVABLE } from './deals.js';
import { pile, seededRng, rank } from '../solitaire/core.js';

const fresh = (options = {}, players = ['ann'], d = SOLVABLE[3][0]) => rules.setupDeal({ players, options, deal: d, now: 1000 });
const withBoard = (st, id, b) => ({ ...st, boards: { ...st.boards, [id]: { ...st.boards[id], b } } });
const empty = () => {
  const piles = { s: pile([]), w: pile([]), f0: pile([]) };
  for (const s of SPOTS) piles[s.id] = pile([]);
  return { piles, x: { recycles: 0 } };
};

test('deal: 28 in the pyramid, 24 in the stock, deterministic, shared in a race', () => {
  const b = deal(55);
  assert.equal(SPOTS.length, 28);
  assert.equal(b.piles.s.c.length, 24);
  assert.equal(new Set(Object.values(b.piles).flatMap((p) => p.c)).size, 52);
  assert.deepEqual(deal(55), b);
  const st = rules.setup({ players: ['a', 'b'], rng: seededRng(2), now: 0 });
  assert.deepEqual(st.boards.a.b, st.boards.b.b);
  assert.throws(() => rules.setup({ players: ['a'], options: { passes: 2 } }), /bad-option/);
});

test('view shows the pyramid, hides the stock', () => {
  const v = rules.view(fresh(), 'ann');
  assert.ok(v.mine.piles.s.c.every((c) => c === null));
  assert.ok(SPOTS.every((s) => v.mine.piles[s.id].c[0]));
});

test('only uncovered pairs of 13 and lone Kings come off', () => {
  const b = empty();
  b.piles.p15 = pile(['6S']);
  b.piles.p21 = pile(['7H']);
  b.piles.p23 = pile(['KD']);
  b.piles.p27 = pile(['5C']);
  b.piles.w = pile(['8D']);
  const st = withBoard(fresh(), 'ann', b);
  const v = (m) => rules.validate(st, 'ann', m);
  assert.equal(v({ type: 'move', from: 'p21', to: 'p15' }), 'covered');
  assert.equal(v({ type: 'move', from: 'w', to: 'p27' }), null);
  assert.equal(v({ type: 'move', from: 'p23', to: 'f0' }), null);
  assert.equal(v({ type: 'move', from: 'p27', to: 'f0' }), 'not-13');
  assert.equal(v({ type: 'move', from: 'p27', to: 'p23' }), 'not-13');
  assert.equal(v({ type: 'move', from: 'f0', to: 'p27' }), 'not-face-up');
  for (const bad of [{ type: 'move', from: 's', to: 'p27' }, { type: 'move', from: 'p27', to: 's' }, { type: 'move', from: 'p99', to: 'f0' }, { type: 'move', from: 'p27', to: 'p27' }, { type: 'move', from: 'p27', to: 'f0', n: 2 }, { type: 'auto' }, null, 'x']) assert.ok(v(bad), JSON.stringify(bad));
});

test('passes: one or three times through the stock', () => {
  for (const passes of [1, 3]) {
    let st = fresh({ passes });
    let recycles = 0;
    for (let i = 0; i < 200 && !rules.validate(st, 'ann', { type: 'draw' }); i++) {
      if (!st.boards.ann.b.piles.s.c.length) recycles++;
      st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
    }
    assert.equal(recycles, passes - 1);
    assert.equal(rules.validate(st, 'ann', { type: 'draw' }), 'no-redeals');
  }
});

test('clearing scores, wins the race, and undo restores', () => {
  const b = empty();
  b.piles.p0 = pile(['KS']);
  const st = withBoard(fresh({}, ['ann', 'bob']), 'ann', b);
  const won = rules.apply(st, 'ann', { type: 'move', from: 'p0', to: 'f0' }, { now: 3000 });
  assert.equal(won.over, true);
  assert.deepEqual(won.winners, ['ann']);
  assert.equal(won.boards.ann.found, 28);
  assert.ok(won.boards.ann.score > 100);
  const mid = rules.apply(fresh(), 'ann', { type: 'draw' }, { now: 2000 });
  assert.deepEqual(rules.apply(mid, 'ann', { type: 'undo' }, { now: 3000 }).boards.ann.b.piles, fresh().boards.ann.b.piles);
  assert.deepEqual(rules.removePlayer(st, 'bob', { now: 2000 }).winners, ['ann']);
});

test('every listed deal is solved through the rules; others are flagged', () => {
  for (const passes of [1, 3]) {
    assert.ok(SOLVABLE[passes].length > 0);
    for (const n of SOLVABLE[passes].slice(0, 5)) {
      let st = fresh({ passes }, ['ann'], n);
      assert.equal(rules.view(st, 'ann').mine.info.checked, true);
      const path = solve(st.boards.ann.b, st.opts, 60000);
      assert.ok(path, `deal ${n}`);
      for (const m of path) st = rules.apply(st, 'ann', m, { now: 2000 });
      assert.equal(st.boards.ann.done, 'clear');
    }
  }
  let odd = 5;
  while (SOLVABLE[1].includes(odd)) odd++;
  assert.equal(rules.view(fresh({ passes: 1 }, ['ann'], odd), 'ann').mine.info.checked, false);
  assert.equal(rank('KS'), 13);
});

test('bots: always legal, finish, under 100 ms', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (let d = 0; d < 5; d++) {
      let st = fresh({}, ['bot'], SOLVABLE[3][d]);
      const rng = seededRng(d + 1);
      botForget('bot');
      for (let i = 0; i < 400 && !st.over; i++) {
        const t0 = performance.now();
        const { move } = botMove(rules.view(st, 'bot'), 'bot', level, rng);
        assert.ok(performance.now() - t0 < 100, `${level} slow`);
        assert.equal(rules.validate(st, 'bot', move), null, `${level} ${JSON.stringify(move)}`);
        st = rules.apply(st, 'bot', move, { now: 2000 });
      }
      assert.ok(st.over);
    }
  }
});
