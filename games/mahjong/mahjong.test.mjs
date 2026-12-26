import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { SHUFFLES } from './index.js';
import { botMove } from './bot.js';
import { LAYOUT_IDS, PAIRS, TILES, geometry, deal, reshuffle, matches, openPairs, isFree, group, isHidden, visibleTiles, HIDDEN } from './field.js';
import { seededRng } from '../puzzlekit/race.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({
  id: 'mahjong',
  rules,
  botMove,
  shown: (board, s) => ({ ...board, tiles: visibleTiles(geometry(s.options.layout), board.tiles) }),
});

const start = (n = 1, seed = 5, options = {}) => rules.setup({ players: ['a', 'b', 'c', 'd'].slice(0, n), options, rng: seededRng(seed), now: 0 });

// Plays the removal order the dealer built; every step must be a legal move.
test('mahjong: every layout holds 144 supported tiles and every deal can be cleared', () => {
  for (const layout of LAYOUT_IDS) {
    const g = geometry(layout);
    assert.equal(g.pos.length, TILES);
    g.pos.forEach((p, i) => {
      g.pos.forEach((q, j) => { if (i < j && p.z === q.z) assert.ok(Math.abs(p.x - q.x) >= 2 || Math.abs(p.y - q.y) >= 2, 'no overlap'); });
      if (p.z) assert.ok(g.pos.some((q) => q.z === p.z - 1 && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2), 'supported');
    });
    for (let seed = 1; seed <= 25; seed += 1) {
      const { tiles, order } = deal(layout, seededRng(seed));
      const count = {};
      for (const f of tiles) count[f] = (count[f] || 0) + 1;
      for (let f = 0; f < 42; f += 1) assert.equal(count[f], f < 34 ? 4 : 1);
      const left = [...tiles];
      for (const [a, b] of order) {
        const has = (i) => left[i] >= 0;
        assert.ok(isFree(g, has, a) && isFree(g, has, b) && matches(left[a], left[b]));
        left[a] = -1;
        left[b] = -1;
      }
      assert.equal(order.length, PAIRS);
    }
  }
});

test('mahjong: flowers and seasons match within their own group only', () => {
  assert.ok(matches(34, 37));
  assert.ok(matches(38, 41));
  assert.ok(!matches(34, 38));
  assert.ok(!matches(1, 2));
  assert.ok(!matches(-1, -1));
});

test('mahjong: covered, hemmed-in and unmatched tiles are refused', () => {
  const s = start();
  const g = geometry('temple');
  const { tiles } = s.boards.a.board;
  const has = (i) => tiles[i] >= 0;
  const blocked = g.pos.findIndex((_, i) => !isFree(g, has, i));
  const free = g.pos.map((_, i) => i).filter((i) => isFree(g, has, i));
  assert.equal(rules.validate(s, 'a', { type: 'pair', a: blocked, b: free[0] }), 'blocked');
  const other = free.find((i) => !matches(tiles[i], tiles[free[0]]));
  assert.equal(rules.validate(s, 'a', { type: 'pair', a: free[0], b: other }), 'no-match');
  for (const move of [{ type: 'pair', a: free[0], b: free[0] }, { type: 'pair', a: -1, b: 2 }, { type: 'pair', a: 0, b: 144 }, { type: 'pair', a: '1', b: 2 }, { type: 'pair', a: 1 }]) {
    assert.equal(rules.validate(s, 'a', move), 'bad-move');
  }
});

test('mahjong: a shuffle keeps the same spots and faces, stays clearable and runs out', () => {
  let s = start(2);
  const before = s.boards.a.board.tiles;
  s = rules.apply(s, 'a', { type: 'shuffle' }, { now: 1 });
  const after = s.boards.a.board.tiles;
  assert.notDeepEqual(after, before);
  assert.deepEqual(after.map((f) => f >= 0), before.map((f) => f >= 0));
  const faces = (t) => t.filter((f) => f >= 0).map(group).sort();
  assert.deepEqual(faces(after), faces(before));
  assert.deepEqual(rules.apply(start(2), 'b', { type: 'shuffle' }, { now: 1 }).boards.b.board.tiles, after, 'racers are treated alike');
  assert.ok(reshuffle('temple', after, seededRng(3)));
  for (let i = 1; i < SHUFFLES; i += 1) s = rules.apply(s, 'a', { type: 'shuffle' }, { now: 1 });
  assert.equal(rules.validate(s, 'a', { type: 'shuffle' }), 'no-shuffle');
});

test('mahjong: with no open pair and no shuffle, a racer is out but a solo player can undo', () => {
  for (const n of [1, 2]) {
    const s = start(n);
    const g = geometry('temple');
    // Leave one open pair and two lone unmatched tiles.
    const { tiles } = s.boards.a.board;
    const [a, b] = openPairs(g, tiles)[0];
    const left = new Array(TILES).fill(-1);
    left[a] = tiles[a];
    left[b] = tiles[b];
    const ground = g.pos.map((p, i) => [p, i]).filter(([p, i]) => p.z === 0 && i !== a && i !== b);
    left[ground[0][1]] = 0;
    left[ground[40][1]] = 1;
    const rigged = { ...s, boards: { ...s.boards, a: { ...s.boards.a, board: { tiles: left, shuffles: 0, lines: PAIRS - 2 } } } };
    let t = rules.apply(rigged, 'a', { type: 'pair', a, b }, { now: 5 });
    assert.equal(t.boards.a.status, n === 1 ? 'playing' : 'out');
    assert.equal(t.phase, 'play');
    if (n === 1) {
      t = rules.apply(t, 'a', { type: 'undo' }, { now: 6 });
      assert.equal(t.boards.a.board.lines, PAIRS - 2);
    }
  }
});

test('mahjong: the hard bot clears the board; racers see only progress', () => {
  for (const layout of LAYOUT_IDS) {
    let s = start(1, 11, { layout });
    for (let i = 0; i < 90 && !rules.result(s); i += 1) {
      const { move } = botMove(rules.view(s, 'a'), 'a', 'hard', seededRng(i + 1));
      assert.equal(rules.validate(s, 'a', move), null);
      s = rules.apply(s, 'a', move, { now: i });
    }
    assert.equal(s.finishedBy, 'a', layout);
  }
  const v = rules.view(start(2), 'a');
  assert.equal(v.mine.board.tiles.length, TILES);
  assert.equal(v.progress.b, 0);
});

test('mahjong: no covered face reaches a view', () => {
  for (const layout of LAYOUT_IDS) {
    let s = start(1, 7, { layout });
    const g = geometry(layout);
    for (let i = 0; i < 90 && !rules.result(s); i += 1) {
      const real = s.boards.a.board.tiles;
      const seen = JSON.parse(JSON.stringify(rules.view(s, 'a'))).mine.board.tiles;
      const has = (k) => real[k] >= 0;
      let hidden = 0;
      real.forEach((f, k) => {
        const under = f >= 0 && isHidden(g, has, k);
        assert.equal(seen[k], under ? HIDDEN : f);
        if (under) { hidden += 1; assert.ok(!isFree(g, has, k)); }
      });
      if (!i) assert.ok(hidden > 20);
      s = rules.apply(s, 'a', botMove(rules.view(s, 'a'), 'a', 'hard', seededRng(i + 1)).move, { now: i });
    }
    assert.equal(s.finishedBy, 'a');
  }
  assert.ok(!matches(HIDDEN, HIDDEN));
});
