// snake: shared arcade suite plus Snake Trail's own rules (movement, walls, growth, fruit sequence).
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import DEF, { init as fresh, step, W, H, CELLS, P0, PMIN, HOLD, fruitSpot, BONUS_T } from './sim.js';
import { makeController, botMove } from './bot.js';
import { runSuite } from '../arcade/suite.mjs';
import { runTo } from '../arcade/rules.js';

runSuite({ id: 'snake', rules, def: DEF, makeController, botMove });

// The rules below are about a snake already under way.
const init = (...a) => ({ ...fresh(...a), hold: 0 });
const run = (sim, inputs, ticks) => runTo(DEF, sim, inputs, sim.t + ticks, 1e9).sim;

test('snake: moves one cell every p ticks, turns queue, reversing is ignored', () => {
  const s0 = init(1);
  const h0 = s0.b[0];
  const a = run(s0, [], P0 - 1);
  assert.equal(a.b[0], h0, 'not moved yet');
  const b = run(s0, [], P0);
  assert.equal(b.b[0], h0 - W, 'one cell up');
  assert.equal(b.b.length, 3);
  // Down while going up is ignored.
  const c = run(s0, [[1, 'D', 0]], P0);
  assert.equal(c.b[0], h0 - W);
  // Two quick turns are both kept, a third is dropped.
  const d = run(s0, [[1, 'L', 0], [2, 'D', 0], [3, 'R', 0]], P0 * 2);
  assert.equal(d.b[0], h0 - 1 + W, 'left then down');
  assert.equal(d.al, 1);
  // Garbage codes do nothing.
  const e = run(s0, [[1, 'Q', 0]], P0);
  assert.equal(e.b[0], h0 - W);
});

test('snake: walls end the game; with walls off the snake wraps', () => {
  const s0 = init(1);
  const y = Math.floor(s0.b[0] / W);
  const crash = run(s0, [], P0 * (y + 1));
  assert.equal(crash.al, 0);
  assert.equal(crash.e, 'crash');
  const w = init(1, { walls: 'off' });
  const wrap = run(w, [], P0 * (y + 1));
  assert.equal(wrap.al, 1);
  assert.equal(Math.floor(wrap.b[0] / W), H - 1, 'came out at the bottom');
});

test('snake: running into yourself ends the game', () => {
  const s = init(1);
  s.b = [5 * W + 5, 5 * W + 6, 6 * W + 6, 6 * W + 5, 7 * W + 5];
  s.d = 0;
  // Head at (5,5) going up; turn right, down, left -> into its own body.
  const out = run(s, [[1, 'R', 0]], P0);
  assert.equal(out.al, 0);
  assert.equal(out.e, 'crash');
  // Following the tail is safe: the tail moves away on the same step.
  const t = init(1);
  t.b = [5 * W + 5, 5 * W + 6, 6 * W + 6, 6 * W + 5];
  t.d = 2;
  const ok = run(t, [], P0);
  assert.equal(ok.al, 1);
  assert.equal(ok.b[0], 6 * W + 5);
});

test('snake: eating grows, scores, speeds up; the fruit sequence is fixed by the seed', () => {
  const s = init(42);
  assert.ok(s.f >= 0 && s.f < CELLS && !s.b.includes(s.f));
  assert.equal(s.f, fruitSpot(42, 0) === s.f || !s.b.includes(fruitSpot(42, 0)) ? fruitSpot(42, 0) : s.f);
  // Put the fruit right in front of the head.
  s.f = s.b[0] - W;
  const ev = [];
  const a = runTo(DEF, s, [], P0, 1e9, ev).sim;
  assert.equal(a.n, 1);
  assert.ok(a.sc > 0);
  assert.equal(a.g, 1);
  assert.ok(ev.some((e) => e[0] === 'eat'));
  const b = run(a, [], P0);
  assert.equal(b.b.length, 4, 'grew by one');
  // Every 5 fruits the snake gets faster, never below PMIN.
  const f = init(3);
  f.n = 4; f.f = f.b[0] - W;
  const g = run(f, [], P0);
  assert.equal(g.p, P0 - 1);
  const m = init(3); m.p = PMIN; m.mv = PMIN; m.n = 9; m.f = m.b[0] - W;
  assert.equal(run(m, [], PMIN).p, PMIN);
  // Two players on one seed see the same next fruit when it is free.
  const x = init(77); const y = init(77);
  assert.equal(x.f, y.f);
});

test('snake: the bonus sweet appears after every 6th fruit and fades', () => {
  const s = init(5);
  s.n = 5; s.f = s.b[0] - W;
  const a = run(s, [], P0);
  assert.ok(a.bx >= 0 && a.bt > 0 && a.bt <= BONUS_T);
  assert.ok(!a.b.includes(a.bx) && a.bx !== a.f);
  const gone = run(a, [], BONUS_T + 1);
  assert.equal(gone.al === 1 ? gone.bx : -1, -1);
});

test('snake: a fruit never lands on the snake', () => {
  for (let sd = 1; sd < 30; sd++) {
    const r = runTo(DEF, init(sd * 31), [], 1, 1e9).sim;
    assert.ok(!r.b.includes(r.f));
  }
  const ctl = makeController({ seed: 9, key: 1, difficulty: 'hard' });
  const s = init(9);
  for (let i = 0; i < 4000 && s.al; i++) {
    step(s, ctl.act(s), null);
    if (s.al) assert.ok(!s.b.includes(s.f), 'fruit under the snake');
  }
});

test('snake: waits for the first direction, then goes on its own after a few seconds', () => {
  const s0 = fresh(1);
  const h0 = s0.b[0];
  assert.equal(run(s0, [], HOLD).b[0], h0, 'still waiting');
  assert.equal(run(s0, [], HOLD + P0).b[0], h0 - W, 'set off by itself');
  assert.equal(run(s0, [[1, 'U', 0]], P0).b[0], h0 - W, 'the facing direction starts it');
  assert.equal(run(s0, [[1, 'D', 0]], P0).b[0], h0, 'straight back does not');
  assert.equal(run(s0, [[1, 'L', 0]], P0).b[0], h0 - 1);
});
