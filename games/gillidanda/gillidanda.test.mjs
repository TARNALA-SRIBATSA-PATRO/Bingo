// node --test games/gillidanda/
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, {
  strike, fly, spotXY, popQuality, popTiming, dandasOf, SPOTS, REACH_R, REACH_H, FIELD_M, DANDA_M, STRIKES, PAR_PER_ROUND,
} from './index.js';
import { botMove } from './bot.js';
import { mulberry32 } from '../../tools/train-gillidanda.mjs';

const T0 = 1_000_000;
const newGame = (players = ['a', 'b'], opts = {}) => rules.setup({ players, options: opts, rng: mulberry32(1), now: T0 });
const ctx = (seed = 1, now = T0 + 10) => ({ rng: mulberry32(seed), now });
const GOOD = { type: 'strike', pop: 0.5, timing: 0, angle: 0, power: 0.8 };
const FIELD = { type: 'field', spots: [0, 4, 8] };
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

test('setup: options clamped, striker and captain', () => {
  const s = newGame();
  assert.equal(s.phase, 'strike');
  assert.equal(s.striker, 'a');
  assert.equal(s.captain, 'b');
  assert.equal(s.rounds, 2);
  assert.equal(s.strikeMs, 15000);
  assert.deepEqual(rules.actors(s), ['a', 'b']);
  const t = newGame(['a', 'b'], { rounds: 3, strikeSeconds: 10 });
  assert.deepEqual([t.rounds, t.strikeMs], [3, 10000]);
  const bad = newGame(['a', 'b'], { rounds: 9, strikeSeconds: '10' });
  assert.deepEqual([bad.rounds, bad.strikeMs], [2, 15000]);
  const solo = newGame(['a']);
  assert.equal(solo.captain, null);
  assert.deepEqual(rules.actors(solo), ['a']);
  assert.throws(() => newGame([]));
  assert.throws(() => newGame(['a', 'a']));
  assert.throws(() => newGame(['a', 'b', 'c', 'd', 'e']));
});

test('validate rejects hostile input', () => {
  const s = newGame();
  assert.equal(rules.validate(s, 'b', GOOD), 'not-your-turn');
  assert.equal(rules.validate(s, 'a', FIELD), 'not-your-turn');
  assert.equal(rules.validate(s, 'x', GOOD), 'not-a-player');
  assert.equal(rules.validate(s, 'a', null), 'bad-move');
  assert.equal(rules.validate(s, 'a', { ...GOOD, extra: 1 }), 'bad-move');
  assert.equal(rules.validate(s, 'a', { ...GOOD, pop: 2 }), 'bad-pop');
  assert.equal(rules.validate(s, 'a', { ...GOOD, pop: '0.5' }), 'bad-pop');
  assert.equal(rules.validate(s, 'a', { ...GOOD, timing: 3 }), 'bad-timing');
  assert.equal(rules.validate(s, 'a', { ...GOOD, angle: 50 }), 'bad-angle');
  assert.equal(rules.validate(s, 'a', { ...GOOD, power: 0 }), 'bad-power');
  assert.equal(rules.validate(s, 'a', { ...GOOD, power: NaN }), 'bad-power');
  assert.equal(rules.validate(s, 'b', { type: 'field', spots: [0, 0, 1] }), 'bad-spots');
  assert.equal(rules.validate(s, 'b', { type: 'field', spots: [0, 1] }), 'bad-spots');
  assert.equal(rules.validate(s, 'b', { type: 'field', spots: [0, 1, 9] }), 'bad-spots');
  assert.equal(rules.validate(s, 'b', { type: 'field', spots: [0, 1, 1.5] }), 'bad-spots');
  assert.equal(rules.validate(s, 'b', { type: 'field', spots: [0, 1, 2], x: 1 }), 'bad-spots');
  assert.equal(rules.validate(s, 'a', GOOD), null);
  assert.equal(rules.validate(s, 'b', FIELD), null);
  const s2 = rules.apply(s, 'a', GOOD, ctx());
  assert.equal(rules.validate(s2, 'a', GOOD), 'already-struck');
  assert.deepEqual(rules.actors(s2), ['b']);
});

test('hidden commit: the placement and the waiting strike never leak', () => {
  const s = rules.apply(newGame(['a', 'b', 'c']), 'b', FIELD, ctx());
  assert.equal(s.phase, 'strike');
  const va = rules.view(s, 'a');
  assert.equal(va.myPlacement, null);
  assert.equal(va.placed, true);
  assert.ok(!JSON.stringify(va).includes('"placement"'));
  assert.equal(rules.view(s, 'c').myPlacement, null);
  assert.equal(rules.view(s, null).myPlacement, null);
  assert.deepEqual(rules.view(s, 'b').myPlacement, [0, 4, 8]);
  const s2 = rules.apply(newGame(), 'a', { ...GOOD, angle: 17.3 }, ctx());
  const vb = rules.view(s2, 'b');
  assert.equal(vb.struck, true);
  assert.ok(!JSON.stringify(vb).includes('17.3'), 'the striker\'s swing is secret until both are in');
  // after both, the placement is revealed with the strike
  const s3 = rules.apply(s2, 'b', FIELD, ctx());
  assert.equal(s3.phase, 'flight');
  assert.deepEqual(rules.view(s3, 'a').shots[0].fielders, [0, 4, 8]);
});

test('determinism: same input and rng give the same strike; apply never mutates', () => {
  const s = deepFreeze(rules.apply(newGame(), 'b', FIELD, ctx()));
  const x = rules.apply(s, 'a', GOOD, ctx(9));
  const y = rules.apply(s, 'a', GOOD, ctx(9));
  assert.deepEqual(x, y);
  assert.deepEqual(strike(GOOD, [1, 2, 3], mulberry32(4)), strike(GOOD, [1, 2, 3], mulberry32(4)));
  assert.deepEqual(fly(5, 30, 22, [{ i: 0, ...spotXY(0) }]), fly(5, 30, 22, [{ i: 0, ...spotXY(0) }]));
});

test('physics: no tunnelling past a fielder over 1000 random strikes', () => {
  const r = mulberry32(77);
  let catches = 0;
  for (let k = 0; k < 1000; k++) {
    const dir = -40 + r() * 80, loft = 3 + r() * 60, speed = 5 + r() * 30;
    const i = Math.floor(r() * SPOTS.length);
    const f = { i, ...spotXY(i) };
    const out = fly(dir, loft, speed, [f], true);
    // brute force: the same flight integrated 20x finer, checked point by point
    const ux = Math.sin(dir * Math.PI / 180), uy = Math.cos(dir * Math.PI / 180);
    let should = false;
    {
      const dt = 1 / 2000, l = loft * Math.PI / 180;
      let h = 0, z = 0.6, vh = speed * Math.cos(l), vz = speed * Math.sin(l);
      for (let n = 0; n < 40000 && z >= 0 && h < FIELD_M; n++) {
        if (z < REACH_H - 0.05 && Math.hypot(ux * h - f.x, uy * h - f.y) < REACH_R - 0.05) { should = true; break; }
        vh -= 0.1 * vh * dt; vz += (-9.81 - 0.1 * vz) * dt; h += vh * dt; z += vz * dt;
      }
    }
    if (should) assert.ok(out.caught, `strike ${k} slipped past fielder ${i}`);
    if (out.caught) {
      catches++;
      assert.ok(Math.hypot(out.caught.x - f.x, out.caught.y - f.y) <= REACH_R + 0.01);
      assert.ok(out.caught.z <= REACH_H + 0.01);
    }
    assert.ok(out.dist <= FIELD_M + 1e-9 && out.dist >= 0);
    assert.ok(Math.abs(ux * out.dist - out.path[out.path.length - 1][0]) < 0.05 && Math.abs(uy * out.dist - out.path[out.path.length - 1][1]) < 0.05);
  }
  assert.ok(catches > 20, `${catches} catches`);
});

test('scoring: dandas, whiffs, wides and timing quality', () => {
  assert.equal(dandasOf(DANDA_M * 10), 10);
  assert.equal(dandasOf(DANDA_M * 10 - 0.01), 9);
  assert.equal(popQuality(0.5), 1);
  assert.equal(popQuality(0), 0);
  const t = popTiming(0.5);
  assert.ok(t.ideal < t.air && t.half > 0);
  const whiff = strike({ ...GOOD, timing: 1.2 }, [], mulberry32(1));
  assert.equal(whiff.whiff, true);
  assert.equal(whiff.dandas, 0);
  const clean = strike(GOOD, [], mulberry32(1));
  const late = strike({ ...GOOD, timing: 0.8 }, [], mulberry32(1));
  assert.ok(clean.dandas > late.dandas, `${clean.dandas} > ${late.dandas}`);
  assert.ok(clean.dandas > 30);
  // full power far to the side sometimes lands wide
  let wides = 0;
  for (let k = 0; k < 200; k++) if (strike({ ...GOOD, angle: 36, power: 1, timing: 0.6 }, [], mulberry32(k)).wide) wides++;
  assert.ok(wides > 10);
});

test('a catch scores 0 and ends the innings; three strikes end it too', () => {
  // find a seed where a straight hit is caught by a fielder placed on its line
  let s = newGame();
  let found = null;
  for (let seed = 1; seed < 200 && !found; seed++) {
    for (const spots of [[0, 1, 4], [1, 4, 7], [4, 7, 8]]) {
      const a = rules.apply(rules.apply(s, 'b', { type: 'field', spots }, ctx()), 'a', GOOD, ctx(seed));
      if (a.shots[0].caught) { found = a; break; }
    }
  }
  assert.ok(found, 'a caught strike exists');
  assert.equal(found.totals.a, 0);
  const next = rules.onDeadline(found, ctx(1, found.deadlineAt));
  assert.equal(next.striker, 'b');
  assert.equal(next.captain, 'a');
  assert.equal(next.strikeN, 1);
  // no catches: three strikes then the other batter
  s = newGame();
  for (let k = 1; k <= STRIKES; k++) {
    assert.equal(s.striker, 'a');
    assert.equal(s.strikeN, k);
    s = rules.apply(rules.apply(s, 'b', { type: 'field', spots: [0, 2, 3] }, ctx()), 'a', { ...GOOD, timing: 1.5 }, ctx(k));
    s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  }
  assert.equal(s.striker, 'b');
});

test('timeouts: a late striker whiffs, a late captain gets their last placement or random', () => {
  let s = newGame();
  s = rules.onDeadline(s, ctx(3, s.deadlineAt));
  assert.equal(s.phase, 'flight');
  const shot = s.shots[0];
  assert.equal(shot.auto, true);
  assert.equal(shot.whiff, true);
  assert.equal(shot.fieldAuto, true);
  s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  s = rules.apply(s, 'b', { type: 'field', spots: [1, 2, 3] }, ctx());
  s = rules.onDeadline(s, ctx(1, s.deadlineAt)); // striker late again
  s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  s = rules.apply(s, 'a', GOOD, ctx(5)); // captain never places
  s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  assert.deepEqual(s.shots[2].fielders, [1, 2, 3]);
});

test('whole games for 1 to 4 players end with a result', () => {
  for (const n of [1, 2, 3, 4]) {
    const ids = ['a', 'b', 'c', 'd'].slice(0, n);
    let s = rules.setup({ players: ids, options: { rounds: 1 }, rng: mulberry32(n), now: T0 });
    let now = T0, guard = 0;
    while (s.phase !== 'over') {
      assert.ok(guard++ < 200);
      const acts = rules.actors(s);
      if (!acts.length) { now = s.deadlineAt; s = rules.onDeadline(s, ctx(guard, now)); continue; }
      const id = acts[0];
      const move = id === s.striker ? GOOD : FIELD;
      s = rules.apply(s, id, move, ctx(guard, now));
    }
    const r = rules.result(s);
    assert.ok(r);
    assert.equal(Object.keys(r.scores).length, n);
    if (n === 1) assert.deepEqual(r.winners, r.scores.a >= PAR_PER_ROUND ? ['a'] : []);
    else assert.ok(r.draw || r.winners.length === 1);
  }
});

test('leaving: striker leaves -> next innings; captain leaves -> next captain; last one wins', () => {
  let s = newGame(['a', 'b', 'c']);
  s = rules.removePlayer(s, 'b', ctx());
  assert.equal(s.captain, 'c');
  s = rules.removePlayer(s, 'a', ctx());
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['c']);
  let t = rules.apply(newGame(['a', 'b', 'c']), 'a', GOOD, ctx());
  t = rules.removePlayer(t, 'a', ctx());
  assert.equal(t.striker, 'b');
  assert.equal(t.phase, 'strike');
  const solo = rules.removePlayer(newGame(['a']), 'a', ctx());
  assert.equal(solo.phase, 'over');
  assert.equal(rules.validate(solo, 'a', GOOD), 'game-over');
});

test('bots: legal, fast, never peek', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    let s = newGame(['a', 'b'], { rounds: 1 });
    let guard = 0, worst = 0;
    while (s.phase !== 'over' && guard++ < 100) {
      const acts = rules.actors(s);
      if (!acts.length) { s = rules.onDeadline(s, ctx(guard, s.deadlineAt)); continue; }
      for (const id of acts) {
        const t = performance.now();
        const out = botMove(rules.view(s, id), id, level, mulberry32(guard));
        if (guard > 1) worst = Math.max(worst, performance.now() - t); // the first call warms up the JIT
        assert.equal(rules.validate(s, id, out.move), null, JSON.stringify(out.move));
        assert.ok(out.thinkMs >= 400 && out.thinkMs <= 2500);
        s = rules.apply(s, id, out.move, ctx(guard));
        if (s.phase !== 'strike') break;
      }
    }
    assert.equal(s.phase, 'over');
    assert.ok(worst < 100, `${level} worst ${worst.toFixed(1)} ms`);
  }
  // a captain bot gets no move once placed, a striker none once struck
  const s = rules.apply(newGame(), 'b', FIELD, ctx());
  assert.equal(botMove(rules.view(s, 'b'), 'b', 'hard', mulberry32(1)), null);
});
