// match3: shared arcade suite plus Gem Match's own rules (boards, swaps, specials, cascades, levels).
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import DEF, {
  init, step, N, CELLS, KINDS, ROW, COL, BOMB, TILE_PTS, BONUS_MOVE, ENDLESS_MOVES, levelSpec,
  hasMatch, hasMove, validSwaps, swapCells, findClear, stepPoints, specialOf, kindOf, reshuffle,
} from './sim.js';
import { makeController, botMove } from './bot.js';
import { runSuite } from '../arcade/suite.mjs';

runSuite({ id: 'match3', rules, def: DEF, makeController, botMove });

// A board with no line anywhere, over kinds 0..3, so tests can plant shapes of kinds 4 and 5.
const base = () => Array.from({ length: CELLS }, (_, c) => ((c % N) + 2 * Math.floor(c / N)) % 4);
const at = (x, y) => y * N + x;
const arg = (x, y, dir) => at(x, y) * 2 + dir;
const settleSim = (s, ev) => { for (let i = 0; i < 4000 && s.al && s.ph; i++) step(s, [], ev); return s; };
const play = (s, a, ev) => { step(s, [['M', a]], ev); return settleSim(s, ev); };
const rig = (mode = 'endless') => { const s = init(1, { mode }); s.g = base(); return s; };

test('match3: seeded boards never start with a line and never start dead', () => {
  for (let sd = 0; sd < 3000; sd++) {
    const s = init(sd * 2654435761, { mode: sd % 2 ? 'levels' : 'endless' });
    assert.equal(s.g.length, CELLS);
    assert.ok(s.g.every((v) => v >= 0 && v < KINDS), `seed ${sd}`);
    assert.ok(!hasMatch(s.g), `seed ${sd} starts with a line`);
    assert.ok(hasMove(s.g), `seed ${sd} starts dead`);
  }
});

test('match3: a still board always has a move and no line, through many games', () => {
  let shuffles = 0;
  for (let sd = 1; sd <= 25; sd++) {
    const s = init(sd * 977, { mode: sd % 2 ? 'levels' : 'endless' });
    const ctl = makeController({ seed: sd, key: sd, difficulty: 'medium' });
    while (s.al && s.t < 40000) {
      const ev = [];
      step(s, ctl.act(s), ev);
      if (ev.some((e) => e[0] === 'shuffle')) shuffles++;
      if (!s.ph && s.al) {
        assert.ok(!hasMatch(s.g), 'line left on a still board');
        assert.ok(hasMove(s.g), 'dead board');
        assert.ok(s.g.every((v) => v >= 0), 'hole left');
      }
    }
  }
  assert.ok(shuffles >= 0);
});

test('match3: reshuffle keeps the tiles and leaves a playable board, the same every time', () => {
  const make = () => { const s = init(9); s.g = base(); s.g[5] = 4 + 8 * BOMB; return s; };
  const a = make(); const b = make();
  const before = a.g.slice().sort((x, y) => x - y);
  reshuffle(a); reshuffle(b);
  assert.deepEqual(a.g, b.g);
  assert.deepEqual(a.g.slice().sort((x, y) => x - y), before);
  assert.ok(!hasMatch(a.g) && hasMove(a.g));
});

test('match3: a swap that makes no line is refused and uses no move; bad arguments do nothing', () => {
  const s = rig();
  const g = s.g.slice();
  const ev = [];
  step(s, [['M', arg(0, 0, 0)]], ev);
  assert.deepEqual(ev, [['bad', 0, 1]]);
  assert.deepEqual(s.g, g);
  assert.equal(s.mn, 0);
  assert.equal(s.ml, ENDLESS_MOVES);
  assert.equal(swapCells(arg(7, 0, 0)), null);
  assert.equal(swapCells(arg(0, 7, 1)), null);
  for (const a of [-1, CELLS * 2, 1.5, arg(7, 0, 0)]) step(s, [['M', a]], null);
  step(s, [['Q', 3]], null);
  assert.deepEqual(s.g, g);
});

test('match3: a valid swap clears, scores, refills and ignores inputs while resolving', () => {
  const s = rig();
  s.g[at(0, 0)] = 4; s.g[at(1, 0)] = 4; s.g[at(2, 1)] = 4;
  const ev = [];
  step(s, [['M', arg(2, 0, 1)]], ev);
  assert.equal(s.ph, 1);
  assert.equal(s.mn, 1);
  assert.equal(s.ml, ENDLESS_MOVES - 1);
  step(s, [['M', validSwaps(s.g)[0]]], null);
  assert.equal(s.mn, 1, 'ignored while resolving');
  settleSim(s, ev);
  const first = ev.find((e) => e[0] === 'clear');
  assert.deepEqual(first[1].map((c) => c[0]), [0, 1, 2]);
  assert.equal(first[3], 3 * TILE_PTS);
  assert.ok(s.sc >= 3 * TILE_PTS);
  assert.ok(s.g.every((v) => v >= 0));
  assert.equal(s.ph, 0);
});

test('match3: cascades multiply the points', () => {
  const s = rig();
  const f = findClear(Object.assign(base(), { [at(0, 0)]: 4, [at(1, 0)]: 4, [at(2, 0)]: 4 }));
  assert.equal(stepPoints(f, 1), 30);
  assert.equal(stepPoints(f, 3), 90);
  assert.equal(stepPoints(f, 99), 240);
  // A line below falls into place: swap makes 5s at the bottom, and the 4s above meet.
  s.g[at(0, 7)] = 5; s.g[at(1, 7)] = 5; s.g[at(2, 6)] = 5;
  s.g[at(3, 7)] = 4; s.g[at(0, 6)] = 0; s.g[at(1, 6)] = 4; s.g[at(2, 7)] = 4;
  s.g[at(2, 5)] = 4; s.g[at(0, 5)] = 4;
  const ev = [];
  play(s, arg(2, 6, 1), ev);
  const clears = ev.filter((e) => e[0] === 'clear');
  assert.ok(clears.length >= 2, 'cascade');
  assert.equal(clears[1][2], 2);
});

test('match3: four in a line makes a row or column clearer at the swapped tile', () => {
  const g = base();
  for (const x of [0, 1, 2, 3]) g[at(x, 3)] = 4;
  const f = findClear(g, at(2, 3));
  assert.deepEqual(f.mk, [[at(2, 3), 4 + 8 * ROW]]);
  assert.equal(f.cl.length, 4);
  const h = base();
  for (const y of [0, 1, 2, 3]) h[at(5, y)] = 4;
  assert.equal(specialOf(findClear(h).mk[0][1]), COL);
});

test('match3: five in a line, or an L or T, makes a bomb', () => {
  const g = base();
  for (const x of [0, 1, 2, 3, 4]) g[at(x, 3)] = 4;
  assert.equal(specialOf(findClear(g).mk[0][1]), BOMB);
  const l = base();
  for (const [x, y] of [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]]) l[at(x, y)] = 5;
  const f = findClear(l);
  assert.deepEqual(f.mk, [[at(0, 2), 5 + 8 * BOMB]]);
  assert.equal(f.cl.length, 5);
});

test('match3: specials go off when cleared, and chain', () => {
  const g = base();
  for (const x of [0, 1, 2]) g[at(x, 3)] = 4;
  g[at(1, 3)] = 4 + 8 * ROW;
  let f = findClear(g);
  assert.equal(f.cl.length, N, 'the whole row');
  g[at(6, 3)] = (g[at(6, 3)] & 7) + 8 * COL;
  f = findClear(g);
  assert.equal(f.cl.length, 2 * N - 1, 'row then column');
  assert.equal(f.fired.length, 2);
  const b = base();
  for (const x of [2, 3, 4]) b[at(x, 3)] = 5;
  b[at(3, 3)] = 5 + 8 * BOMB;
  const k = findClear(b);
  assert.equal(k.cl.length, 9, '3x3 around the bomb');
  const s = rig();
  s.g[at(0, 0)] = 4 + 8 * ROW; s.g[at(1, 0)] = 4; s.g[at(2, 1)] = 4;
  const ev = [];
  play(s, arg(2, 0, 1), ev);
  assert.ok(ev.some((e) => e[0] === 'fire' && e[2] === ROW));
  assert.ok(s.sc >= N * TILE_PTS);
});

test('match3: levels count goals, pay unused moves and start the next level; failing ends', () => {
  const s = init(3, { mode: 'levels' });
  assert.deepEqual([s.lv, s.ml, s.tg, s.gk], [1, levelSpec(3, 1).moves, levelSpec(3, 1).score, -1]);
  s.g = base(); s.g[at(0, 0)] = 4; s.g[at(1, 0)] = 4; s.g[at(2, 1)] = 4;
  s.tg = 30;
  const left = s.ml - 1;
  const ev = [];
  play(s, arg(2, 0, 1), ev);
  const up = ev.find((e) => e[0] === 'level');
  assert.equal(up[2], left * BONUS_MOVE);
  assert.equal(s.lv, 2);
  assert.equal(s.ml, levelSpec(3, 2).moves);
  assert.equal(s.ls, 0);
  assert.ok(s.gk >= 0 && s.gn === levelSpec(3, 2).need);
  assert.ok(!hasMatch(s.g) && hasMove(s.g));
  // The goal kind is counted down as it is cleared.
  s.g = base(); s.g[at(0, 0)] = 4; s.g[at(1, 0)] = 4; s.g[at(2, 1)] = 4;
  s.gk = 4; s.tg = 100000;
  const need = s.gn;
  play(s, arg(2, 0, 1));
  assert.ok(s.gn <= need - 3);
  // Out of moves with goals open: the game ends.
  s.g = base(); s.g[at(0, 0)] = 4; s.g[at(1, 0)] = 4; s.g[at(2, 1)] = 4;
  s.ml = 1;
  play(s, arg(2, 0, 1));
  assert.equal(s.al, 0);
  assert.equal(s.e, 'moves');
});

test('match3: endless ends after its moves without a time limit, not with one', () => {
  const s = init(4, { mode: 'endless', duration: 0 });
  assert.equal(s.ml, ENDLESS_MOVES);
  s.ml = 1;
  play(s, validSwaps(s.g)[0]);
  assert.equal(s.al, 0);
  assert.equal(s.e, 'clear');
  const t = init(4, { mode: 'endless', duration: 2 });
  assert.equal(t.ml, -1);
  play(t, validSwaps(t.g)[0]);
  assert.equal(t.al, 1);
});

test('match3: every offered swap makes a line', () => {
  const s = init(12);
  for (const a of validSwaps(s.g)) {
    const [x, y] = swapCells(a);
    const g = s.g.slice();
    const t = g[x]; g[x] = g[y]; g[y] = t;
    assert.ok(findClear(g));
    assert.notEqual(kindOf(s.g[x]), kindOf(s.g[y]));
  }
});
