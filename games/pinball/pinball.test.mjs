// pinball: shared arcade suite plus the table's own physics and rules (no tunnelling, flippers,
// bumpers, plunger, drop targets, lock and multiball, ramp, ball save, drains and tilt).
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import DEF, {
  init, step, emptyTable, makeBall, HOOK, SEGS, FLIPPERS, BUMPERS, SAUCER, R, VMAX, TW, TH,
  FL_LEN, FL_REST, BALLS, PLUNGER_Y, LANE_X, RAMP_MOUTH, TARGETS, TARGET_X, LANES, LANE_Y,
} from './sim.js';
import { makeController, botMove } from './bot.js';
import { runSuite } from '../arcade/suite.mjs';
import { runTo } from '../arcade/rules.js';
import { dsin, dcos } from '../arcade/core.js';

runSuite({ id: 'pinball', rules, def: DEF, makeController, botMove });

const run = (sim, inputs, ticks, ev = null) => runTo(DEF, sim, inputs, sim.t + ticks, 1e9, ev).sim;
// A table with one ball at (x, y) moving at (vx, vy); a spare ball parked on the plunger keeps
// the game from serving a new one when the test ball drains.
function table(x, y, vx = 0, vy = 0, park = true) {
  const s = emptyTable(3);
  s.b.push(makeBall(x, y, vx, vy));
  if (park) s.b.push(makeBall(LANE_X, PLUNGER_Y - R - 1));
  return s;
}
const count = (ev, k) => ev.filter((e) => e[0] === k).length;

// Proper segment intersection (strict).
function crosses(ax, ay, bx, by, s) {
  const [x1, y1, x2, y2] = s;
  const d1 = (bx - ax) * (y1 - ay) - (by - ay) * (x1 - ax);
  const d2 = (bx - ax) * (y2 - ay) - (by - ay) * (x2 - ax);
  const d3 = (x2 - x1) * (ay - y1) - (y2 - y1) * (ax - x1);
  const d4 = (x2 - x1) * (by - y1) - (y2 - y1) * (bx - x1);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
function distSeg(x, y, s) {
  const [x1, y1, x2, y2] = s;
  const dx = x2 - x1; const dy = y2 - y1;
  let u = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  u = Math.max(0, Math.min(1, u));
  const ex = x - x1 - dx * u; const ey = y - y1 - dy * u;
  return Math.sqrt(ex * ex + ey * ey);
}
function flipperDist(sim, i, x, y) {
  const f = FLIPPERS[i];
  const a = sim.fl[i].a;
  const ux = f.sx * dcos(a); const uy = dsin(a);
  return distSeg(x, y, [f.x, f.y, f.x + ux * FL_LEN, f.y + uy * FL_LEN]);
}

test('pinball: balls fired at top speed from all over the table never pass through a wall or flipper', () => {
  // Start points on a grid that are clear of everything.
  const starts = [];
  for (let y = 30; y <= 700; y += 34) {
    for (let x = 16; x <= 390; x += 26) {
      const s0 = emptyTable(1);
      if (SEGS.some((sg) => distSeg(x, y, sg) < R + 2)) continue;
      if (BUMPERS.some((c) => Math.hypot(x - c.x, y - c.y) < R + c.r + 2)) continue;
      if (flipperDist(s0, 0, x, y) < R + 12 || flipperDist(s0, 1, x, y) < R + 12) continue;
      if (Math.hypot(x - 200, y - 200) > 186 && y < 200) continue;
      if (x > 360 && y > 236) continue; // the shooter lane is tested on its own
      if (x < 4 || (y > 600 && (x < 4 + (y - 600) * 1.7 || x > 360 - (y - 600) * 1.7))) continue;
      starts.push([x, y]);
    }
  }
  assert.ok(starts.length > 60, `${starts.length} start points`);
  const walls = SEGS.filter((sg) => sg[4] !== 3);
  let prev = null;
  let bad = null;
  let n = 0;
  let last = null;
  HOOK.sub = (b) => {
    if (b !== last) { last = b; prev = null; }
    if (prev && !bad) {
      if ((b.x < 0 || b.x > TW || b.y < 0) && b.y < 700) bad = `left the table at ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
      for (const sg of walls) if ((sg[4] !== 2 || cur.dt[sg[5]]) && crosses(prev[0], prev[1], b.x, b.y, sg)) { bad = `crossed wall ${sg.slice(0, 4).join(',')}`; break; }
      // Inside a flipper's body is a pass-through.
      if (!bad && b.y < TH) {
        for (let i = 0; i < 2; i++) if (flipperDist(cur, i, b.x, b.y) < 4) bad = `inside flipper ${i}`;
      }
    }
    prev = [b.x, b.y];
    n++;
  };
  let cur = null;
  try {
    for (const [x, y] of starts) {
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2;
        for (const flip of [0, 1, 2]) {
          const s = table(x, y, VMAX * Math.cos(ang), VMAX * Math.sin(ang), false);
          s.sk = 9999; // the saucer would hold the ball
          // flip 0: flippers at rest, 1: held up, 2: flipping as the ball flies.
          if (flip === 1) { s.fl[0].p = 1; s.fl[1].p = 1; s.fl[0].a = -0.45; s.fl[1].a = -0.45; }
          cur = s;
          prev = null;
          const ins = flip === 2 ? [[3, 'L', 0], [3, 'R', 0], [12, 'K', 0], [12, 'S', 0], [20, 'L', 0], [20, 'R', 0]] : [];
          let t = 0;
          while (s.al && t < 40 && s.b.length && s.b[0].m === 0) {
            t++;
            const buf = ins.filter((q) => q[0] === s.t + 1).map((q) => [q[1], q[2]]);
            step(s, buf, null);
            if (bad) break;
          }
          if (bad) assert.fail(`start ${x},${y} angle ${k} flip ${flip}: ${bad}`);
        }
      }
    }
  } finally { HOOK.sub = null; }
  assert.ok(n > 50000, `${n} sub-steps checked`);
});

test('pinball: a ball dropped at top speed onto a resting or rising flipper bounces off it', () => {
  for (const i of [0, 1]) {
    const f = FLIPPERS[i];
    for (const frac of [0.2, 0.5, 0.9]) {
      for (const flipNow of [false, true]) {
        const px = f.x + f.sx * FL_LEN * frac * dcos(FL_REST);
        const py = f.y + FL_LEN * frac * dsin(FL_REST);
        const s = table(px, py - 60, 0, VMAX);
        const ins = flipNow ? [[2, i === 0 ? 'L' : 'R', 0]] : [];
        let below = false;
        for (let t = 0; t < 30; t++) {
          const o = run(s, ins.filter((q) => q[0] === s.t + 1), 1);
          Object.assign(s, o);
          const b = s.b[0];
          if (b && b.m === 0 && Math.abs(b.x - px) < 8 && b.y > py + 14) below = true;
        }
        assert.equal(below, false, `flipper ${i} at ${frac} ${flipNow ? 'rising' : 'resting'}`);
      }
    }
  }
});

test('pinball: a flipper hit sends the ball up the table, harder near the tip of a rising flipper', () => {
  const speeds = [];
  for (const frac of [0.3, 0.85]) {
    const f = FLIPPERS[0];
    const px = f.x + FL_LEN * frac * dcos(FL_REST);
    const py = f.y + FL_LEN * frac * dsin(FL_REST);
    // Rest the ball on the lowered flipper, then flip.
    const s = table(px, py - 17, 0, 0);
    const a = run(s, [], 2);
    const ev = [];
    const b0 = a.b[0];
    const y0 = b0.y;
    const c = run(a, [[a.t + 1, 'L', 0]], 6, ev);
    const b = c.b[0];
    assert.ok(b.vy < -500, `ball goes up (vy ${b.vy.toFixed(0)})`);
    assert.ok(b.y < y0, 'ball moved up');
    assert.equal(count(ev, 'flip'), 1);
    speeds.push(Math.hypot(b.vx, b.vy));
  }
  assert.ok(speeds[1] > speeds[0], `tip ${speeds[1].toFixed(0)} > base ${speeds[0].toFixed(0)}`);
});

test('pinball: a quick tap still flips (minimum hold), garbage codes do nothing', () => {
  const s = emptyTable(1);
  s.b.push(makeBall(LANE_X, PLUNGER_Y - R - 1));
  const a = run(s, [[1, 'L', 0], [1, 'K', 0]], 3);
  assert.ok(a.fl[0].a < FL_REST - 0.3, 'flipper rose');
  const b = run(a, [], 20);
  assert.equal(b.fl[0].a, FL_REST, 'and came back down');
  const g = run(s, [[1, 'Q', 0], [1, 'P', 0]], 5);
  assert.equal(g.fl[0].a, FL_REST);
});

test('pinball: pop bumpers kick the ball away and score', () => {
  const c = BUMPERS[0];
  const s = table(c.x, c.y - c.r - R - 30, 0, 600);
  const ev = [];
  const a = run(s, [], 10, ev);
  assert.ok(count(ev, 'bump') >= 1);
  assert.ok(a.sc >= 100);
  assert.ok(a.b[0].vy < -500, 'kicked back up');
});

test('pinball: the plunger launches only a resting ball and clamps its power', () => {
  const s = init(4);
  const r0 = run(s, [], 30);
  const hi = run(r0, [[r0.t + 1, 'P', 9999]], 1);
  const top = run(r0, [[r0.t + 1, 'P', 100]], 1);
  assert.deepEqual(hi, top);
  const lo = run(r0, [[r0.t + 1, 'P', -50]], 1);
  const zero = run(r0, [[r0.t + 1, 'P', 0]], 1);
  assert.deepEqual(lo, zero);
  assert.ok(top.b[0].vy < zero.b[0].vy);
  assert.equal(top.sv > 0 && top.sa === 0, true, 'ball save starts at launch');
  // A full launch goes round the top of the table and into play.
  const up = run(top, [], 36);
  assert.ok(up.b[0].x < 360 && up.b[0].y < 200, 'in the playfield');
});

test('pinball: dropping all three kite targets scores the bank and lights the lock', () => {
  const s = table(60, 312, -900, 0);
  const ev = [];
  let a = run(s, [], 6, ev);
  assert.equal(a.dt[0], 0);
  a.dt = [0, 0, 1];
  a.b[0] = makeBall(60, TARGETS[2].y + 10, -900, 0);
  a = run(a, [], 6, ev);
  assert.ok(count(ev, 'target') >= 2);
  assert.equal(count(ev, 'bank'), 1);
  assert.equal(a.ll, 1);
  // The bank comes back up a moment later.
  a.b[0] = makeBall(200, 400, 0, 0);
  const b = run(a, [], 130, ev);
  assert.deepEqual(b.dt, [1, 1, 1]);
  void TARGET_X;
});

test('pinball: rollover lanes light, and all three raise the multiplier; flippers shift the lit lanes', () => {
  const s = table(LANES[0].x, LANE_Y - 8, 0, 300);
  s.ln = [0, 1, 1];
  const ev = [];
  const a = run(s, [], 4, ev);
  assert.equal(count(ev, 'lanes'), 1);
  assert.equal(a.mx, 2);
  assert.deepEqual(a.ln, [0, 0, 0]);
  const b = table(300, 400);
  b.ln = [1, 0, 0];
  assert.deepEqual(run(b, [[1, 'R', 0]], 1).ln, [0, 1, 0]);
  assert.deepEqual(run(b, [[1, 'L', 0]], 1).ln, [0, 0, 1]);
});

test('pinball: a fast shot up the ramp rides it, scores, and comes back to the left inlane', () => {
  const x = (RAMP_MOUTH.x0 + RAMP_MOUTH.x1) / 2;
  const s = table(x, 330, 0, -1400);
  const ev = [];
  const a = run(s, [], 20, ev);
  assert.equal(count(ev, 'ramp'), 1);
  assert.equal(a.b[0].m, 1);
  assert.ok(a.sc >= 750);
  let b = a;
  for (let i = 0; i < 90 && b.b[0].m === 1; i++) b = run(b, [], 1);
  assert.equal(b.b[0].m, 0);
  assert.ok(b.b[0].x < 40 && b.b[0].vy > 0, 'back on the left, heading down the inlane');
  // A slow shot rolls back out.
  const slow = run(table(x, 260, 0, -500), [], 40, ev);
  assert.equal(slow.b[0].m, 0);
});

test('pinball: lock two balls to start a three ball multiball with jackpots', () => {
  const s = table(SAUCER.x, SAUCER.y - 20, 0, 100);
  s.ll = 1;
  const ev = [];
  const a = run(s, [], 4, ev);
  assert.equal(count(ev, 'lock'), 1);
  assert.equal(a.lk, 1);
  assert.equal(a.b.filter((b) => b.x > 360).length, 2, 'a new ball on the plunger');
  // Light it again and lock the second ball.
  const c = a;
  c.ll = 1;
  c.sk = 0;
  c.b = [makeBall(SAUCER.x, SAUCER.y - 20, 0, 100)];
  const d = run(c, [], 4, ev);
  assert.equal(count(ev, 'multiball'), 1);
  assert.equal(d.mb, 1);
  assert.ok(d.sv > 0, 'multiball ball save');
  const e = run(d, [], 200);
  const live = e.b.filter((b) => b.m === 0 || b.m === 1).length + e.ej;
  assert.equal(live, 3, 'three balls in play');
  // A ramp in multiball is a jackpot.
  const x = (RAMP_MOUTH.x0 + RAMP_MOUTH.x1) / 2;
  e.b[0] = makeBall(x, 330, 0, -1400);
  const f = run(e, [], 20, ev);
  assert.ok(count(ev, 'jackpot') >= 1);
  assert.ok(f.sc > e.sc + 5000);
  // Unlit, the saucer just holds and kicks the ball back out.
  const g = table(SAUCER.x, SAUCER.y - 20, 0, 100);
  const ev2 = [];
  const h = run(g, [], 70, ev2);
  assert.equal(count(ev2, 'saucer'), 1);
  assert.equal(h.b[0].m, 0);
  assert.ok(h.b[0].y < SAUCER.y);
});

test('pinball: draining loses the ball, ball save gives it back, three balls end the game', () => {
  const s = init(8);
  s.b = [makeBall(181, 792, 0, 400)];
  const ev = [];
  const a = run(s, [], 5, ev);
  assert.equal(count(ev, 'drain'), 1);
  assert.equal(a.bn, 2);
  assert.equal(a.b.length, 1);
  assert.ok(a.b[0].x > 360, 'next ball on the plunger');
  // With ball save running the same ball comes back and launches itself.
  const b = init(8);
  b.sv = 200;
  b.b = [makeBall(181, 792, 0, 400)];
  const ev2 = [];
  const c = run(b, [], 80, ev2);
  assert.equal(count(ev2, 'save'), 1);
  assert.equal(c.bn, 1);
  assert.ok(count(ev2, 'launch') >= 1);
  // Last ball.
  const d = init(8);
  d.bn = BALLS;
  d.b = [makeBall(181, 792, 0, 400)];
  const e = run(d, [], 5);
  assert.equal(e.al, 0);
  assert.equal(e.e, 'drain');
});

test('pinball: too many nudges tilt the table: dead flippers, no score, the ball is lost', () => {
  const s = table(200, 400, 0, 0, false);
  const ev = [];
  const a = run(s, [[1, 'N', 0], [3, 'N', 0]], 4, ev);
  assert.equal(a.tl, 0);
  assert.equal(count(ev, 'warn'), 1);
  const b = run(a, [[a.t + 1, 'N', 0]], 1, ev);
  assert.equal(b.tl, 1);
  assert.equal(count(ev, 'tilt'), 1);
  const c = run(b, [[b.t + 1, 'L', 0]], 5);
  assert.equal(c.fl[0].a, FL_REST, 'flipper dead');
  const sc = c.sc;
  c.b[0] = makeBall(BUMPERS[0].x, BUMPERS[0].y - 45, 0, 600);
  const d = run(c, [], 10);
  assert.equal(d.sc, sc, 'no score while tilted');
  d.b[0] = makeBall(181, 792, 0, 400);
  d.sv = 300;
  const e = run(d, [], 5);
  assert.equal(e.bn, 2, 'ball lost even with ball save');
  assert.equal(e.tl, 0, 'tilt clears for the next ball');
  // Spaced-out nudges are fine.
  const f = run(table(200, 400, 0, 0, false), [[1, 'N', 0], [120, 'N', 0], [240, 'N', 0]], 250);
  assert.equal(f.tl, 0);
});

test('pinball: the same inputs always give the same game; a replay of a bot game matches', () => {
  const ctl = makeController({ seed: 5, key: 2, difficulty: 'hard' });
  const s = init(5);
  const inputs = [];
  for (let i = 0; i < 3000 && s.al; i++) {
    const acts = ctl.act(s);
    for (const [c, a] of acts) inputs.push([s.t + 1, c, a]);
    step(s, acts, null);
  }
  const again = runTo(DEF, init(5), inputs, s.t, 1e9).sim;
  assert.deepEqual(again, s);
  // Shifting one flip by a tick changes the game.
  const k = inputs.findIndex((x) => x[1] === 'L');
  if (k >= 0) {
    const moved = inputs.map((x, i) => (i === k ? [x[0] + 1, x[1], x[2]] : x)).sort((p, q) => p[0] - q[0]);
    const other = runTo(DEF, init(5), moved, s.t, 1e9).sim;
    assert.notDeepEqual(other, s);
  }
});
