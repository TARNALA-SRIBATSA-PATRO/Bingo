import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { MINUTES } from './index.js';
import { botMove } from './bot.js';
import { GRIDS, outline, homeOf, snaps, snapDistance, isEdge, neighbours, connected, members, glue, turnGroup, keepOn, offset, joinDistance } from './pieces.js';
import { makeScene, boxOf, inside, THEMES } from '../scenes/scene.js';
import { mkRng, race } from '../../tools/race-sim.mjs';

const start = (options = {}, players = ['a', 'b'], seed = 3) => rules.setup({ players, options, rng: mkRng(seed), now: 1000 });
const drop = (s, p, dx = 0, dy = 0, r = 0) => {
  const [c, rows] = GRIDS[s.options.pieces];
  const h = homeOf(p, c, rows);
  return { type: 'drop', p, x: h.x + dx, y: h.y + dy, r };
};
const put = (s, id, move, now = 2000) => { assert.equal(rules.validate(s, id, move), null); return rules.apply(s, id, move, { now }); };

test('pictures are deterministic, inside the frame and busy enough', () => {
  for (const theme of THEMES) for (let seed = 1; seed <= 20; seed += 1) {
    const a = makeScene(mkRng(seed), theme);
    assert.deepEqual(a, makeScene(mkRng(seed), theme));
    assert.ok(a.items.length >= 30, `${theme} ${a.items.length}`);
    for (const it of a.items) assert.ok(inside(boxOf(it)), theme);
  }
});

test('neighbouring pieces share the same cut, edges are straight', () => {
  for (const n of [12, 96]) {
    const [cols, rows] = GRIDS[n];
    const pts = (p) => {
      const o = outline(5, p, cols, rows);
      const h = homeOf(p, cols, rows);
      return [o.start, ...o.segments.map((s) => [s[4], s[5]])].map(([x, y]) => `${Math.round(x + h.x)},${Math.round(y + h.y)}`);
    };
    const shared = pts(0).filter((q) => pts(1).includes(q));
    assert.ok(shared.length >= 5, 'a knob and two corners are common to both');
    assert.ok(pts(0).includes('0,0'));
    assert.ok(Array.from({ length: n }, (_, p) => p).filter((p) => isEdge(p, cols, rows)).length === 2 * (cols + rows) - 4);
  }
});

test('setup is deterministic and options are clamped', () => {
  assert.deepEqual(start(), start());
  const s = start({ pieces: 1000, picture: 'x', rotate: 1 });
  assert.equal(s.options.pieces, 24);
  assert.equal(s.options.rotate, 'off');
  assert.ok(THEMES.includes(s.theme));
});

test('snapping: close and upright only, then locked', () => {
  let s = start({ pieces: 24 });
  const tol = snapDistance(6, 4);
  assert.ok(snaps(0, 100 + tol - 1, 112.5, 6, 4));
  assert.equal(rules.validate(s, 'a', drop(s, 0, tol + 2)), 'not-there');
  assert.equal(rules.validate(s, 'a', drop(s, 0, 0, 0, 1)), 'turned');
  s = put(s, 'a', drop(s, 0, tol - 1));
  assert.equal(rules.validate(s, 'a', drop(s, 0)), 'already-placed');
});

test('hostile moves are refused', () => {
  const s = start();
  for (const move of [null, 7, [], { type: 'drop' }, { type: 'drop', p: -1, x: 1, y: 1, r: 0 }, { type: 'drop', p: 24, x: 1, y: 1, r: 0 },
    { type: 'drop', p: 0, x: NaN, y: 1, r: 0 }, { type: 'drop', p: 0, x: '1', y: 1, r: 0 }, { type: 'drop', p: 0, x: 1e9, y: 1, r: 0 },
    { type: 'drop', p: 0, x: 1, y: 1, r: 9 }, { ...drop(s, 0), extra: 1 }]) assert.ok(rules.validate(s, 'a', move), JSON.stringify(move));
  assert.equal(rules.validate(s, 'zz', drop(s, 0)), 'not-in-game');
});

test('views show own pieces and only a percent for others', () => {
  const s = put(start({ pieces: 12 }), 'a', drop(start({ pieces: 12 }), 5));
  const b = rules.view(s, 'b');
  assert.deepEqual(b.mine.placed, []);
  assert.equal(b.progress.a, 8);
  assert.ok(!('placed' in b));
  assert.equal(rules.view(s, null).mine, null);
});

test('first to finish wins; solo works; time and leaving end it', () => {
  let s = start({ pieces: 12 }, ['a']);
  for (let p = 0; p < 12; p += 1) s = put(s, 'a', drop(s, p), 5000 + p);
  assert.deepEqual(rules.result(s), { winners: ['a'], draw: false, scores: { a: 12 } });
  assert.equal(rules.deadline(s), null);
  let t = start({ pieces: 12 }, ['a', 'b', 'c', 'd']);
  t = put(t, 'b', drop(t, 1));
  assert.equal(rules.deadline(t), 1000 + MINUTES[12] * 60000);
  assert.equal(rules.onDeadline(t, { now: 2000 }), t);
  assert.deepEqual(rules.result(rules.onDeadline(t, { now: rules.deadline(t) })).winners, ['b']);
  let u = rules.removePlayer(t, 'a', { now: 3000 });
  assert.equal(rules.result(u), null);
  assert.deepEqual(u.active, ['b', 'c', 'd']);
  u = rules.removePlayer(rules.removePlayer(u, 'b', { now: 1 }), 'c', { now: 1 });
  assert.deepEqual(rules.result(u).winners, ['d']);
  const alone = start({ pieces: 12 }, ['a']);
  assert.equal(rules.result(rules.onDeadline(alone, { now: rules.deadline(alone) })).draw, true);
});

test('bot makes only legal moves at a human pace, edges first, and hard beats easy', () => {
  for (const pieces of [12, 96]) {
    let s = start({ pieces }, ['a'], 9);
    const rng = mkRng(2);
    let t = performance.now();
    let first = true;
    while (!rules.result(s)) {
      const out = botMove(rules.view(s, 'a'), 'a', 'hard', rng);
      assert.ok(out.thinkMs >= 1000 && out.thinkMs <= 6000);
      if (first) assert.ok(isEdge(out.move.p, ...GRIDS[pieces]));
      first = false;
      s = put(s, 'a', out.move);
    }
    assert.ok((performance.now() - t) / pieces < 100);
  }
  const bot = (d) => (v, id, r) => botMove(v, id, d, r);
  assert.ok(race(rules, { pieces: 24 }, bot('hard'), bot('easy'), 50, mkRng(1)).a >= 48);
});

// ---- groups ----
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('neighbours and connected patches', () => {
  assert.deepEqual(neighbours(0, 6, 4).sort((a, b) => a - b), [1, 6]);
  assert.deepEqual(neighbours(7, 6, 4).sort((a, b) => a - b), [1, 6, 8, 13]);
  assert.deepEqual(neighbours(5, 6, 4).sort((a, b) => a - b), [4, 11]); // no wrap to the next row
  assert.ok(connected([0, 1, 7], 6, 4));
  assert.ok(!connected([5, 6], 6, 4), 'end of one row and start of the next are not neighbours');
  assert.ok(!connected([0, 2], 6, 4));
  assert.ok(!connected([], 6, 4));
});

test('glue: neighbours dropped in the right relative place join and align', () => {
  const [cols, rows] = [6, 4];
  const tol = joinDistance(cols, rows);
  const [ox] = offset(0, 1, cols, rows);
  // Piece 0 lies far from home; piece 1 is let go just right of it, a little off.
  const pos = { 0: [500, 500, 3], 1: [500 + ox + tol * 0.5, 500 - tol * 0.3, 1] };
  const out = glue({ pos, group: {} }, [1], cols, rows);
  assert.deepEqual(out.members, [0, 1]);
  assert.deepEqual(out.joined, [0]);
  assert.deepEqual(out.group, { 0: 0, 1: 0 });
  assert.ok(near(out.pos[1][0], 500 + ox) && near(out.pos[1][1], 500), 'the moved piece slides onto its neighbour');
  assert.deepEqual(out.pos[0], [500, 500, 3], 'the piece it joined stays put');
  assert.equal(out.pos[1][2], 1, 'extra fields kept');
  assert.deepEqual(pos[1], [500 + ox + tol * 0.5, 500 - tol * 0.3, 1], 'input untouched');
  // Too far, the wrong side, or a non-neighbour: no join.
  for (const p1 of [[500 + ox + tol + 1, 500], [500 - ox, 500]]) assert.deepEqual(glue({ pos: { 0: [500, 500], 1: p1 } }, [1], cols, rows).members, [1]);
  assert.deepEqual(glue({ pos: { 0: [500, 500], 2: [500 + ox, 500] } }, [2], cols, rows).members, [2]);
});

test('glue: turned pieces join only at the same turn, in the turned layout', () => {
  const [cols, rows] = [6, 4];
  const [dx, dy] = offset(0, 1, cols, rows, 1); // piece 1 is below piece 0 when both are turned once
  assert.ok(near(dx, 0) && dy > 0);
  const pos = { 0: [400, 300], 1: [400 + dx, 300 + dy] };
  assert.deepEqual(glue({ pos, turn: { 0: 1, 1: 1 } }, [1], cols, rows).members, [0, 1]);
  assert.deepEqual(glue({ pos, turn: { 0: 1, 1: 0 } }, [1], cols, rows).members, [1]);
  assert.deepEqual(glue({ pos, turn: {} }, [1], cols, rows).members, [1]);
});

test('glue: groups merge, moving a group moves all of it, and chains join in one drop', () => {
  const [cols, rows] = [6, 4];
  const [ox] = offset(0, 1, cols, rows);
  const [, oy] = offset(0, 6, cols, rows);
  // Group A = {0, 1}; group B = {6, 7} let go right under it.
  const group = { 0: 0, 1: 0, 6: 6, 7: 6 };
  const pos = { 0: [300, 300], 1: [300 + ox, 300], 6: [305, 300 + oy + 4], 7: [305 + ox, 300 + oy + 4], 20: [900, 800] };
  const out = glue({ pos, group }, members(group, 6), cols, rows);
  assert.deepEqual(out.members, [0, 1, 6, 7]);
  for (const m of [0, 1, 6, 7]) assert.equal(out.group[m], 0);
  assert.ok(near(out.pos[7][0], 300 + ox) && near(out.pos[7][1], 300 + oy));
  assert.equal(out.group[20], undefined);
  assert.deepEqual(members(out.group, 1).sort((a, b) => a - b), [0, 1, 6, 7]);
  assert.deepEqual(members(out.group, 20), [20]);
  // Piece 1 dropped between 0 and 2 joins both.
  const chain = glue({ pos: { 0: [300, 300], 2: [300 + 2 * ox, 300], 1: [300 + ox + 3, 302] } }, [1], cols, rows);
  assert.deepEqual(chain.members, [0, 1, 2]);
  // A placed (no longer loose) neighbour is ignored even if the group table still names it.
  assert.deepEqual(glue({ pos: { 1: [300 + ox, 300] }, group: { 0: 0 } }, [1], cols, rows).members, [1]);
});

test('turning and keeping a group on the board', () => {
  const [cols, rows] = [6, 4];
  const [ox] = offset(0, 1, cols, rows);
  const t = turnGroup({ pos: { 0: [300, 300], 1: [300 + ox, 300] }, turn: {} }, [0, 1], 0);
  assert.deepEqual(t.turn, { 0: 1, 1: 1 });
  const [dx, dy] = offset(0, 1, cols, rows, 1);
  assert.ok(near(t.pos[1][0], 300 + dx) && near(t.pos[1][1], 300 + dy), 'still joined after the turn');
  assert.deepEqual(glue({ pos: t.pos, turn: t.turn }, [1], cols, rows).members, [0, 1]);
  const four = [0, 1, 2, 3].reduce((s) => turnGroup(s, [0, 1], 0), { pos: { 0: [300, 300], 1: [300 + ox, 300] }, turn: {} });
  assert.ok(near(four.pos[1][0], 300 + ox) && four.turn[1] === 0);
  assert.deepEqual(keepOn({ 0: [100, 100], 1: [300, 100] }, [0, 1], 2000, -500, 1200, 900), [900, -100]);
  assert.deepEqual(keepOn({ 0: [0, 0], 1: [1300, 0] }, [0, 1], 50, 0, 1200, 900), [-50, 0], 'too wide: centred');
});

test('group placement: one move locks the whole group, and it can finish the puzzle', () => {
  let s = start({ pieces: 12 });
  const [cols, rows] = GRIDS[12];
  const tol = snapDistance(cols, rows);
  const g = (ps, dx = 0, dy = 0, r = 0) => { const h = homeOf(ps[0], cols, rows); return { type: 'group', ps, x: h.x + dx, y: h.y + dy, r }; };
  assert.equal(rules.validate(s, 'a', g([1, 0, 4], tol + 2)), 'not-there');
  assert.equal(rules.validate(s, 'a', g([1, 0, 4], 0, 0, 2)), 'turned');
  s = put(s, 'a', g([1, 0, 4], tol - 1));
  assert.deepEqual(s.placed.a, [1, 0, 4]);
  assert.deepEqual(s.placed.b, [], 'other boards untouched');
  assert.equal(rules.view(s, 'b').progress.a, 25);
  assert.equal(rules.validate(s, 'a', g([5, 4])), 'already-placed');
  assert.equal(rules.validate(s, 'b', g([5, 4])), null, 'b builds a separate board');
  assert.equal(rules.validate(s, 'a', drop(s, 0)), 'already-placed');
  const rest = Array.from({ length: 12 }, (_, p) => p).filter((p) => ![0, 1, 4].includes(p)).sort((a, b) => a - b);
  s = put(s, 'a', g(rest.filter((p) => p !== 8).concat(8)));
  assert.deepEqual(rules.result(s), { winners: ['a'], draw: false, scores: { a: 12, b: 0 } });
  assert.equal(rules.validate(s, 'b', g([5, 6])), 'game-over');
});

test('hostile group moves are refused', () => {
  const s = put(start({ pieces: 12 }), 'a', drop(start({ pieces: 12 }), 5));
  const h = homeOf(0, 4, 3);
  const ok = { type: 'group', ps: [0, 1], x: h.x, y: h.y, r: 0 };
  assert.equal(rules.validate(s, 'a', ok), null);
  const bad = {
    'bad-move': [{ ...ok, ps: [0] }, { ...ok, ps: [] }, { ...ok, ps: 'x' }, { ...ok, ps: { 0: 0, 1: 1 } }, { ...ok, ps: [0, 0] },
      { ...ok, ps: Array(13).fill(0) }, { ...ok, p: 0 }, { ...ok, extra: 1 }, { ...ok, r: 1.5 }, { type: 'group', ps: [0, 1], x: h.x, y: h.y }],
    'bad-piece': [{ ...ok, ps: [0, 12] }, { ...ok, ps: [0, -1] }, { ...ok, ps: [0, 1.5] }, { ...ok, ps: [0, '1'] }, { ...ok, ps: [0, null] }],
    'bad-spot': [{ ...ok, x: NaN }, { ...ok, y: -1 }, { ...ok, x: 1e9 }, { ...ok, x: '100' }],
    'already-placed': [{ ...ok, ps: [0, 1, 5] }], // 5 is already in for a
    'not-joined': [{ ...ok, ps: [0, 2] }, { ...ok, ps: [3, 4] }, { ...ok, ps: [0, 11] }],
    'not-there': [{ ...ok, ps: [1, 0] }], // ps[0] is the piece at (x, y)
  };
  for (const [code, moves] of Object.entries(bad)) for (const m of moves) assert.equal(rules.validate(s, 'a', m), code, JSON.stringify(m));
  assert.equal(rules.validate(s, 'zz', ok), 'not-in-game');
  assert.equal(rules.validate(s, 'b', { ...ok, ps: [0, 1, 5] }), null, 'a piece placed on someone else\'s board does not block yours');
});
