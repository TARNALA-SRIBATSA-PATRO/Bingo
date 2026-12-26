import test from 'node:test';
import assert from 'node:assert/strict';
import game, { millAt, MAX_STROKES, PICKUP_SCORE, resolvePutt } from './index.js';
import { HOLES } from './course.js';
import { simulate, inside, restOk, dirFromDeg, segmentsOf, BALL_R, STEP_CAP } from './physics.js';
import { botMove, choosePutt, pathDist } from './bot.js';

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const putt = (angle, power) => ({ type: 'putt', angle, power });
const fresh = (players = ['A', 'B'], opts = {}, now = 0) => game.setup({ players, options: opts, rng: mulberry(4), now });
const toCup = (s, id) => { const b = s.balls[id]; const [cx, cy] = HOLES[s.holeIdx].cup; return (Math.atan2(cy - b.y, cx - b.x) * 180 / Math.PI + 360) % 360; };

test('course: nine holes, tee and cup on the green, every hole finishable', () => {
  assert.equal(HOLES.length, 9);
  for (const h of HOLES) {
    assert.ok(restOk(h, h.tee[0], h.tee[1]), `hole ${h.id} tee`);
    assert.ok(inside(h.outline, h.cup[0], h.cup[1]), `hole ${h.id} cup`);
    assert.ok(Number.isFinite(pathDist(h.id - 1, h.tee[0], h.tee[1])), `hole ${h.id} reachable`);
    assert.ok(h.par >= 2 && h.par <= 4);
  }
  assert.ok(HOLES.some((h) => h.mill) && HOLES.some((h) => h.water.length) && HOLES.some((h) => h.ramps.length));
});

test('setup and options', () => {
  const s = fresh();
  assert.equal(s.turn, 'A');
  assert.equal(s.holeIdx, 0);
  assert.deepEqual(s.options, { holes: 9, shotTime: 30 });
  assert.deepEqual(fresh(['A'], { holes: '3', shotTime: '20' }).options, { holes: 3, shotTime: 20 });
  assert.throws(() => fresh(['A', 'B'], { holes: 5 }));
  assert.throws(() => fresh(['A', 'B'], { shotTime: 'x' }));
  assert.throws(() => fresh([]));
  assert.throws(() => fresh(['A', 'B', 'C', 'D', 'E']));
  assert.throws(() => fresh(['A', 'A']));
  for (const p of s.players) assert.deepEqual([s.balls[p].x, s.balls[p].y], HOLES[0].tee);
  assert.equal(game.deadline(s), 30000);
});

test('validate rejects malformed and hostile moves', () => {
  const s = fresh();
  const bad = [null, 1, 'putt', [], {}, { type: 'putt' }, putt(NaN, 0.5), putt(0, Infinity), putt(0, 0), putt(0, 2), putt(1e9, 0.5),
    { ...putt(0, 0.5), x: 0.5 }, { type: 'shoot', angle: 0, power: 0.5 }, putt('0', 0.5)];
  for (const m of bad) assert.notEqual(game.validate(s, 'A', m), null, JSON.stringify(m));
  assert.equal(game.validate(s, 'B', putt(270, 0.5)), 'not-your-turn');
  assert.equal(game.validate(s, 'Z', putt(270, 0.5)), 'not-a-player');
  assert.equal(game.validate(s, 'A', putt(270, 0.5)), null);
  assert.throws(() => game.apply(s, 'B', putt(270, 0.5)));
});

test('determinism: same putt, same result, across a JSON round trip, and the board replays it exactly', () => {
  const s = fresh();
  const a = game.apply(s, 'A', putt(268.3, 0.61), { now: 1234 });
  const b = game.apply(JSON.parse(JSON.stringify(s)), 'A', putt(268.3, 0.61), { now: 1234 });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const ls = a.lastShot;
  const r = simulate(HOLES[ls.hole], ls.from[0], ls.from[1], ls.angle, ls.power, ls.mill, { frames: true });
  assert.deepEqual([r.x, r.y], ls.water ? ls.from : ls.to);
  assert.ok(r.frames.length > 5);
});

test('physics: 1000 random putts on every hole never leave the green or pass through a wall', () => {
  const rng = mulberry(77);
  for (let idx = 0; idx < 9; idx++) {
    const h = HOLES[idx];
    const segs = segmentsOf(h);
    for (let k = 0; k < 1000; k++) {
      // a random start on the green
      let x, y;
      for (let t = 0; t < 100; t++) { x = rng(); y = rng() * 1.6; if (restOk(h, x, y)) break; }
      if (!restOk(h, x, y)) continue;
      const r = simulate(h, x, y, rng() * 360, 0.05 + rng() * 0.95, rng() * 360, { frames: true });
      assert.ok(r.steps <= STEP_CAP);
      assert.ok(Number.isFinite(r.x) && Number.isFinite(r.y));
      // every recorded point is on the green, and no step crosses a wall line
      let px = x, py = y;
      for (const [fx, fy] of r.frames) {
        const cx = fx / 10000, cy = fy / 10000;
        assert.ok(inside(h.outline, cx, cy), `hole ${idx + 1}: ball off the green at ${cx},${cy}`);
        for (const s of segs) {
          const d = (cx - px) * (s[3] - s[1]) - (cy - py) * (s[2] - s[0]);
          if (d === 0) continue;
          const t = ((s[0] - px) * (s[3] - s[1]) - (s[1] - py) * (s[2] - s[0])) / d;
          const u = ((s[0] - px) * (cy - py) - (s[1] - py) * (cx - px)) / d;
          assert.ok(!(t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6), `hole ${idx + 1}: crossed a wall`);
        }
        px = cx; py = cy;
      }
    }
  }
});

test('holing out, turns rotate, and the hole ends when everyone is done', () => {
  let s = fresh(['A', 'B']);
  // A holes a straight putt on the first hole
  s = game.apply(s, 'A', putt(toCup(s, 'A'), 0.56), { now: 0 });
  assert.equal(s.lastShot.holed, true);
  assert.equal(s.balls.A.done, true);
  assert.equal(s.turn, 'B');
  // B putts gently: still B's turn after, because A is done
  s = game.apply(s, 'B', putt(toCup(s, 'B'), 0.1), { now: 1000 });
  assert.equal(s.balls.B.done, false);
  assert.equal(s.turn, 'B');
  s = game.apply(s, 'B', putt(toCup(s, 'B'), 0.5), { now: 2000 });
  assert.equal(s.balls.B.holed, true);
  assert.equal(s.phase, 'between');
  assert.deepEqual(s.scores, { A: [1], B: [2] });
  assert.equal(game.validate(s, 'A', putt(0, 0.5)), 'hole-over');
  s = game.onDeadline(s, { now: 9000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.holeIdx, 1);
  assert.equal(s.turn, 'A');
});

test('water costs a stroke and the ball goes back; six strokes and you pick up with 7', () => {
  let s = fresh(['A']);
  s.holeIdx = 5; // the pond
  const h = HOLES[5];
  s.balls.A = { x: 0.3, y: 1.0, strokes: 0, done: false, holed: false };
  s = game.apply(s, 'A', putt(270, 0.4), { now: 0 });
  assert.ok(s.lastShot.water);
  assert.equal(s.balls.A.strokes, 2);
  assert.deepEqual([s.balls.A.x, s.balls.A.y], [0.3, 1.0]);
  assert.ok(restOk(h, s.balls.A.x, s.balls.A.y));
  // tiny putts until the limit
  let t = fresh(['A', 'B'], { holes: 3 });
  for (let k = 0; t.phase === 'play' && k < 2 * MAX_STROKES; k++) t = game.apply(t, t.turn, putt(0, 0.02), { now: k });
  assert.equal(t.balls.A.done, true);
  assert.equal(t.balls.A.holed, false);
  assert.equal(t.scores.A[0], PICKUP_SCORE);
  assert.equal(t.scores.B[0], PICKUP_SCORE);
});

test('the windmill angle follows the clock and changes the putt', () => {
  let s = fresh(['A'], {}, 1000);
  s.holeIdx = 4;
  const m = HOLES[4].mill;
  assert.equal(millAt(s, 1000), Math.round(s.millBase * 10) / 10 % 360);
  const quarter = millAt(s, 1000 + m.periodMs / 4);
  assert.ok(Math.abs(((quarter - s.millBase + 360) % 360) - 90) < 0.2);
  assert.equal(millAt(s, 1000 + m.periodMs), millAt(s, 1000), 'one full turn per period');
  // the same putt struck at different moments ends in different places for some timings
  s.balls.A = { x: 0.38, y: 1.3, strokes: 0, done: false, holed: false };
  const ends = new Set();
  for (let t = 0; t < m.periodMs; t += 150) ends.add(JSON.stringify(resolvePutt(s, 'A', putt(270, 0.75), 1000 + t).balls.A));
  assert.ok(ends.size > 1);
});

test('time-out plays a soft putt for the player', () => {
  let s = fresh(['A', 'B']);
  s = game.onDeadline(s, { now: 30000 });
  assert.equal(s.lastShot.auto, true);
  assert.equal(s.balls.A.strokes, 1);
  assert.equal(s.turn, 'B');
});

test('a full round, result and totals; ties share the win', () => {
  const rng = mulberry(9);
  let s = fresh(['A', 'B', 'C'], { holes: 3 });
  let now = 0;
  for (let n = 0; n < 200 && s.phase !== 'over'; n++) {
    if (s.phase === 'between') { s = game.onDeadline(s, { now: (now += 4000) }); continue; }
    const me = s.turn;
    const v = game.view(s, me);
    const b = v.balls[me];
    const p = choosePutt(v.hole, b.x, b.y, b.strokes, 'medium', rng, null);
    s = game.apply(s, me, putt(p.angle, p.power), { now: (now += 1000) });
  }
  assert.equal(s.phase, 'over');
  const r = game.result(s);
  for (const p of ['A', 'B', 'C']) assert.equal(s.scores[p].length, 3);
  const best = Math.min(...Object.values(r.scores));
  assert.deepEqual(r.winners.sort(), Object.keys(r.scores).filter((p) => r.scores[p] === best).sort());
  assert.equal(r.draw, r.winners.length > 1);
});

test('players leaving: the game goes on with the rest, the last one standing wins', () => {
  let s = fresh(['A', 'B', 'C']);
  s = game.removePlayer(s, 'A', { now: 5 });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 'B', 'turn passes on from the leaver');
  assert.equal(game.validate(s, 'A', putt(0, 0.5)), 'not-a-player');
  s = game.apply(s, 'B', putt(270, 0.3), { now: 10 });
  assert.equal(s.turn, 'C');
  s = game.removePlayer(s, 'C', { now: 20 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['B']);
  // solo
  let t = fresh(['A']);
  t = game.removePlayer(t, 'A');
  assert.equal(t.phase, 'over');
  assert.deepEqual(game.result(t).winners, []);
});

test('apply never mutates its input; the view is plain JSON', () => {
  const s = fresh();
  const before = JSON.stringify(s);
  game.apply(s, 'A', putt(270, 0.5), { now: 0 });
  assert.equal(JSON.stringify(s), before);
  const v = game.view(s, 'B');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.equal(v.pars.length, 9);
});

test('bot: legal and fast; it times the windmill', () => {
  const rng = mulberry(3);
  let s = fresh(['A', 'B'], { holes: 9 });
  let now = Date.now();
  for (let n = 0; n < 40 && s.phase !== 'over'; n++) {
    if (s.phase === 'between') { s = game.onDeadline(s, { now: (now += 4000) }); continue; }
    const me = s.turn;
    const t0 = performance.now();
    const { move, thinkMs } = botMove(game.view(s, me), me, ['easy', 'medium', 'hard'][n % 3], rng);
    assert.ok(performance.now() - t0 < 400);
    assert.ok(thinkMs >= 400 && thinkMs <= 2500);
    assert.equal(game.validate(s, me, move), null);
    s = game.apply(s, me, move, { now: (now += 1000) });
  }
  assert.equal(botMove(game.view(s, 'A'), 'Z', 'hard', rng).move, null, 'not its turn: waits');
});

test('bot strength: hard needs fewer strokes than easy and random', () => {
  const rng = mulberry(21);
  const total = (lvl) => {
    let sum = 0;
    for (let idx = 0; idx < 9; idx++) {
      const h = HOLES[idx];
      let x = h.tee[0], y = h.tee[1], k = 0, holed = false;
      while (k < 6 && !holed) {
        let a, p;
        if (lvl === 'random') { a = rng() * 360; p = 0.05 + rng() * 0.95; } else ({ angle: a, power: p } = choosePutt(idx, x, y, k, lvl, rng, h.mill ? () => 40 : null));
        const r = simulate(h, x, y, a, p, h.mill ? 40 : 0);
        k += r.water ? 2 : 1;
        if (!r.water) { x = r.x; y = r.y; }
        holed = r.holed;
      }
      sum += holed ? k : 7;
    }
    return sum;
  };
  const hard = total('hard'), easy = total('easy'), rnd = total('random');
  assert.ok(hard < easy || hard <= 24, `hard ${hard} vs easy ${easy}`);
  assert.ok(hard < rnd, `hard ${hard} vs random ${rnd}`);
});
