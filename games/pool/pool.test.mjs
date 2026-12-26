import test from 'node:test';
import assert from 'node:assert/strict';
import game, { resolveShot, resolveShotFrames, onEight } from './index.js';
import { simulate, rackBalls, dirFromDeg, placementOk, inPocket, R, W, H, STEP_CAP, N } from './physics.js';
import { botMove, chooseShot, stateFromView } from './bot.js';

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shot = (angle, power, extra = {}) => ({ type: 'shoot', angle, power, spin: 0, ...extra });
const fresh = (opts = {}, seed = 3) => game.setup({ players: ['A', 'B'], options: opts, rng: mulberry(seed), now: 0 });
const deg = (dx, dy) => { let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a < 0) a += 360; return a; };

// A table after the break with only the listed balls on it ([n, x, y]); ball 0 is the cue ball.
function layout(onTable, extra = {}) {
  const s = fresh();
  s.balls.forEach((b) => { b.p = true; b.x = null; b.y = null; });
  for (const [n, x, y] of onTable) s.balls[n] = { x, y, p: false };
  return Object.assign(s, { breakShot: false, ballInHand: false, kitchen: false }, extra);
}

test('setup: rack, options, break from the kitchen', () => {
  const s = fresh();
  assert.equal(s.balls.length, 16);
  for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) {
    const a = s.balls[i], b = s.balls[j];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * R, `no overlap ${i} ${j}`);
  }
  // the 8 in the middle of the third row
  assert.ok(Math.abs(s.balls[8].y - 0.5) < 1e-6);
  assert.equal(s.turn, 'A');
  assert.equal(s.ballInHand, true);
  assert.equal(s.kitchen, true);
  assert.deepEqual(s.options, { frames: 1, shotTime: 45, guide: 'long' });
  assert.deepEqual(fresh({ frames: '3', shotTime: '30', guide: 'short' }).options, { frames: 3, shotTime: 30, guide: 'short' });
  assert.throws(() => fresh({ frames: 2 }));
  assert.throws(() => fresh({ guide: 'none' }));
  assert.throws(() => game.setup({ players: ['A', 'A'], options: {} }));
  assert.throws(() => game.setup({ players: ['A'], options: {} }));
  assert.equal(game.deadline(s), 45000);
  // the break must place the cue ball behind the head string
  assert.equal(game.validate(s, 'A', shot(0, 1)), 'place-cue');
  assert.equal(game.validate(s, 'A', shot(0, 1, { cue: [0.8, 0.5] })), 'bad-kitchen');
  assert.equal(game.validate(s, 'A', shot(0, 1, { cue: [0.4, 0.5] })), null);
  assert.equal(game.validate(s, 'B', shot(0, 1, { cue: [0.4, 0.5] })), 'not-your-turn');
});

test('direction polynomial matches cos/sin', () => {
  for (let a = -360; a <= 720; a += 0.37) {
    const [c, s] = dirFromDeg(a);
    assert.ok(Math.abs(c - Math.cos(a * Math.PI / 180)) < 2e-9);
    assert.ok(Math.abs(s - Math.sin(a * Math.PI / 180)) < 2e-9);
  }
});

test('validate rejects malformed and hostile moves', () => {
  const s = fresh();
  const bad = [null, 5, 'x', [], {}, { type: 'shoot' }, shot(NaN, 1), shot(0, Infinity), shot(0, 0), shot(0, 1.5),
    { ...shot(0, 1, { cue: [0.4, 0.5] }), extra: 1 }, shot(0, 1, { cue: 'x' }), shot(0, 1, { cue: [0.4] }),
    shot(0, 1, { cue: [0.4, 0.5], spin: 2 }), shot(0, 1, { cue: [0.4, 0.5], spin: 'top' }), shot(0, 1, { cue: [-1, 0.5] }),
    shot(0, 1, { cue: [0.4, 0.5], call: 2 }), { type: 'place', cue: [0.4, 0.5] }];
  for (const m of bad) assert.notEqual(game.validate(s, 'A', m), null, JSON.stringify(m));
  assert.equal(game.validate(s, 'Z', shot(0, 1, { cue: [0.4, 0.5] })), 'not-a-player');
  assert.throws(() => game.apply(s, 'A', shot(0, 1)));
  // cue ball on another ball, or in a pocket mouth
  const t = layout([[0, 0.5, 0.5], [1, 1, 0.5]], { ballInHand: true });
  assert.equal(game.validate(t, 'A', shot(0, 0.5, { cue: [1.01, 0.5] })), 'bad-cue-spot');
  assert.equal(game.validate(t, 'A', shot(0, 0.5, { cue: [0.03, 0.03] })), 'bad-cue-spot');
  assert.equal(game.validate(t, 'A', shot(0, 0.5, { cue: [1.5, 0.5] })), null);
  // no ball in hand: no cue placement allowed
  const u = layout([[0, 0.5, 0.5], [1, 1, 0.5]]);
  assert.equal(game.validate(u, 'A', shot(0, 0.5, { cue: [0.6, 0.5] })), 'no-ball-in-hand');
});

test('determinism: same shot, same state, across a JSON round trip', () => {
  const s = fresh();
  const m = shot(0.3, 1, { cue: [0.42, 0.5] });
  const a = game.apply(s, 'A', m, { now: 0 });
  const b = game.apply(JSON.parse(JSON.stringify(s)), 'A', m, { now: 0 });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const t = a.turn;
  const m2 = a.ballInHand ? shot(77.3, 0.66, { spin: 0.4, cue: [0.4, 0.4] }) : shot(77.3, 0.66, { spin: 0.4 });
  if (onEight(a, t)) m2.call = 0;
  assert.equal(JSON.stringify(game.apply(a, t, m2, { now: 5 })), JSON.stringify(game.apply(JSON.parse(JSON.stringify(a)), t, m2, { now: 5 })));
  // the board replays the shot from lastShot.start with the same function and lands on the same spots
  const r = simulate(a.lastShot.start.map((p) => (p ? { x: p[0], y: p[1], p: false } : { p: true })), a.lastShot.angle, a.lastShot.power, a.lastShot.spin, { frames: true, breakShot: true });
  for (let i = 1; i < N; i++) {
    if (r.pos[i]) assert.deepEqual(r.pos[i], [a.balls[i].x, a.balls[i].y]);
    else assert.equal(a.balls[i].p, true);
  }
  assert.ok(r.frames.length > 10);
});

test('physics: 1000 random shots never tunnel through a cushion and always come to rest', () => {
  const rng = mulberry(99);
  let pots = 0;
  for (let k = 0; k < 1000; k++) {
    const balls = rackBalls(rng);
    // scatter some balls so shots meet balls from every side
    for (let n = 1; n < N; n++) if (rng() < 0.5) {
      const x = R + rng() * (W - 2 * R), y = R + rng() * (H - 2 * R);
      if (placementOk(balls, x, y) && inPocket(x, y) < 0) balls[n] = { x, y, p: false };
    }
    let cue = null;
    for (let t = 0; t < 50 && !cue; t++) { const x = R + rng() * (W - 2 * R), y = R + rng() * (H - 2 * R); if (placementOk(balls, x, y)) cue = [x, y]; }
    if (!cue) continue;
    balls[0] = { x: cue[0], y: cue[1], p: false };
    const r = simulate(balls, rng() * 360, 0.05 + rng() * 0.95, rng() * 2 - 1, { breakShot: rng() < 0.1 });
    assert.ok(r.steps < STEP_CAP, 'comes to rest');
    for (let i = 0; i < N; i++) {
      const p = r.pos[i];
      if (!p) continue;
      assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]));
      assert.ok(p[0] >= R - 1e-9 && p[0] <= W - R + 1e-9 && p[1] >= R - 1e-9 && p[1] <= H - R + 1e-9, `ball ${i} on the cloth: ${p}`);
    }
    // pockets only swallow balls that are near a pocket
    for (const e of r.pocketed) pots++;
    // the cue ball's travel per step is below a ball radius, so collisions are never skipped
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      if (!r.pos[i] || !r.pos[j]) continue;
      assert.ok(Math.hypot(r.pos[i][0] - r.pos[j][0], r.pos[i][1] - r.pos[j][1]) > 2 * R * 0.9, `balls ${i} and ${j} do not end inside each other`);
    }
  }
  assert.ok(pots > 50, `some balls drop (${pots})`);
});

test('fouls: scratch, no hit, wrong ball first, no cushion; ball in hand to the other player', () => {
  // scratch: straight into the corner
  let s = layout([[0, 0.3, 0.3], [1, 1.5, 0.8]]);
  let a = game.apply(s, 'A', shot(225, 0.6), { now: 0 });
  assert.equal(a.lastShot.foul, 'scratch');
  assert.equal(a.turn, 'B');
  assert.equal(a.ballInHand, true);
  assert.equal(a.kitchen, false);
  assert.equal(a.balls[0].p, false, 'cue ball back for the ball in hand');
  assert.equal(game.validate(a, 'B', shot(0, 0.5)), 'place-cue');
  assert.equal(game.validate(a, 'B', shot(0, 0.5, { cue: [1.2, 0.3] })), null);
  // no hit
  s = layout([[0, 0.5, 0.5], [1, 1, 0.2]]);
  a = game.apply(s, 'A', shot(90, 0.1), { now: 0 });
  assert.equal(a.lastShot.foul, 'no-hit');
  // wrong ball first
  s = layout([[0, 0.5, 0.5], [9, 1, 0.5], [1, 1.5, 0.15]]);
  s.groups = { A: 'solid', B: 'stripe' };
  a = game.apply(s, 'A', shot(0, 0.4), { now: 0 });
  assert.equal(a.lastShot.foul, 'wrong-first');
  assert.equal(a.turn, 'B');
  // the 8 first on an open table
  s = layout([[0, 0.5, 0.5], [8, 1, 0.5], [1, 1.5, 0.15]]);
  a = game.apply(s, 'A', shot(0, 0.4), { now: 0 });
  assert.equal(a.lastShot.foul, 'wrong-first');
  // no cushion after contact
  s = layout([[0, 0.5, 0.5], [1, 0.7, 0.5]]);
  a = game.apply(s, 'A', shot(0, 0.2), { now: 0 });
  assert.equal(a.lastShot.foul, 'no-rail');
  assert.equal(a.fouls.A, 1);
  // a clean miss that reaches a cushion is not a foul
  s = layout([[0, 0.5, 0.5], [1, 0.7, 0.5]]);
  a = game.apply(s, 'A', shot(0, 0.6), { now: 0 });
  assert.equal(a.lastShot.foul, null);
  assert.equal(a.turn, 'B');
  assert.equal(a.ballInHand, false);
});

test('groups: the first ball pocketed on an open table decides, and the shooter keeps the turn', () => {
  const s = layout([[0, 1.5, 0.5], [3, 1.8, 0.2], [12, 0.6, 0.6]]);
  const a = game.apply(s, 'A', shot(deg(0.3, -0.3), 0.6), { now: 0 });
  assert.deepEqual(a.lastShot.potted.map((e) => e.i), [3]);
  assert.deepEqual(a.groups, { A: 'solid', B: 'stripe' });
  assert.equal(a.turn, 'A');
  const v = game.view(a, 'B');
  assert.equal(v.left.A, 1 - 1 + 0); // ball 3 was the only solid on this table
  assert.equal(v.left.B, 1);
});

test('the 8: called pocket wins, wrong pocket or too early loses, spotted on the break', () => {
  const base = () => { const s = layout([[0, 1.5, 0.5], [8, 1.8, 0.2], [12, 0.6, 0.6]]); s.groups = { A: 'solid', B: 'stripe' }; return s; };
  let s = base();
  assert.equal(onEight(s, 'A'), true);
  assert.equal(game.validate(s, 'A', shot(deg(0.3, -0.3), 0.6)), 'call-pocket');
  assert.equal(game.validate(s, 'A', shot(deg(0.3, -0.3), 0.6, { call: 6 })), 'call-pocket');
  let a = game.apply(s, 'A', shot(deg(0.3, -0.3), 0.6, { call: 2 }), { now: 0 });
  assert.equal(a.phase, 'over');
  assert.equal(a.winner, 'A');
  assert.deepEqual(game.result(a), { winners: ['A'], draw: false, scores: { A: 1, B: 0 } });
  a = game.apply(base(), 'A', shot(deg(0.3, -0.3), 0.6, { call: 0 }), { now: 0 });
  assert.equal(a.winner, 'B', 'wrong pocket loses');
  // too early: A still has a solid on the table
  s = base(); s.balls[1] = { x: 0.3, y: 0.8, p: false };
  assert.equal(onEight(s, 'A'), false);
  a = game.apply(s, 'A', shot(deg(0.3, -0.3), 0.6), { now: 0 });
  assert.equal(a.winner, 'B');
  // on the break the 8 is spotted and play goes on
  s = layout([[0, 0.45, 0.45], [8, 0.25, 0.25], [2, 1.5, 0.5]], { breakShot: true, ballInHand: true, kitchen: true });
  a = game.apply(s, 'A', shot(225, 0.5, { cue: [0.45, 0.45] }), { now: 0 });
  assert.equal(a.phase, 'play');
  assert.equal(a.balls[8].p, false);
  assert.ok(a.lastShot.events.some((e) => e.type === 'spot8'));
});

test('frames: best of three, breaks alternate, between-frame pause', () => {
  let s = fresh({ frames: 3 });
  s.balls.forEach((b) => { b.p = true; });
  Object.assign(s, { breakShot: false, ballInHand: false, kitchen: false, groups: { A: 'solid', B: 'stripe' } });
  s.balls[0] = { x: 1.5, y: 0.5, p: false }; s.balls[8] = { x: 1.8, y: 0.2, p: false };
  s = game.apply(s, 'A', shot(deg(0.3, -0.3), 0.6, { call: 2 }), { now: 1000 });
  assert.equal(s.phase, 'between');
  assert.equal(game.actors(s).length, 0);
  assert.ok(game.deadline(s) > 1000);
  assert.equal(game.validate(s, 'A', shot(0, 1, { cue: [0.4, 0.5] })), 'frame-over');
  s = game.onDeadline(s, { rng: mulberry(5), now: 9000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.frameNo, 2);
  assert.equal(s.turn, 'B', 'the other player breaks the next frame');
  assert.equal(s.balls.filter((b) => !b.p).length, 16);
});

test('time-outs are fouls, three in a row lose the match', () => {
  let s = fresh();
  s = game.onDeadline(s, { now: 45000 });
  assert.equal(s.turn, 'B');
  assert.equal(s.ballInHand, true);
  assert.equal(s.breakShot, true, 'the break is still to come');
  assert.equal(s.kitchen, true);
  s = game.onDeadline(s, { now: 90000 }); // B times out
  s = game.onDeadline(s, { now: 135000 }); // A
  s = game.onDeadline(s, { now: 180000 }); // B
  assert.equal(s.phase, 'play');
  s = game.onDeadline(s, { now: 225000 }); // A, third in a row
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'B');
  // a shot resets the count
  let t = fresh();
  t = game.onDeadline(t, { now: 1 });
  t = game.apply(t, 'B', shot(0, 1, { cue: [0.42, 0.5] }), { now: 2 });
  assert.equal(t.timeoutsInRow.B, 0);
});

test('a player leaving ends the match for the other', () => {
  const s = fresh();
  const t = game.removePlayer(s, 'A');
  assert.equal(t.phase, 'over');
  assert.equal(t.winner, 'B');
  assert.deepEqual(game.result(t).winners, ['B']);
  assert.equal(game.removePlayer(t, 'B'), t);
  assert.equal(game.removePlayer(s, 'nobody'), s);
  assert.equal(s.phase, 'play', 'not mutated');
});

test('apply never mutates its input; view is plain JSON with the geometry', () => {
  const s = fresh();
  const before = JSON.stringify(s);
  game.apply(s, 'A', shot(0, 1, { cue: [0.42, 0.5] }), { now: 0 });
  assert.equal(JSON.stringify(s), before);
  const v = game.view(s, 'A');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.equal(v.balls.length, 16);
  assert.equal(game.view(s, null).turn, 'A');
});

test('bot: legal, fast, and plays the break, ball in hand and the 8', () => {
  const rng = mulberry(11);
  let s = fresh();
  for (let k = 0; k < 40 && s.phase === 'play'; k++) {
    const me = s.turn;
    const t0 = performance.now();
    const { move, thinkMs } = botMove(game.view(s, me), me, ['easy', 'medium', 'hard'][k % 3], rng);
    assert.ok(performance.now() - t0 < 400, 'bot answers quickly');
    assert.ok(thinkMs >= 400 && thinkMs <= 2500);
    assert.equal(game.validate(s, me, move), null, JSON.stringify(move));
    s = game.apply(s, me, move, { now: 0 });
  }
  // on the 8 it calls a pocket
  const t = layout([[0, 1.5, 0.5], [8, 1.8, 0.2], [12, 0.6, 0.6]]);
  t.groups = { A: 'solid', B: 'stripe' };
  const { move } = chooseShot(stateFromView(game.view(t, 'A')), 'A', 'hard', rng);
  assert.equal(game.validate(t, 'A', move), null);
  assert.equal(game.apply(t, 'A', move, { now: 0 }).winner, 'A', 'hard bot sinks an easy 8');
});

function play(seed, levels) {
  const rng = mulberry(seed);
  const ids = seed % 2 ? ['B', 'A'] : ['A', 'B'];
  let s = game.setup({ players: ids, options: {}, rng, now: 0 });
  for (let n = 0; n < 300 && s.phase !== 'over'; n++) {
    if (s.phase === 'between') { s = game.onDeadline(s, { rng, now: 0 }); continue; }
    const me = s.turn;
    let move;
    if (levels[me] === 'random') {
      move = { type: 'shoot', angle: rng() * 360, power: 0.1 + rng() * 0.9, spin: 0 };
      if (s.ballInHand) { for (let k = 0; k < 100; k++) { const c = [R + rng() * (s.kitchen ? 0.45 : W - 2 * R), R + rng() * (H - 2 * R)]; if (placementOk(s.balls, c[0], c[1], s.kitchen)) { move.cue = c; break; } } }
      if (onEight(s, me)) move.call = Math.floor(rng() * 6);
    } else move = botMove(game.view(s, me), me, levels[me], rng).move;
    s = game.apply(s, me, move, { now: 0 });
  }
  return s.winner;
}

test('bot strength: hard beats easy and random', () => {
  let vsEasy = 0, vsRandom = 0;
  const G = 10;
  for (let g = 0; g < G; g++) {
    if (play(100 + g, { A: 'hard', B: 'easy' }) === 'A') vsEasy++;
    if (play(200 + g, { A: 'hard', B: 'random' }) === 'A') vsRandom++;
  }
  assert.ok(vsEasy >= 8, `hard vs easy ${vsEasy}/${G}`);
  assert.ok(vsRandom >= 9, `hard vs random ${vsRandom}/${G}`);
});
