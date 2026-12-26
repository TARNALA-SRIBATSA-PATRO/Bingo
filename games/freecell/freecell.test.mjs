// FreeCell rules: deal, cells, the supermove limit, safe autoplay, undo, auto-complete, only
// solvable deals, race results, and the solver and bots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { deal, isStuck, pickDeal, moveCapacity, TABLEAU, CELLS } from './index.js';
import { UNSOLVED, DEAL_RANGE } from './deals.js';
import { botMove, botForget } from './bot.js';
import { fromBoard, solve, toGameMove } from './solver.js';
import { pile, seededRng } from '../solitaire/core.js';

const fresh = (players = ['ann'], d = 1) => rules.setupDeal({ players, deal: d, now: 0 });
const withBoard = (st, id, b) => ({ ...st, boards: { ...st.boards, [id]: { ...st.boards[id], b } } });
const empty = () => {
  const piles = {};
  for (const id of [...CELLS, 'f0', 'f1', 'f2', 'f3', ...TABLEAU]) piles[id] = pile([]);
  return { piles, x: {} };
};

test('deal: 7,7,7,7,6,6,6,6 all face up; same number, same table', () => {
  const b = deal(500);
  assert.deepEqual(TABLEAU.map((t) => b.piles[t].c.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.ok(TABLEAU.every((t) => b.piles[t].d === 0));
  assert.equal(new Set(TABLEAU.flatMap((t) => b.piles[t].c)).size, 52);
  assert.deepEqual(deal(500), b);
});

test('only deals the solver cleared are dealt', () => {
  const bad = new Set(UNSOLVED);
  const r = seededRng(3);
  for (let i = 0; i < 2000; i++) {
    const n = pickDeal(r);
    assert.ok(n >= 1 && n <= DEAL_RANGE && !bad.has(n));
  }
  assert.ok(UNSOLVED.length < DEAL_RANGE / 100);
});

test('cells, columns, foundations: legal and illegal moves', () => {
  const b = empty();
  b.piles.t0 = pile(['KS', '9H', '8C']);
  b.piles.t1 = pile(['10S']);
  b.piles.t2 = pile(['5D']);
  b.piles.c0 = pile(['QD']);
  b.piles.f0 = pile(['AH', '2H', '3H']);
  const st = withBoard(fresh(), 'ann', b);
  const v = (m) => rules.validate(st, 'ann', m);
  assert.equal(v({ type: 'move', from: 't0', to: 't1', n: 2 }), null, '9H 8C onto 10S');
  assert.equal(v({ type: 'move', from: 't0', to: 't1', n: 3 }), 'not-a-run');
  assert.equal(v({ type: 'move', from: 't2', to: 'c0' }), 'cell-taken');
  assert.equal(v({ type: 'move', from: 't2', to: 'c1' }), null);
  assert.equal(v({ type: 'move', from: 't0', to: 'c1', n: 2 }), 'one-card-only');
  assert.equal(v({ type: 'move', from: 'c0', to: 't3' }), null, 'any card fills an empty column');
  assert.equal(v({ type: 'move', from: 't2', to: 'f0' }), 'no-fit');
  assert.equal(v({ type: 'move', from: 'f0', to: 't3' }), 'bad-pile', 'cards stay home');
  assert.equal(v({ type: 'move', from: 't2', to: 't1' }), 'no-fit');
});

test('supermove limit: (free cells + 1) x 2^(empty columns)', () => {
  const b = empty();
  b.piles.t0 = pile(['KS', 'QH', 'JS', '10H', '9S', '8H']);
  b.piles.t1 = pile(['KC']);
  b.piles.t2 = pile(['2C']); b.piles.t3 = pile(['3C']); b.piles.t4 = pile(['4C']); b.piles.t5 = pile(['5D']); b.piles.t6 = pile(['6C']); b.piles.t7 = pile(['7C']);
  for (const c of CELLS) b.piles[c] = pile(['2S']);
  b.piles.c0 = pile([]);
  // One free cell, no empty column: 2 cards.
  assert.equal(moveCapacity(b, 't1'), 2);
  const st = withBoard(fresh(), 'ann', b);
  assert.equal(rules.validate(st, 'ann', { type: 'move', from: 't0', to: 't1', n: 5 }), 'too-many');
  b.piles.c1 = pile([]);
  b.piles.t7 = pile([]);
  // Two free cells and one empty column: 6 (moving into a non-empty column).
  assert.equal(moveCapacity(b, 't1'), 6);
  // Moving into the empty column itself does not count it: 3.
  assert.equal(moveCapacity(b, 't7'), 3);
  const st2 = withBoard(fresh(), 'ann', b);
  assert.equal(rules.validate(st2, 'ann', { type: 'move', from: 't0', to: 't1', n: 5 }), null);
  assert.equal(rules.validate(st2, 'ann', { type: 'move', from: 't0', to: 't7', n: 4 }), 'too-many');
});

test('safe autoplay sends cards home after a move, and undo takes it all back', () => {
  const b = empty();
  b.piles.t0 = pile(['5D', 'AS']);
  b.piles.t1 = pile(['2S', '9H']);
  b.piles.t2 = pile(['KC']);
  const st0 = withBoard(fresh(), 'ann', b);
  const st = rules.apply(st0, 'ann', { type: 'move', from: 't1', to: 'c0' }, { now: 1000 });
  const fb = st.boards.ann.b;
  const home = ['f0', 'f1', 'f2', 'f3'].flatMap((f) => fb.piles[f].c);
  assert.deepEqual(home.sort(), ['2S', 'AS']);
  assert.equal(st.boards.ann.score, 20);
  const back = rules.apply(st, 'ann', { type: 'undo' }, { now: 1000 });
  assert.deepEqual(back.boards.ann.b, st0.boards.ann.b);
  assert.equal(back.boards.ann.score, 0);
});

test('auto-complete once every column only descends', () => {
  const b = empty();
  ['S', 'H', 'D', 'C'].forEach((s, i) => { b.piles['f' + i] = pile(['A', '2', '3', '4', '5', '6', '7', '8', '9'].map((r) => r + s)); });
  b.piles.t0 = pile(['KS', 'QH', 'JS', '10H']);
  b.piles.t1 = pile(['KH', 'QS', 'JH', '10S']);
  b.piles.t2 = pile(['KD', 'QC', 'JD', '10C']);
  b.piles.t3 = pile(['KC', 'QD', 'JC']);
  b.piles.c0 = pile(['10D']);
  const st = withBoard(fresh(), 'ann', b);
  assert.equal(rules.view(st, 'ann').mine.canAuto, true);
  const done = rules.apply(st, 'ann', { type: 'auto' }, { now: 1000 });
  assert.equal(done.over, true);
  assert.deepEqual(rules.result(done).winners, ['ann']);
  const b2 = { ...b, piles: { ...b.piles, t3: pile(['JC', 'QD', 'KC']) } };
  assert.equal(rules.view(withBoard(fresh(), 'ann', b2), 'ann').mine.canAuto, false);
});

test('solver solutions replay move for move through the rules', () => {
  for (const d of [1, 2, 3, 17, 21]) {
    let st = fresh(['a'], d);
    const r = solve(fromBoard(st.boards.a.b), { budget: 60000 });
    assert.ok(r.solved, `deal ${d}`);
    for (const m of r.path) {
      const gm = toGameMove(m, st.boards.a.b);
      assert.equal(rules.validate(st, 'a', gm), null);
      st = rules.apply(st, 'a', gm, { now: 1000 });
    }
    assert.equal(st.boards.a.done, 'clear');
  }
});

test('race: the same deal for everyone, first clear wins, leaving', () => {
  let st = rules.setup({ players: ['ann', 'bob'], options: { time: 10 }, rng: seededRng(2), now: 0 });
  assert.deepEqual(st.boards.ann.b, st.boards.bob.b);
  assert.equal(rules.view(st, 'ann').mine.piles.t0.c.every(Boolean), true, 'nothing hidden in FreeCell');
  st = rules.removePlayer(st, 'bob', { now: 1000 });
  assert.deepEqual(rules.result(st).winners, ['ann']);
});

test('bots clear deals at every level with legal, quick moves', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (const d of [4, 5]) {
      const id = `t-${level}-${d}`;
      let st = rules.setupDeal({ players: [id], deal: d, now: 0 });
      const rng = seededRng(d);
      for (let i = 0; i < 1500 && !st.over; i++) {
        const out = botMove(rules.view(st, id), id, level, rng);
        assert.equal(rules.validate(st, id, out.move), null, JSON.stringify(out.move));
        st = rules.apply(st, id, out.move, { now: i * 1000 });
      }
      assert.equal(st.over, true);
      if (level === 'hard') assert.equal(st.boards[id].done, 'clear');
      botForget(id);
    }
  }
});

test('stuck is reported only for a lost position', () => {
  const board = (cols, cells) => {
    const piles = { f0: pile([]), f1: pile([]), f2: pile([]), f3: pile([]) };
    TABLEAU.forEach((id, i) => { piles[id] = pile(cols[i]); });
    CELLS.forEach((id, i) => { piles[id] = pile([cells[i]]); });
    return { piles, x: {} };
  };
  const cols = ['KS', 'KC', 'KH', 'KD', 'JS', 'JC', '9S', '9C'].map((c) => [c]);
  assert.equal(isStuck(board(cols, ['7S', '7C', '5S', '5C'])), true);
  assert.equal(isStuck(board(cols, ['AS', '7C', '5S', '5C'])), false);
  assert.equal(isStuck(deal(1)), false);
});
