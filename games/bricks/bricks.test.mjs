// bricks: shared arcade suite plus Brick Breaker's own rules (paddle, no tunnelling, angles,
// power-ups, levels, lives, layouts).
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import DEF, {
  init, step, W, H, BW, BH, GTOP, BR, PY, ROWS, COLS, STEEL, HW, HW_WIDE, PVMAX, VMAX, KINDS, MAX_BALLS, DROP_V, paddleDir, ballSpeed, halfWidth,
} from './sim.js';
import { makeLayout, breakable, PATTERNS, patternFor } from './layouts.js';
import { makeController, botMove } from './bot.js';
import { runSuite } from '../arcade/suite.mjs';
import { makeRng } from '../arcade/core.js';

runSuite({ id: 'bricks', rules, def: DEF, makeController, botMove });

const flying = (x, y, dx, dy) => { const l = Math.sqrt(dx * dx + dy * dy); return { x, y, dx: dx / l, dy: dy / l, st: 0, o: 0, a: 0 }; };
const fresh = (ball, seed = 1) => { const s = init(seed); s.b = [ball]; return s; };
const inBrick = (s, b) => {
  const r = Math.floor((b.y - GTOP) / BH); const c = Math.floor(b.x / BW);
  return r >= 0 && r < ROWS && c >= 0 && c < COLS && s.g[r * COLS + c] > 0;
};
const top = (s) => { s.pc = 2; s.hits = 1000; s.lv = 20; return s; }; // top speed

test('bricks: the paddle glides to its target without snapping and stays inside', () => {
  const s = init(1);
  let prev = s.px;
  step(s, [['X', 5000]], null);
  for (let i = 0; i < 60; i++) {
    assert.ok(Math.abs(s.px - prev) <= PVMAX);
    prev = s.px;
    step(s, [], null);
  }
  assert.equal(s.px, W - HW);
  step(s, [['X', -99]], null);
  assert.ok(s.px < W - HW && s.px > W - HW - PVMAX - 0.01);
  for (let i = 0; i < 60; i++) step(s, [], null);
  assert.equal(s.px, HW);
});

test('bricks: the angle off the paddle depends on where the ball lands', () => {
  const angleAt = (off) => {
    const s = fresh(flying(W / 2 + off, PY - BR - 3, 0, 1));
    step(s, [], null);
    assert.ok(s.b[0].dy < 0, `bounced at ${off}`);
    return s.b[0].dx;
  };
  const xs = [-36, -20, -8, 8, 20, 36].map(angleAt);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] > xs[i - 1]);
  assert.ok(xs[0] < -0.7 && xs[5] > 0.7);
  assert.ok(Math.abs(paddleDir(0).dx) > 0, 'never straight up');
});

test('bricks: at top speed the ball never tunnels through bricks or the paddle', () => {
  assert.equal(ballSpeed(top(init(1))), VMAX);
  const r = makeRng(5);
  // Random shots into a solid unbreakable wall: the ball never gets inside or past it.
  for (let n = 0; n < 300; n++) {
    const s = top(fresh(flying(BR + r() * (W - 2 * BR), GTOP + ROWS * BH + 20 + r() * 100, r() * 4 - 2, -1)));
    s.g.fill(0);
    for (let c = 0; c < COLS; c++) s.g[5 * COLS + c] = STEEL;
    for (let i = 0; i < 200 && s.b.length && s.al; i++) {
      step(s, [], null);
      for (const b of s.b) {
        assert.ok(b.y - BR >= GTOP + 6 * BH - 1e-6 || b.st, `through the wall: ${b.y}`);
        assert.ok(!inBrick(s, b));
      }
    }
  }
  // Random shots into levels: never inside a brick.
  for (let n = 0; n < 200; n++) {
    const s = top(fresh(flying(BR + r() * (W - 2 * BR), 320 + r() * 100, r() * 4 - 2, -1), n));
    for (let i = 0; i < 150 && s.al && s.lv === 20; i++) {
      step(s, [], null);
      for (const b of s.b) assert.ok(!inBrick(s, b), 'inside a brick');
    }
  }
  // Random shots down at a paddle standing under the landing point, and one dashing into place.
  for (let n = 0; n < 500; n++) {
    const s = top(fresh(flying(100 + r() * 160, 420, r() * 1.6 - 0.8, 1)));
    s.g.fill(0); s.g[0] = 1; s.left = 1;
    const b = s.b[0];
    const landing = b.x + (b.dx / b.dy) * (PY - BR - b.y);
    s.px = s.tx = Math.round(Math.max(HW, Math.min(W - HW, n % 2 ? landing : landing + (r() - 0.5) * 60)));
    let bounced = false;
    for (let i = 0; i < 40 && !bounced; i++) {
      step(s, [], null);
      assert.ok(s.b.length, 'ball lost through the paddle');
      bounced = s.b[0].dy < 0;
      assert.ok(s.b[0].y <= PY, 'below the paddle top');
    }
    assert.ok(bounced);
  }
});

test('bricks: bricks take 1 to 3 hits, unbreakable ones stay', () => {
  const shoot = (hp) => {
    const s = fresh(flying(BW * 2.5, GTOP + 6 * BH + BR + 2, 0.01, -1));
    s.g.fill(0); s.g[5 * COLS + 2] = hp; s.g[0] = 1; s.left = 2;
    const ev = [];
    for (let i = 0; i < 3; i++) step(s, [], ev);
    return { s, ev };
  };
  assert.equal(shoot(3).s.g[5 * COLS + 2], 2);
  const one = shoot(1);
  assert.equal(one.s.g[5 * COLS + 2], 0);
  assert.equal(one.s.left, 1);
  assert.ok(one.s.sc > 0);
  const steel = shoot(STEEL);
  assert.equal(steel.s.g[5 * COLS + 2], STEEL);
  assert.ok(steel.s.b[0].dy > 0 && steel.ev.some((e) => e[0] === 'steel'));
});

test('bricks: power-ups fall and each one works', () => {
  const take = (name, prep) => {
    const s = fresh(flying(100, 300, 0.3, -1));
    if (prep) prep(s);
    s.dr = [{ x: s.px, y: PY - DROP_V - 4, k: KINDS.indexOf(name) }];
    const ev = [];
    step(s, [], ev);
    assert.ok(ev.some((e) => e[0] === 'power'), name);
    assert.equal(s.dr.length, 0);
    return s;
  };
  const w = take('wide');
  assert.equal(halfWidth(w), HW_WIDE);
  const m = take('multi');
  assert.equal(m.b.length, 3);
  let mm = m;
  for (let i = 0; i < 4; i++) { mm.dr = [{ x: mm.px, y: PY - DROP_V - 4, k: 1 }]; step(mm, [], null); }
  assert.ok(mm.b.length <= MAX_BALLS);
  const slow = take('slow');
  assert.ok(ballSpeed(slow) < ballSpeed(init(1)));
  assert.equal(take('life').lives, 4);
  // Catch: the ball sticks on the next hit and S releases it.
  const c = take('catch');
  c.b = [flying(c.px + 10, PY - BR - 3, 0, 1)];
  step(c, [], null);
  assert.equal(c.b[0].st, 1);
  step(c, [['X', 250]], null);
  for (let i = 0; i < 30; i++) step(c, [], null);
  assert.ok(Math.abs(c.b[0].x - c.px - c.b[0].o) < 1e-9, 'rides the paddle');
  step(c, [['S', 0]], null);
  assert.equal(c.b[0].st, 0);
  assert.ok(c.b[0].dy < 0);
  // Laser: two bolts, a cooldown, and nothing without the power-up.
  const l = take('laser');
  step(l, [['K', 0]], null);
  assert.equal(l.bl.length, 2);
  step(l, [['K', 0]], null);
  assert.equal(l.bl.length, 2);
  const before = l.g.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 60; i++) step(l, [], null);
  assert.ok(l.g.reduce((a, b) => a + b, 0) <= before && l.bl.length === 0);
  const none = init(1);
  step(none, [['K', 0]], null);
  assert.equal(none.bl.length, 0);
  // Broken bricks drop power-ups from the sim's own random numbers.
  let drops = 0;
  for (let n = 0; n < 200; n++) {
    const s = fresh(flying(BW * 2.5, GTOP + 6 * BH + BR + 1, 0.01, -1), n);
    s.g.fill(0); s.g[5 * COLS + 2] = 1; s.g[0] = 1; s.left = 2;
    step(s, [], null);
    drops += s.dr.length;
  }
  assert.ok(drops > 10 && drops < 80, `drops ${drops}`);
});

test('bricks: clearing all breakable bricks moves to the next level', () => {
  const s = fresh(flying(BW * 2.5, GTOP + 6 * BH + BR + 1, 0.01, -1));
  s.g.fill(0); s.g[5 * COLS + 2] = 1; s.g[0] = STEEL; s.left = 1; s.wide = 100;
  const ev = [];
  step(s, [], ev);
  assert.equal(s.lv, 2);
  assert.equal(s.left, breakable(s.g));
  assert.ok(s.left > 10);
  assert.equal(s.b.length, 1);
  assert.equal(s.b[0].st, 1);
  assert.equal(s.wide, 0);
  assert.ok(ev.some((e) => e[0] === 'level'));
});

test('bricks: a life is lost when the last ball drops; three lives', () => {
  const s = init(1);
  for (let life = 3; life >= 1; life--) {
    assert.equal(s.lives, life);
    s.b = [flying(20, H - 4, 0, 1)];
    s.px = s.tx = W - HW;
    for (let i = 0; i < 5 && s.lives === life && s.al; i++) step(s, [], null);
  }
  assert.equal(s.al, 0);
  assert.equal(s.e, 'over');
  // An untouched ball launches by itself.
  const a = init(2);
  for (let i = 0; i < 400; i++) step(a, [], null);
  assert.equal(a.b[0] ? a.b[0].st : 0, 0);
});

test('bricks: layouts are seeded, mirrored, varied and reachable', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    for (let lv = 1; lv <= 8; lv++) {
      const g = makeLayout(seed, lv);
      seen.add(patternFor(seed, lv));
      assert.ok(breakable(g) >= 16, `${patternFor(seed, lv)} ${breakable(g)}`);
      for (let i = 0; i < g.length; i++) {
        const c = i % COLS;
        assert.equal(g[i], g[i - c + COLS - 1 - c]);
        assert.ok([0, 1, 2, 3, STEEL].includes(g[i]));
      }
      if (lv === 1) assert.ok(!g.includes(STEEL));
    }
  }
  assert.equal(seen.size, PATTERNS.length);
  assert.deepEqual(makeLayout(9, 4), makeLayout(9, 4));
});
