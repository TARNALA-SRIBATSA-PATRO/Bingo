// TriPeaks: deal, hidden info, legal and hostile moves, wrap, streak scoring, undo, race, proven
// deals, determinism and the bots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { deal, SPOTS, SCORE } from './index.js';
import { botMove } from './bot.js';
import { solve } from './solver.js';
import { SOLVABLE } from './deals.js';
import { pile, seededRng } from '../solitaire/core.js';

const fresh = (options = {}, players = ['ann'], d = SOLVABLE[1][0]) => rules.setupDeal({ players, options, deal: d, now: 1000 });
const withBoard = (st, id, b) => ({ ...st, boards: { ...st.boards, [id]: { ...st.boards[id], b } } });
const empty = (waste) => {
  const piles = { s: pile(['2C', '3C'], 2), w: pile([waste]) };
  for (const s of SPOTS) piles[s.id] = pile([]);
  return { piles, x: { streak: 0 } };
};

test('deal: three peaks of 28, bottom row face up, 23 in the stock', () => {
  const b = deal(91);
  assert.equal(SPOTS.length, 28);
  assert.equal(b.piles.s.c.length, 23);
  assert.equal(b.piles.w.c.length, 1);
  SPOTS.forEach((s) => assert.equal(b.piles[s.id].d, s.row < 3 ? 1 : 0));
  assert.deepEqual(deal(91), b);
  const st = rules.setup({ players: ['a', 'b'], rng: seededRng(2), now: 0 });
  assert.deepEqual(st.boards.a.b, st.boards.b.b);
  assert.throws(() => rules.setup({ players: ['a'], options: { wrap: 2 } }), /bad-option/);
});

test('view hides face-down cards and the stock', () => {
  const v = rules.view(fresh(), 'ann');
  assert.ok(v.mine.piles.s.c.every((c) => c === null));
  assert.equal(SPOTS.filter((s) => v.mine.piles[s.id].c[0] === null).length, 18);
});

test('one up or down, wrap option, covered cards, hostile input', () => {
  const b = empty('KS');
  b.piles.p18 = pile(['AH']);
  b.piles.p19 = pile(['QH']);
  b.piles.p20 = pile(['5H']);
  const on = withBoard(fresh(), 'ann', b);
  const off = withBoard(fresh({ wrap: 0 }), 'ann', b);
  const m = (from) => ({ type: 'move', from, to: 'w' });
  assert.equal(rules.validate(on, 'ann', m('p18')), null);
  assert.equal(rules.validate(off, 'ann', m('p18')), 'not-next');
  assert.equal(rules.validate(off, 'ann', m('p19')), null);
  assert.equal(rules.validate(on, 'ann', m('p20')), 'not-next');
  assert.ok(rules.validate(on, 'ann', m('p0')));
  for (const bad of [{ type: 'move', from: 'w', to: 'p18' }, { type: 'move', from: 's', to: 'w' }, { type: 'move', from: 'p18', to: 'p19' }, { type: 'auto' }, {}, null]) assert.ok(rules.validate(on, 'ann', bad), JSON.stringify(bad));
});

test('streak scoring, turning cards over, undo', () => {
  const b = empty('4S');
  b.piles.p9 = pile(['9D'], 1);
  b.piles.p18 = pile(['5H']);
  b.piles.p19 = pile(['6H']);
  b.piles.p20 = pile(['2H']);
  let st = withBoard(fresh(), 'ann', b);
  st = rules.apply(st, 'ann', { type: 'move', from: 'p18', to: 'w' }, { now: 2000 });
  assert.equal(st.boards.ann.score, 1);
  st = rules.apply(st, 'ann', { type: 'move', from: 'p19', to: 'w' }, { now: 2000 });
  assert.equal(st.boards.ann.score, 3);
  assert.equal(st.boards.ann.b.piles.p9.d, 0, 'uncovered card turns over');
  assert.equal(rules.view(st, 'ann').mine.info.streak, 2);
  st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(st.boards.ann.b.x.streak, 0);
  st = rules.apply(st, 'ann', { type: 'undo' }, { now: 2000 });
  assert.equal(st.boards.ann.b.x.streak, 2);
});

test('clearing wins the race and scores the stock left; a leaver is handled', () => {
  const b = empty('4S');
  b.piles.p27 = pile(['5H']);
  const st = withBoard(fresh({}, ['ann', 'bob']), 'ann', b);
  const won = rules.apply(st, 'ann', { type: 'move', from: 'p27', to: 'w' }, { now: 1000 });
  assert.deepEqual(won.winners, ['ann']);
  assert.ok(won.boards.ann.score >= 1 + SCORE.clear + 2 * SCORE.stockCard);
  assert.deepEqual(rules.removePlayer(st, 'ann', { now: 2000 }).winners, ['bob']);
});

test('every listed deal is solved through the rules; others are flagged', () => {
  for (const wrap of [1, 0]) {
    assert.ok(SOLVABLE[wrap].length > 0);
    for (const n of SOLVABLE[wrap].slice(0, 5)) {
      let st = fresh({ wrap }, ['ann'], n);
      assert.equal(rules.view(st, 'ann').mine.info.checked, true);
      const path = solve(st.boards.ann.b, st.opts, 100000);
      assert.ok(path, `deal ${n}`);
      for (const m of path) st = rules.apply(st, 'ann', m, { now: 2000 });
      assert.equal(st.boards.ann.done, 'clear');
    }
  }
  let odd = 5;
  while (SOLVABLE[0].includes(odd)) odd++;
  assert.equal(rules.view(fresh({ wrap: 0 }, ['ann'], odd), 'ann').mine.info.checked, false);
});

test('bots: always legal, finish, deterministic, under 100 ms', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (let d = 0; d < 5; d++) {
      const play = () => {
        let st = fresh({}, ['bot'], SOLVABLE[1][d]);
        const rng = seededRng(d + 1);
        for (let i = 0; i < 200 && !st.over; i++) {
          const t0 = performance.now();
          const { move } = botMove(rules.view(st, 'bot'), 'bot', level, rng);
          assert.ok(performance.now() - t0 < 100, `${level} slow`);
          assert.equal(rules.validate(st, 'bot', move), null, `${level} ${JSON.stringify(move)}`);
          st = rules.apply(st, 'bot', move, { now: 2000 });
        }
        assert.ok(st.over);
        return st.boards.bot;
      };
      assert.deepEqual(play(), play());
    }
  }
});
