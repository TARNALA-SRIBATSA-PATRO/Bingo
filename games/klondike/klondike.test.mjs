// Klondike rules (and the shared race wrapper): deal, hidden info, legal and illegal moves, the
// stock, scoring, undo, auto-complete, race results, timeouts, leaving, and the bots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { deal, isStuck, SCORE, TABLEAU } from './index.js';
import { botMove } from './bot.js';
import { pile, seededRng, rank } from '../solitaire/core.js';

const P = ['ann', 'bob'];
const fresh = (opts = {}, players = ['ann'], d = 7) => rules.setupDeal({ players, options: opts, deal: d, now: 1000 });
const withBoard = (st, id, b) => ({ ...st, boards: { ...st.boards, [id]: { ...st.boards[id], b } } });
const empty = () => {
  const piles = { s: pile([]), w: pile([]) };
  for (const f of ['f0', 'f1', 'f2', 'f3']) piles[f] = pile([]);
  for (const t of TABLEAU) piles[t] = pile([]);
  return { piles, x: { recycles: 0 } };
};
// A board one step from finished: everything home except the four kings on the tableau.
function nearlyDone() {
  const b = empty();
  ['S', 'H', 'D', 'C'].forEach((s, i) => {
    b.piles['f' + i] = pile(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q'].map((r) => r + s));
    b.piles['t' + i] = pile(['K' + s]);
  });
  return b;
}

test('deal: 7 columns of 1..7, top card up, 24 in the stock, all 52 cards, deterministic', () => {
  const b = deal(123);
  TABLEAU.forEach((t, i) => { assert.equal(b.piles[t].c.length, i + 1); assert.equal(b.piles[t].d, i); });
  assert.equal(b.piles.s.c.length, 24);
  const all = Object.values(b.piles).flatMap((p) => p.c);
  assert.equal(new Set(all).size, 52);
  assert.deepEqual(deal(123), b);
  const st = rules.setup({ players: P, rng: seededRng(1), now: 0 });
  assert.deepEqual(st.boards.ann.b, st.boards.bob.b, 'everyone gets the same deal');
});

test('view hides face-down cards, the stock and other players\' tables', () => {
  const st = fresh({}, P);
  const v = rules.view(st, 'ann');
  assert.deepEqual(v.mine.piles.t6.c.slice(0, 6), [null, null, null, null, null, null]);
  assert.ok(v.mine.piles.t6.c[6]);
  assert.ok(v.mine.piles.s.c.every((c) => c === null));
  assert.deepEqual(Object.keys(v.progress.bob).sort(), ['at', 'done', 'found', 'moves', 'score']);
  const text = JSON.stringify(v);
  const hidden = st.boards.ann.b.piles.t6.c[0];
  assert.ok(!new RegExp(`"${hidden}"`).test(JSON.stringify(v.mine.piles.t6)));
  assert.ok(!text.includes('"undo"'));
  const spect = rules.view(st, null);
  assert.equal(spect.mine, null);
});

test('drawing one, drawing three, recycling and the redeal limit', () => {
  let st = fresh({ draw: 3, redeals: 3 });
  st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(st.boards.ann.b.piles.w.c.length, 3);
  assert.equal(st.boards.ann.b.piles.s.c.length, 21);
  for (let i = 0; i < 7; i++) st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(st.boards.ann.b.piles.s.c.length, 0);
  for (let k = 0; k < 3; k++) {
    st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 }); // recycle
    for (let i = 0; i < 8; i++) st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  }
  assert.equal(rules.validate(st, 'ann', { type: 'draw' }), 'no-redeals');
  assert.equal(rules.view(st, 'ann').mine.info.redealsLeft, 0);
  let one = fresh({ draw: 1 });
  one = rules.apply(one, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(one.boards.ann.b.piles.w.c.length, 1);
});

test('legal and illegal moves', () => {
  const b = empty();
  b.piles.t0 = pile(['3D', '8S'], 1);
  b.piles.t1 = pile(['9H']);
  b.piles.t2 = pile(['QC']);
  b.piles.t3 = pile(['KS', 'QH', 'JS'], 0);
  b.piles.w = pile(['AH', '7D']);
  b.piles.s = pile(['5C'], 1);
  b.piles.f0 = pile(['AS']);
  const st = withBoard(fresh(), 'ann', b);
  const v = (m) => rules.validate(st, 'ann', m);
  assert.equal(v({ type: 'move', from: 't0', to: 't1', n: 1 }), null, '8S on 9H');
  assert.equal(v({ type: 'move', from: 'w', to: 't0', n: 1 }), null, '7D on 8S');
  assert.equal(v({ type: 'move', from: 't1', to: 't2', n: 1 }), 'no-fit', '9H on QC');
  assert.equal(v({ type: 'move', from: 't2', to: 't4', n: 1 }), 'kings-only');
  assert.equal(v({ type: 'move', from: 't3', to: 't4', n: 3 }), null, 'king run to empty column');
  assert.equal(v({ type: 'move', from: 't0', to: 't1', n: 2 }), 'not-face-up');
  assert.equal(v({ type: 'move', from: 's', to: 't1', n: 1 }), 'bad-pile');
  assert.equal(v({ type: 'move', from: 't1', to: 'w', n: 1 }), 'bad-target');
  assert.equal(v({ type: 'move', from: 'w', to: 'f1', n: 2 }), 'one-card-only');
  assert.equal(v({ type: 'move', from: 't3', to: 'f1', n: 1 }), 'no-fit');
  assert.equal(v({ type: 'move', from: 'f0', to: 'f1', n: 1 }), 'bad-target');
  assert.equal(v({ type: 'move', from: 'x9', to: 't1' }), 'bad-pile');
  assert.equal(v({ type: 'move', from: 't1', to: 't1' }), 'same-pile');
  assert.equal(v({ type: 'move', from: 't0', to: 't1', n: 0 }), 'bad-move');
  assert.equal(v({ type: 'move', from: 't0', to: 't1', extra: 1 }), 'bad-move');
  assert.equal(v({ type: 'teleport' }), 'bad-move');
  assert.equal(v(null), 'bad-move');
  assert.equal(v([1]), 'bad-move');
  assert.equal(rules.validate(st, 'zed', { type: 'draw' }), 'not-a-player');
  assert.equal(v({ type: 'undo' }), 'nothing-to-undo');
  assert.equal(v({ type: 'auto' }), 'not-solved-yet');
});

test('standard scoring, automatic turn-over and undo', () => {
  const b = empty();
  b.piles.t0 = pile(['3D', '8S'], 1);
  b.piles.t1 = pile(['9H']);
  b.piles.w = pile(['5C', 'AH']);
  b.piles.t2 = pile(['2S']);
  const st0 = withBoard(fresh(), 'ann', b);
  let st = rules.apply(st0, 'ann', { type: 'move', from: 'w', to: 'f0', n: 1 }, { now: 2000 });
  assert.equal(st.boards.ann.score, SCORE.toFoundation);
  st = rules.apply(st, 'ann', { type: 'move', from: 't0', to: 't1', n: 1 }, { now: 2000 });
  assert.equal(st.boards.ann.b.piles.t0.d, 0, 'the card underneath turns over');
  assert.equal(st.boards.ann.score, SCORE.toFoundation + SCORE.turnOver);
  st = rules.apply(st, 'ann', { type: 'move', from: 'f0', to: 't2', n: 1 }, { now: 2000 });
  assert.equal(st.boards.ann.score, SCORE.toFoundation + SCORE.turnOver + SCORE.offFoundation);
  // Undo walks back to the start, restoring the board and the score.
  let u = st;
  while (u.boards.ann.undo.length) u = rules.apply(u, 'ann', { type: 'undo' }, { now: 2000 });
  assert.deepEqual(u.boards.ann.b, st0.boards.ann.b);
  assert.equal(u.boards.ann.score, 0);
  assert.equal(u.boards.ann.moves, 6);
  assert.equal(u.boards.ann.b.piles.t0.d, 1, 'the turned card goes face down again');
  // Score never goes below zero; turning the waste over costs 100 with draw one.
  let r = withBoard(fresh({ draw: 1 }), 'ann', { ...empty(), piles: { ...empty().piles, w: pile(['5C']), t0: pile(['KD']) } });
  r = rules.apply(r, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(r.boards.ann.score, 0);
  assert.equal(r.boards.ann.b.x.recycles, 1);
});

test('auto-complete clears the table; solo clear wins with a time bonus', () => {
  const st0 = withBoard(fresh(), 'ann', nearlyDone());
  const v = rules.view(st0, 'ann');
  assert.equal(v.mine.canAuto, true);
  assert.equal(v.endsAt, null, 'alone there is no clock');
  const st = rules.apply(st0, 'ann', { type: 'auto' }, { now: 61000 });
  assert.equal(st.over, true);
  assert.equal(st.boards.ann.found, 52);
  assert.equal(st.boards.ann.done, 'clear');
  assert.equal(st.boards.ann.score, 4 * SCORE.toFoundation + (900 - 60) * 2);
  assert.deepEqual(rules.result(st).winners, ['ann']);
  assert.equal(rules.validate(st, 'ann', { type: 'draw' }), 'game-over');
  // Not offered while cards are face down.
  const b = nearlyDone();
  b.piles.t4 = pile(['5H', '6H'], 1);
  assert.equal(rules.view(withBoard(fresh(), 'ann', b), 'ann').mine.canAuto, false);
});

test('race: first to clear wins at once; the others keep only their progress', () => {
  let st = fresh({ time: 5 }, P);
  assert.equal(st.endsAt, 1000 + 5 * 60000);
  assert.deepEqual(rules.actors(st).sort(), ['ann', 'bob']);
  st = withBoard(st, 'bob', nearlyDone());
  st = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  st = rules.apply(st, 'bob', { type: 'auto' }, { now: 3000 });
  const r = rules.result(st);
  assert.deepEqual(r.winners, ['bob']);
  assert.equal(r.draw, false);
  assert.equal(rules.view(st, 'ann').progress.bob.found, 52);
});

test('race: time up ranks by score, then cards home; ties are a draw', () => {
  let st = fresh({ time: 5 }, P);
  st = { ...st, boards: { ...st.boards, ann: { ...st.boards.ann, score: 40, found: 4 }, bob: { ...st.boards.bob, score: 25, found: 6 } } };
  assert.equal(rules.deadline(st), st.endsAt);
  assert.equal(rules.onDeadline(st, { now: st.endsAt - 1 }), st, 'not yet');
  const done = rules.onDeadline(st, { now: st.endsAt });
  assert.deepEqual(rules.result(done).winners, ['ann']);
  const tie = rules.onDeadline({ ...st, boards: { ...st.boards, bob: { ...st.boards.bob, score: 40, found: 4 } } }, { now: st.endsAt });
  assert.equal(rules.result(tie).draw, true);
  // A move after time is up ends the game instead.
  const late = rules.apply(st, 'ann', { type: 'draw' }, { now: st.endsAt + 5 });
  assert.equal(late.reason, 'time');
});

test('stopping and leaving', () => {
  let st = fresh({}, ['ann', 'bob', 'cy']);
  st = rules.apply(st, 'ann', { type: 'resign' }, { now: 5000 });
  assert.equal(st.over, false);
  assert.deepEqual(rules.actors(st).sort(), ['bob', 'cy']);
  assert.equal(rules.validate(st, 'ann', { type: 'draw' }), 'finished');
  st = rules.removePlayer(st, 'cy', { now: 6000 });
  assert.equal(st.over, false, 'bob is still playing');
  st = rules.removePlayer(st, 'ann', { now: 6000 });
  assert.equal(st.over, true, 'the last one at the table wins');
  assert.deepEqual(rules.result(st).winners, ['bob']);
  // Everyone stops: best score wins.
  let s2 = fresh({}, P);
  s2 = { ...s2, boards: { ...s2.boards, bob: { ...s2.boards.bob, score: 10 } } };
  s2 = rules.apply(s2, 'ann', { type: 'resign' }, { now: 2000 });
  s2 = rules.apply(s2, 'bob', { type: 'resign' }, { now: 2000 });
  assert.deepEqual(rules.result(s2).winners, ['bob']);
  // Alone: stopping ends the game without a win.
  const solo = rules.apply(fresh(), 'ann', { type: 'resign' }, { now: 2000 });
  assert.deepEqual(rules.result(solo).winners, []);
  assert.equal(rules.result(solo).draw, false);
  assert.equal(rules.removePlayer(solo, 'ann'), solo, 'over is over');
});

test('options are checked; setup rejects bad players', () => {
  assert.throws(() => rules.setup({ players: ['a'], options: { draw: 2 }, rng: Math.random }));
  assert.throws(() => rules.setup({ players: [], rng: Math.random }));
  assert.throws(() => rules.setup({ players: ['a', 'a'], rng: Math.random }));
  assert.throws(() => rules.setup({ players: ['a', 'b', 'c', 'd', 'e'], rng: Math.random }));
  const st = rules.setup({ players: ['a'], options: { draw: '3', time: '15' }, rng: Math.random });
  assert.equal(st.opts.draw, 3);
  assert.equal(rules.minPlayers, 1);
  assert.equal(rules.maxPlayers, 4);
});

test('state stays plain JSON and apply never mutates', () => {
  const st = fresh({}, P);
  const snap = JSON.stringify(st);
  rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(JSON.stringify(st), snap);
  assert.deepEqual(JSON.parse(snap), st);
});

test('bots play legal moves to the end at every level, from their own view only', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (let d = 1; d <= 6; d++) {
      let st = rules.setupDeal({ players: ['b'], deal: d, now: 0 });
      const rng = seededRng(d);
      for (let i = 0; i < 2000 && !st.over; i++) {
        const out = botMove(rules.view(st, 'b'), 'b', level, rng);
        assert.ok(out.move, 'a move');
        assert.ok(out.thinkMs >= 300 && out.thinkMs <= 6000, 'human-like pace');
        assert.equal(rules.validate(st, 'b', out.move), null, JSON.stringify(out.move));
        st = rules.apply(st, 'b', out.move, { now: i * 1000 });
      }
      assert.equal(st.over, true, `${level} deal ${d} finished or stopped`);
    }
  }
});

test('ranks run ace low', () => { assert.equal(rank('AS'), 1); });

test('stuck is reported only when nothing can move the game on', () => {
  const opts = { draw: 1, redeals: 0 };
  const board = (cols, extra = {}) => {
    const piles = { s: pile([]), w: pile([]), f0: pile([]), f1: pile([]), f2: pile([]), f3: pile([]) };
    TABLEAU.forEach((id, i) => { piles[id] = cols[i] || pile([]); });
    return { piles: { ...piles, ...extra }, x: { recycles: 0 } };
  };
  const blocked = ['9S', '9C', '7S', '7C', '5S', '5C', '3S'].map((c) => pile([null, c], 1));
  assert.equal(isStuck(board(blocked), opts), true);
  assert.equal(isStuck(board(blocked, { s: pile([null], 1) }), opts), false);
  assert.equal(isStuck(board(blocked, { w: pile(['8H', '2S']) }), opts), false);
  assert.equal(isStuck(board(blocked, { w: pile(['8H', '2S']) }), { draw: 1, redeals: 3 }), false);
  assert.equal(isStuck({ ...board(blocked, { w: pile(['8H', '2S']) }), x: { recycles: 3 } }, { draw: 1, redeals: 3 }), true);
  assert.equal(isStuck(board([pile([null, '8H'], 1), ...blocked.slice(1)]), opts), false);
  for (let n = 1; n <= 20; n++) assert.equal(isStuck(deal(n), opts), false);
});
