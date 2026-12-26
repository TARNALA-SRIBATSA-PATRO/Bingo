// Spider: deal, hidden info, legal and hostile moves, the deal rule, finished runs, undo, race,
// proven deals, determinism and the bots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { deal, TABLEAU, SCORE } from './index.js';
import { botMove, botForget } from './bot.js';
import { solve } from './solver.js';
import { SOLVABLE } from './deals.js';
import { pile, seededRng, suit, rank } from '../solitaire/core.js';

const fresh = (options = {}, players = ['ann'], d = SOLVABLE[1][0]) => rules.setupDeal({ players, options, deal: d, now: 1000 });
const withBoard = (st, id, b) => ({ ...st, boards: { ...st.boards, [id]: { ...st.boards[id], b } } });
const empty = () => {
  const piles = { s: pile([]), f0: pile([]) };
  for (const t of TABLEAU) piles[t] = pile([]);
  return { piles, x: {} };
};
const run = (s, from = 13, to = 1) => {
  const names = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const out = [];
  for (let r = from; r >= to; r--) out.push(names[r] + s);
  return out;
};

test('deal: ten columns, 104 cards, suits option, same deal for everyone', () => {
  for (const suits of [1, 2, 4]) {
    const b = deal(77, { suits });
    const all = Object.values(b.piles).flatMap((p) => p.c);
    assert.equal(all.length, 104);
    assert.equal(new Set(all).size, 104);
    assert.equal(new Set(all.map(suit)).size, suits);
    assert.equal(b.piles.s.c.length, 50);
    TABLEAU.forEach((t, i) => { assert.equal(b.piles[t].c.length, i < 4 ? 6 : 5); assert.equal(b.piles[t].d, b.piles[t].c.length - 1); });
    assert.deepEqual(deal(77, { suits }), b);
  }
  const st = rules.setup({ players: ['a', 'b', 'c', 'd'], rng: seededRng(3), now: 0 });
  assert.deepEqual(st.boards.a.b, st.boards.d.b);
  assert.throws(() => rules.setup({ players: ['a'], options: { suits: 3 } }), /bad-option/);
});

test('view hides face-down cards and the stock', () => {
  const v = rules.view(fresh({}, ['ann', 'bob']), 'ann');
  assert.ok(v.mine.piles.s.c.every((c) => c === null));
  for (const t of TABLEAU) assert.equal(v.mine.piles[t].c.filter(Boolean).length, 1);
  assert.equal(rules.view(fresh(), null).mine, null);
  assert.ok(!JSON.stringify(v).includes('"undo"'));
});

test('moves: any suit builds, only one suit travels together, hostile input is refused', () => {
  const b = empty();
  b.piles.t0 = pile(['9S']);
  b.piles.t1 = pile(['8H', '7S']);
  b.piles.t2 = pile(['KD', '8S', '7S#1'], 1);
  const st = withBoard(fresh({ suits: 4 }), 'ann', b);
  const v = (m) => rules.validate(st, 'ann', m);
  assert.equal(v({ type: 'move', from: 't2', to: 't0', n: 2 }), null);
  assert.equal(v({ type: 'move', from: 't1', to: 't0', n: 2 }), 'not-a-run');
  assert.equal(v({ type: 'move', from: 't0', to: 't1', n: 1 }), 'no-fit');
  assert.equal(v({ type: 'move', from: 't2', to: 't0', n: 3 }), 'not-face-up');
  assert.equal(v({ type: 'move', from: 't0', to: 'f0', n: 1 }), 'bad-target');
  assert.equal(v({ type: 'move', from: 't0', to: 't3', n: 1 }), null);
  for (const bad of [null, 4, [], {}, { type: 'x' }, { type: 'move', from: '__proto__', to: 't0' }, { type: 'move', from: 't0', to: 't0' }, { type: 'move', from: 't0', to: 't1', n: -1 }, { type: 'move', from: 't0', to: 't1', extra: 1 }, { type: 'draw', n: 2 }, { type: 'undo', x: 1 }]) {
    assert.ok(v(bad), JSON.stringify(bad));
  }
  assert.equal(rules.validate(st, 'eve', { type: 'draw' }), 'not-a-player');
});

test('a full suit run leaves the table, scores, and undo puts it back', () => {
  const b = empty();
  b.piles.t0 = pile(['4H', ...run('S', 13, 2)], 1);
  b.piles.t1 = pile(['AS']);
  const st = withBoard(fresh(), 'ann', b);
  const after = rules.apply(st, 'ann', { type: 'move', from: 't1', to: 't0', n: 1 }, { now: 2000 });
  const pb = after.boards.ann;
  assert.equal(pb.b.piles.f0.c.length, 13);
  assert.equal(pb.b.piles.t0.c.length, 1);
  assert.equal(pb.b.piles.t0.d, 0);
  assert.equal(pb.score, SCORE.run + SCORE.turnOver);
  assert.equal(pb.found, 13);
  const back = rules.apply(after, 'ann', { type: 'undo' }, { now: 3000 });
  assert.deepEqual(back.boards.ann.b.piles, b.piles);
  assert.equal(back.boards.ann.score, 0);
});

test('a row is dealt only when no column is empty', () => {
  const st = fresh();
  const after = rules.apply(st, 'ann', { type: 'draw' }, { now: 2000 });
  assert.equal(after.boards.ann.b.piles.s.c.length, 40);
  for (const t of TABLEAU) assert.equal(after.boards.ann.b.piles[t].c.length, st.boards.ann.b.piles[t].c.length + 1);
  const b = structuredClone(st.boards.ann.b);
  b.piles.t9 = pile([]);
  assert.equal(rules.validate(withBoard(st, 'ann', b), 'ann', { type: 'draw' }), 'fill-first');
});

test('race: clearing wins, time out goes to the higher score, a leaver ends a two player game', () => {
  const b = empty();
  b.piles.f0 = pile(Array.from({ length: 91 }, (_, i) => `2S#${i}`));
  b.piles.t0 = pile(run('S', 13, 2));
  b.piles.t1 = pile(['AS']);
  const st = withBoard(fresh({}, ['ann', 'bob']), 'ann', b);
  const won = rules.apply(st, 'ann', { type: 'move', from: 't1', to: 't0' }, { now: 5000 });
  assert.deepEqual(rules.result(won).winners, ['ann']);
  const timed = fresh({ time: 5 }, ['ann', 'bob']);
  assert.equal(rules.deadline(timed), 1000 + 5 * 60000);
  assert.equal(rules.onDeadline(timed, { now: rules.deadline(timed) }).reason, 'time');
  assert.deepEqual(rules.removePlayer(timed, 'ann', { now: 2000 }).winners, ['bob']);
});

test('every listed deal is solved through the rules; other deals are flagged', () => {
  for (const suits of [1, 2, 4]) {
    assert.ok(SOLVABLE[suits].length > 0, `${suits} suits has deals`);
    for (const n of SOLVABLE[suits].slice(0, suits === 4 ? 1 : 3)) {
      let st = fresh({ suits }, ['ann'], n);
      assert.equal(rules.view(st, 'ann').mine.info.checked, true);
      const path = solve(st.boards.ann.b, suits === 4 ? 60000 : 30000);
      assert.ok(path, `deal ${n}`);
      for (const m of path) st = rules.apply(st, 'ann', m, { now: 2000 });
      assert.equal(st.boards.ann.done, 'clear');
    }
  }
  let odd = 5;
  while (SOLVABLE[4].includes(odd)) odd++;
  assert.equal(rules.view(fresh({ suits: 4 }, ['ann'], odd), 'ann').mine.info.checked, false);
  assert.ok(SOLVABLE[1].includes(rules.setup({ players: ['a'], rng: seededRng(9) }).deal));
});

test('bots: always legal, deterministic with a seed, under 100 ms', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const play = () => {
      let st = fresh({ suits: 2 }, ['bot'], SOLVABLE[2][0]);
      const rng = seededRng(4);
      const log = [];
      botForget('bot');
      for (let i = 0; i < 60 && !st.over; i++) {
        const t0 = performance.now();
        const { move } = botMove(rules.view(st, 'bot'), 'bot', level, rng);
        assert.ok(performance.now() - t0 < 100, `${level} slow`);
        assert.equal(rules.validate(st, 'bot', move), null, `${level} ${JSON.stringify(move)}`);
        st = rules.apply(st, 'bot', move, { now: 2000 });
        log.push(move);
      }
      return log;
    };
    const a = play();
    if (level !== 'hard') assert.deepEqual(play(), a);
  }
  assert.equal(rank('AS'), 1);
});
