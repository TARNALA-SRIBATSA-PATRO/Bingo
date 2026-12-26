// node --test games/basketball/
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { SPOTS, RACK, BETWEEN_MS, IDLE_MS, ballPoints, shake, resolveShot, mulberry32, validateShot } from './index.js';
import { simulate, RIM_Y, RELEASE_Y } from './physics.js';
import { botMove, botAim, searchShot } from './bot.js';
import policy from './policy.json' with { type: 'json' };

const T0 = 1_000_000;
const newGame = (players = ['a', 'b'], options = {}, seed = 3) => rules.setup({ players, options, rng: mulberry32(seed), now: T0 });
const ctx = (now, seed = 1) => ({ rng: mulberry32(seed), now });
const GOOD = (d) => policy.table[d.toFixed(1)];
// Start the first rack (the opening pause).
const start = (s) => rules.onDeadline(s, ctx(s.deadlineAt));
const shot = (angle, power) => ({ type: 'shoot', angle, power });

test('physics: deterministic, frames recorded, swish and miss', () => {
  const a = simulate(6.5, 52, 0.62, { frames: true });
  const b = simulate(6.5, 52, 0.62, { frames: true });
  assert.deepEqual(a, b);
  assert.ok(a.frames.length >= 10 && a.frames.length <= 100);
  assert.deepEqual(a.frames[0], [0, RELEASE_Y]);
  for (const [x, y] of a.frames) assert.ok(Number.isFinite(x) && Number.isFinite(y) && y >= 0);
  // way short: an air ball
  const short = simulate(6.5, 45, 0, { frames: true });
  assert.equal(short.made, false);
  // the trained shot from 5 m goes in without wobble, through the ring going down
  const t = GOOD(5);
  const m = simulate(5, t.angle, t.power, { frames: true });
  assert.equal(m.made, true);
  assert.ok(m.events.some((e) => e.type === 'net'));
  // made shots without rim or board are swishes; a bank counts too
  let swish = 0, bank = 0;
  for (let p = 0.3; p < 0.8; p += 0.002) {
    const r = simulate(5.8, 50, p);
    if (r.swish) swish++;
    if (r.bank) bank++;
    if (r.swish) assert.equal(r.rims, 0);
  }
  assert.ok(swish > 0 && bank > 0, `swish ${swish} bank ${bank}`);
  // the recorded and unrecorded runs agree on the outcome
  for (let p = 0.4; p < 0.7; p += 0.01) assert.equal(simulate(5.8, 55, p).made, simulate(5.8, 55, p, { frames: true }).made);
});

test('shake: same seed, round and ball give the same wobble; resolveShot is deterministic', () => {
  assert.deepEqual(shake(9, 0, 4), shake(9, 0, 4));
  assert.notDeepEqual(shake(9, 0, 4), shake(9, 0, 5));
  assert.notDeepEqual(shake(9, 0, 4), shake(9, 1, 4));
  const w = shake(9, 0, 4);
  assert.deepEqual(resolveShot(6.5, 55, 0.63, w), resolveShot(6.5, 55, 0.63, w));
});

test('setup: options, defaults, clamping and seat counts', () => {
  const s = newGame();
  assert.equal(s.phase, 'between');
  assert.deepEqual(s.opts, { mode: 'turns', rounds: 1, roundMs: 60000 });
  assert.equal(rules.deadline(s), T0 + BETWEEN_MS);
  assert.deepEqual(rules.actors(s), []);
  const s2 = newGame(['a'], { mode: 'race', rounds: 2, roundSeconds: 90 });
  assert.deepEqual(s2.opts, { mode: 'race', rounds: 2, roundMs: 90000 });
  const s3 = newGame(['a', 'b'], { mode: 'x', rounds: 7, roundSeconds: '60' });
  assert.deepEqual(s3.opts, { mode: 'turns', rounds: 1, roundMs: 60000 });
  for (const n of [1, 2, 3, 4]) assert.equal(newGame(['a', 'b', 'c', 'd'].slice(0, n)).players.length, n);
  assert.throws(() => newGame([]));
  assert.throws(() => newGame(['a', 'b', 'c', 'd', 'e']));
  assert.throws(() => newGame(['a', 'a']));
  assert.equal(rules.minPlayers, 1);
  assert.equal(rules.maxPlayers, 4);
});

test('view hides the wobble seed and copies state', () => {
  const s = start(newGame());
  const v = rules.view(s, 'a');
  assert.equal('seed' in v, false);
  assert.ok(!JSON.stringify(v).includes(String(s.seed)));
  v.totals.a = 99;
  assert.equal(s.totals.a, 0);
});

test('validate: hostile input, turn order and phases', () => {
  let s = newGame();
  assert.equal(rules.validate(s, 'a', shot(50, 0.5)), 'not-shooting');
  s = start(s);
  assert.deepEqual(rules.actors(s), ['a']);
  assert.equal(rules.validate(s, 'b', shot(50, 0.5)), 'not-your-turn');
  assert.equal(rules.validate(s, 'z', shot(50, 0.5)), 'not-a-player');
  for (const bad of [null, 5, 'x', [], {}, { type: 'shoot' }, { type: 'pass', angle: 50, power: 0.5 }, { ...shot(50, 0.5), extra: 1 }]) {
    assert.equal(rules.validate(s, 'a', bad), 'bad-move');
  }
  assert.equal(rules.validate(s, 'a', shot(NaN, 0.5)), 'bad-angle');
  assert.equal(rules.validate(s, 'a', shot(10, 0.5)), 'bad-angle');
  assert.equal(rules.validate(s, 'a', shot(80, 0.5)), 'bad-angle');
  assert.equal(rules.validate(s, 'a', shot(50, -0.1)), 'bad-power');
  assert.equal(rules.validate(s, 'a', shot(50, 1.2)), 'bad-power');
  assert.equal(rules.validate(s, 'a', shot(50, Infinity)), 'bad-power');
  assert.equal(rules.validate(s, 'a', shot(50, 0.5)), null);
  assert.equal(validateShot(shot(25, 0)), null);
  assert.throws(() => rules.apply(s, 'b', shot(50, 0.5), ctx(T0)));
});

test('scoring: money ball is worth 2, a perfect rack is 30', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9, 24].map(ballPoints), [1, 1, 1, 1, 2, 1, 2, 2]);
  let sum = 0;
  for (let b = 0; b < RACK; b++) sum += ballPoints(b);
  assert.equal(sum, 30);
});

test('a full rack in turns mode: sheet, totals, spots, next shooter, end', () => {
  let s = start(newGame(['a', 'b'], {}, 5));
  let now = s.roundEndAt - 59000;
  let expected = 0;
  for (let b = 0; b < RACK; b++) {
    const d = SPOTS[Math.floor(b / 5)].d;
    const t = GOOD(d);
    s = rules.apply(s, 'a', shot(t.angle, t.power), { now: now += 1000 });
    const last = s.shots[s.shots.length - 1];
    assert.equal(last.ball, b);
    assert.equal(last.spot, Math.floor(b / 5));
    assert.equal(last.d, d);
    assert.equal(last.pts, last.made ? ballPoints(b) : 0);
    assert.equal(last.money, b % 5 === 4);
    expected += last.pts;
  }
  assert.ok(s.shots.length <= 8);
  assert.equal(s.totals.a, expected);
  assert.equal(s.sheet.a[0].filter((x) => x < 0).length, 0);
  assert.ok(expected >= 10, `a good shooter scores, got ${expected}`);
  assert.equal(s.phase, 'between');
  assert.equal(s.next.shooter, 'b');
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.deepEqual(rules.actors(s), ['b']);
  // b runs out the clock: unshot balls score nothing and the game ends after the pause
  s = rules.apply(s, 'b', shot(50, 0.1), { now: s.roundEndAt - 59000 });
  s = rules.onDeadline(s, ctx(s.roundEndAt));
  assert.equal(s.phase, 'between');
  assert.equal(s.next, null);
  assert.equal(s.sheet.b[0].filter((x) => x === -1).length, RACK - 1);
  assert.equal(rules.result(s), null);
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.phase, 'over');
  const r = rules.result(s);
  assert.deepEqual(r.winners, ['a']);
  assert.equal(r.draw, false);
  assert.equal(r.scores.a, expected);
  assert.equal(rules.deadline(s), null);
  assert.equal(rules.validate(s, 'a', shot(50, 0.5)), 'game-over');
});

test('race mode: everyone shoots at once with the same wobbles; same shots, same results', () => {
  let s = start(newGame(['a', 'b', 'c'], { mode: 'race' }, 8));
  assert.deepEqual(rules.actors(s).sort(), ['a', 'b', 'c']);
  let now = s.roundEndAt - 55000;
  for (let b = 0; b < RACK; b++) {
    const t = GOOD(SPOTS[Math.floor(b / 5)].d);
    for (const p of ['a', 'b']) s = rules.apply(s, p, shot(t.angle, t.power), { now: now += 100 });
  }
  assert.deepEqual(s.sheet.a, s.sheet.b);
  assert.equal(s.totals.a, s.totals.b);
  assert.equal(rules.validate(s, 'a', shot(50, 0.5)), 'rack-done');
  assert.deepEqual(rules.actors(s), ['c']);
  assert.equal(s.phase, 'shoot');
  s = rules.onDeadline(s, ctx(s.roundEndAt));
  assert.equal(s.phase, 'between');
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  const r = rules.result(s);
  assert.deepEqual(r.winners.sort(), ['a', 'b']);
  assert.equal(r.draw, true);
  assert.equal(r.scores.c, 0);
});

test('two rounds in race mode, and a solo game', () => {
  let s = start(newGame(['a', 'b'], { mode: 'race', rounds: 2, roundSeconds: 45 }));
  s = rules.onDeadline(s, ctx(s.roundEndAt));
  assert.equal(s.next.round, 1);
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.round, 1);
  assert.equal(s.phase, 'shoot');
  s = rules.apply(s, 'a', shot(GOOD(5).angle, GOOD(5).power), ctx(s.roundEndAt - 40000));
  assert.equal(s.sheet.a[1][0] >= 0, true);
  s = rules.onDeadline(s, ctx(s.roundEndAt));
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.phase, 'over');
  // solo
  let o = start(newGame(['solo']));
  assert.deepEqual(rules.actors(o), ['solo']);
  o = rules.onDeadline(o, ctx(o.roundEndAt));
  o = rules.onDeadline(o, ctx(o.deadlineAt));
  assert.deepEqual(rules.result(o).winners, ['solo']);
});

test('timeouts: standing still takes a hurried shot; the deadline is the earlier of idle and clock', () => {
  let s = start(newGame(['a', 'b']));
  const t = s.roundEndAt - 60000;
  assert.equal(rules.deadline(s), t + IDLE_MS);
  s = rules.onDeadline(s, ctx(t + IDLE_MS, 4));
  assert.equal(s.racks.a.ball, 1);
  assert.equal(s.shots[0].auto, true);
  assert.equal(rules.deadline(s), t + 2 * IDLE_MS);
  // determinism of the auto shot
  const s1 = rules.onDeadline(s, ctx(t + 2 * IDLE_MS, 9));
  const s2 = rules.onDeadline(s, ctx(t + 2 * IDLE_MS, 9));
  assert.deepEqual(s1, s2);
  // race: each player has their own idle timer
  let r = start(newGame(['a', 'b'], { mode: 'race' }));
  const r0 = r.roundEndAt - 60000;
  r = rules.apply(r, 'a', shot(50, 0.5), { now: r0 + 3000 });
  r = rules.onDeadline(r, ctx(r0 + IDLE_MS));
  assert.equal(r.racks.a.ball, 1);
  assert.equal(r.racks.b.ball, 1);
  assert.equal(r.shots[r.shots.length - 1].by, 'b');
  assert.equal(rules.deadline(r), r0 + 3000 + IDLE_MS);
});

test('apply never mutates the state it gets', () => {
  const s = start(newGame());
  const frozen = JSON.stringify(s);
  rules.apply(s, 'a', shot(50, 0.5), ctx(T0 + 5000));
  rules.onDeadline(s, ctx(s.roundEndAt));
  rules.removePlayer(s, 'a', ctx(T0 + 5000));
  assert.equal(JSON.stringify(s), frozen);
});

test('leaving: the shooter leaves mid-rack, the next one shoots; last one standing wins', () => {
  let s = start(newGame(['a', 'b', 'c']));
  s = rules.removePlayer(s, 'a', ctx(T0 + 5000));
  assert.equal(s.phase, 'between');
  assert.equal(s.next.shooter, 'b');
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.deepEqual(rules.actors(s), ['b']);
  assert.equal(rules.validate(s, 'a', shot(50, 0.5)), 'not-a-player');
  s = rules.removePlayer(s, 'c', ctx(T0 + 9000));
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b']);
  // leaving while waiting to shoot next
  let w = start(newGame(['a', 'b', 'c']));
  w = rules.onDeadline(w, ctx(w.roundEndAt));
  assert.equal(w.next.shooter, 'b');
  w = rules.removePlayer(w, 'b', ctx(w.deadlineAt - 10));
  assert.equal(w.next.shooter, 'c');
  // race: one leaves, the others keep shooting
  let r = start(newGame(['a', 'b', 'c'], { mode: 'race' }));
  r = rules.removePlayer(r, 'c', ctx(T0 + 5000));
  assert.deepEqual(rules.actors(r).sort(), ['a', 'b']);
  // a solo player leaving ends the game with no winner
  let o = start(newGame(['solo']));
  o = rules.removePlayer(o, 'solo', ctx(T0 + 5000));
  assert.equal(o.phase, 'over');
  assert.deepEqual(rules.result(o).winners, []);
  // removing twice or a stranger changes nothing
  assert.equal(rules.removePlayer(o, 'solo', ctx(T0)), o);
});

test('bot: legal moves from its own view only, quick, and better at hard', () => {
  let s = start(newGame(['bot', 'b'], {}, 12));
  const v = rules.view(s, 'bot');
  for (const lvl of ['easy', 'medium', 'hard']) {
    const t0 = performance.now();
    const out = botMove(v, 'bot', lvl, mulberry32(3));
    assert.ok(performance.now() - t0 < 100);
    assert.equal(rules.validate(s, 'bot', out.move), null);
    assert.ok(out.thinkMs >= 400 && out.thinkMs <= 2500);
  }
  assert.equal(botMove(rules.view(s, 'b'), 'b', 'hard', mulberry32(1)), null);
  assert.equal(botMove(rules.view(newGame(), 'a'), 'a', 'hard', mulberry32(1)), null);
  searchShot(6.3); // warm up the JIT once
  const t1 = performance.now();
  const q = searchShot(6.1);
  assert.ok(performance.now() - t1 < 100, 'fallback search is fast');
  assert.ok(simulate(6.1, q.angle, q.power).made);
  // make rates over many shots
  const rate = (lvl) => {
    const r = mulberry32(77);
    let m = 0;
    for (let i = 0; i < 500; i++) {
      const ball = i % RACK;
      const d = SPOTS[Math.floor(ball / 5)].d;
      const mv = botAim(d, lvl, r);
      if (resolveShot(d, mv.angle, mv.power, shake(i * 13 + 1, 0, ball), false).made) m++;
    }
    return m / 500;
  };
  const e = rate('easy'), h = rate('hard');
  assert.ok(h > 0.55 && h > e + 0.3, `hard ${h} easy ${e}`);
});

test('a bot-only game plays to the end in both modes', () => {
  for (const mode of ['turns', 'race']) {
    let s = newGame(['x', 'y', 'z'], { mode });
    const r = mulberry32(5);
    let now = T0;
    for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
      const acts = rules.actors(s);
      if (!acts.length) { now = Math.max(now, rules.deadline(s)); s = rules.onDeadline(s, ctx(now, i)); continue; }
      for (const p of acts) {
        const out = botMove(rules.view(s, p), p, 'medium', r);
        now += 300;
        if (now >= s.roundEndAt) break;
        s = rules.apply(s, p, out.move, { now });
      }
      if (now >= s.roundEndAt && s.phase === 'shoot') s = rules.onDeadline(s, ctx(s.roundEndAt));
    }
    assert.equal(s.phase, 'over', mode);
    const res = rules.result(s);
    assert.ok(res.winners.length >= 1);
    for (const p of ['x', 'y', 'z']) assert.equal(res.scores[p], s.sheet[p][0].reduce((a, b) => a + Math.max(0, b), 0));
  }
});
