// node --test games/darts/
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, {
  segmentAt, segmentCentre, checkout, NUMBERS, VISIT_MS, LEG_MS, MAX_VISITS, HAND_SIGMA,
  R_BULL, R_OUTER_BULL, R_TREBLE_IN, R_TREBLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT,
} from './index.js';
import { botMove } from './bot.js';
import { mulberry32, playGame, match } from '../../tools/train-darts.mjs';

const T0 = 1_000_000;
// rng that makes both scatter gaussians exactly zero (cos(2*pi*0.25) = 0), then repeats
const still = () => { const v = [0.5, 0.25]; let i = 0; return () => v[i++ % 2]; };
const ctx = (now = T0 + 1) => ({ rng: still(), now });
const at = (label) => {
  if (label === 'BULL') return { x: 0, y: 0 };
  if (label === '25') return segmentCentre(25, 'outer');
  if (label === 'MISS') return { x: 0, y: 200 };
  const ring = label[0] === 'T' ? 'treble' : label[0] === 'D' ? 'double' : 'inner';
  const n = Number(ring === 'inner' ? label : label.slice(1));
  return segmentCentre(n, ring);
};
const t = (label) => ({ type: 'throw', ...at(label) });
const newGame = (opts = {}, players = ['a', 'b']) => rules.setup({ players, options: opts, rng: mulberry32(1), now: T0 });
// throw a dart with no scatter, then run any pauses until someone may throw again
function throwAs(s, label, { settle = true } = {}) {
  s = rules.apply(s, s.turn, t(label), ctx(s.deadlineAt - 5));
  while (settle && s.phase !== 'aim' && s.phase !== 'over') s = rules.onDeadline(s, ctx(s.deadlineAt));
  return s;
}
const setRem = (s, id, v) => ({ ...s, remaining: { ...s.remaining, [id]: v }, visitStart: s.turn === id ? v : s.visitStart });

test('segment geometry: every number, ring and boundary', () => {
  assert.equal(segmentAt(0, 0).score, 50);
  assert.equal(segmentAt(0, R_BULL - 0.01).score, 50);
  assert.equal(segmentAt(0, R_BULL).score, 25);
  assert.equal(segmentAt(R_OUTER_BULL - 0.01, 0).score, 25);
  assert.equal(segmentAt(0, R_OUTER_BULL).label, '20');
  assert.equal(segmentAt(0, R_TREBLE_IN - 0.01).label, '20');
  assert.equal(segmentAt(0, R_TREBLE_IN).label, 'T20');
  assert.equal(segmentAt(0, R_TREBLE_OUT - 0.01).label, 'T20');
  assert.equal(segmentAt(0, R_TREBLE_OUT).label, '20');
  assert.equal(segmentAt(0, R_DOUBLE_IN).label, 'D20');
  assert.equal(segmentAt(0, R_DOUBLE_OUT - 0.01).label, 'D20');
  assert.equal(segmentAt(0, R_DOUBLE_OUT).score, 0);
  assert.equal(segmentAt(500, 500).ring, 'miss');
  assert.equal(segmentAt(NaN, 0).ring, 'miss');
  assert.ok(segmentAt(0, 0).double && segmentAt(0, 165).double && !segmentAt(0, 12).double);
  // clockwise order from the top, at each segment's centre, in all four rings
  NUMBERS.forEach((n, i) => {
    const a = (i * 18 * Math.PI) / 180;
    for (const [r, mult] of [[50, 1], [103, 3], [130, 1], [166, 2]]) {
      const s = segmentAt(r * Math.sin(a), r * Math.cos(a));
      assert.equal(s.num, n);
      assert.equal(s.score, n * mult);
    }
  });
  // sector edges: 9 degrees either side of 20
  const r = 60, e = (9 * Math.PI) / 180;
  assert.equal(segmentAt(r * Math.sin(e - 1e-6), r * Math.cos(e - 1e-6)).num, 20);
  assert.equal(segmentAt(r * Math.sin(e + 1e-6), r * Math.cos(e + 1e-6)).num, 1);
  assert.equal(segmentAt(r * Math.sin(-e - 1e-6), r * Math.cos(-e - 1e-6)).num, 5);
  // 3 o'clock is 6, 6 o'clock is 3, 9 o'clock is 11
  assert.equal(segmentAt(60, 0).num, 6);
  assert.equal(segmentAt(0, -60).num, 3);
  assert.equal(segmentAt(-60, 0).num, 11);
});

test('setup: options, defaults, clamping, player counts', () => {
  const s = newGame();
  assert.deepEqual([s.mode, s.legs, s.legsToWin, s.throwMs, s.hand], ['501', 1, 1, 15000, 'normal']);
  assert.equal(s.remaining.a, 501);
  assert.equal(s.turn, 'a');
  assert.equal(s.dartsLeft, 3);
  assert.deepEqual(rules.actors(s), ['a']);
  const s2 = newGame({ mode: 301, legs: 3, throwSeconds: 10, hand: 'shaky' });
  assert.deepEqual([s2.mode, s2.legsToWin, s2.throwMs, s2.hand, s2.remaining.b], ['301', 2, 10000, 'shaky', 301]);
  const s3 = newGame({ mode: '701', legs: 5, throwSeconds: 1, hand: 'drunk' });
  assert.deepEqual([s3.mode, s3.legs, s3.throwMs, s3.hand], ['501', 1, 15000, 'normal']);
  assert.ok(newGame({}, ['solo']));
  assert.throws(() => newGame({}, []));
  assert.throws(() => newGame({}, ['a', 'a']));
  assert.throws(() => newGame({}, ['a', 'b', 'c', 'd', 'e']));
});

test('throws are deterministic and scatter follows the hand option', () => {
  const s = newGame();
  const m = { type: 'throw', x: 0, y: 103 };
  const x = rules.apply(s, 'a', m, { rng: mulberry32(9), now: T0 + 1 });
  const y = rules.apply(s, 'a', m, { rng: mulberry32(9), now: T0 + 1 });
  assert.deepEqual(x, y);
  assert.notDeepEqual(rules.apply(s, 'a', m, { rng: mulberry32(10), now: T0 + 1 }).lastThrow, x.lastThrow);
  // average miss distance grows with the hand option
  const spread = (hand) => {
    const g = newGame({ hand });
    const r = mulberry32(3);
    let sum = 0;
    for (let i = 0; i < 400; i++) { const o = rules.apply(g, 'a', { type: 'throw', x: 0, y: 0 }, { rng: r, now: T0 }); sum += Math.hypot(o.lastThrow.x, o.lastThrow.y); }
    return sum / 400;
  };
  const st = spread('steady'), no = spread('normal'), sh = spread('shaky');
  assert.ok(st < no && no < sh, `${st} ${no} ${sh}`);
  assert.ok(Math.abs(no - HAND_SIGMA.normal * 1.2533) < 1.2, `${no}`);
  // input is never mutated
  const frozen = JSON.parse(JSON.stringify(s));
  rules.apply(s, 'a', m, ctx());
  assert.deepEqual(s, frozen);
});

test('validate: bad input, wrong turn, wrong phase', () => {
  const s = newGame();
  assert.equal(rules.validate(s, 'b', t('T20')), 'not-your-turn');
  assert.equal(rules.validate(s, 'z', t('T20')), 'not-a-player');
  for (const bad of [null, 5, 'x', [], {}, { type: 'throw', x: 0 }, { type: 'shoot', x: 0, y: 0 }, { type: 'throw', x: 0, y: 0, z: 1 }]) {
    assert.equal(rules.validate(s, 'a', bad), 'bad-move', JSON.stringify(bad));
  }
  for (const bad of [{ type: 'throw', x: '0', y: 0 }, { type: 'throw', x: NaN, y: 0 }, { type: 'throw', x: 0, y: Infinity }, { type: 'throw', x: 0, y: 999 }]) {
    assert.equal(rules.validate(s, 'a', bad), 'bad-aim');
  }
  assert.throws(() => rules.apply(s, 'b', t('T20'), ctx()));
  let v = throwAs(throwAs(s, 'T20'), 'T20');
  v = rules.apply(v, 'a', t('T20'), ctx(v.deadlineAt - 1));
  assert.equal(v.phase, 'visit');
  assert.equal(rules.validate(v, 'a', t('T20')), 'not-aiming');
  assert.deepEqual(rules.actors(v), []);
});

test('x01 scoring, visits and turn order', () => {
  let s = newGame({}, ['a', 'b', 'c']);
  s = throwAs(s, 'T20'); s = throwAs(s, 'T19');
  assert.equal(s.turn, 'a');
  assert.equal(s.remaining.a, 501 - 117);
  s = throwAs(s, '25');
  assert.equal(s.turn, 'b');
  assert.equal(s.remaining.a, 501 - 142);
  assert.deepEqual(s.history.a[0], { total: 142, bust: false, darts: ['T20', 'T19', '25'] });
  assert.deepEqual(s.visit, []);
  for (let i = 0; i < 3; i++) s = throwAs(s, 'MISS');
  assert.equal(s.turn, 'c');
  for (let i = 0; i < 3; i++) s = throwAs(s, '1');
  assert.equal(s.turn, 'a');
  assert.equal(s.remaining.c, 498);
  assert.equal(rules.view(s, 'a').checkout, null);
});

test('bust: below zero, left on 1, zero without a double; visit reverts', () => {
  let s = setRem(newGame(), 'a', 40);
  s = throwAs(s, '20', { settle: false });
  assert.equal(s.remaining.a, 20);
  s = throwAs(s, 'T20', { settle: false }); // below zero
  assert.equal(s.lastThrow.bust, true);
  assert.equal(s.remaining.a, 40);
  assert.equal(s.phase, 'visit');
  assert.equal(s.history.a.at(-1).bust, true);
  assert.equal(s.history.a.at(-1).total, 0);
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.turn, 'b');

  let u = setRem(newGame(), 'a', 21);
  u = throwAs(u, '20', { settle: false }); // leaves 1
  assert.equal(u.lastThrow.bust, true);
  assert.equal(u.remaining.a, 21);

  let w = setRem(newGame(), 'a', 20);
  w = throwAs(w, '20', { settle: false }); // zero on a single
  assert.equal(w.lastThrow.bust, true);
  assert.equal(w.remaining.a, 20);

  let z = setRem(newGame(), 'a', 50);
  z = throwAs(z, '25', { settle: false }); // outer bull is not a double: 25 left, fine
  assert.equal(z.remaining.a, 25);
  z = throwAs(z, '25', { settle: false }); // zero on 25: bust
  assert.equal(z.lastThrow.bust, true);
  assert.equal(z.remaining.a, 50);
});

test('double-out finish, bull finish, 301 and legs', () => {
  let s = setRem(newGame({ mode: '301', legs: 3 }), 'a', 50);
  assert.equal(s.visitStart, 50);
  assert.deepEqual(rules.view(s, 'a').checkout, ['BULL']);
  s = throwAs(s, 'BULL', { settle: false });
  assert.equal(s.lastThrow.out, true);
  assert.equal(s.remaining.a, 0);
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.phase, 'legover');
  assert.equal(s.legsWon.a, 1);
  assert.deepEqual(s.legWinners, ['a']);
  assert.equal(rules.result(s), null);
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.leg, 2);
  assert.equal(s.turn, 'b'); // first thrower rotates
  assert.equal(s.remaining.a, 301);
  s = setRem(s, 'b', 32);
  s = throwAs(s, 'D16', { settle: false });
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.leg, 3);
  assert.equal(s.turn, 'a');
  s = setRem(s, 'a', 40);
  s = throwAs(s, 'D20', { settle: false });
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s), { winners: ['a'], draw: false, scores: { a: 2, b: 1 } });
  assert.equal(rules.deadline(s), null);
  assert.equal(rules.validate(s, 'a', t('T20')), 'game-over');
});

test('Around the Clock: in order, any ring counts, bull to finish', () => {
  let s = newGame({ mode: 'clock' });
  assert.equal(s.target.a, 1);
  s = throwAs(s, 'D1', { settle: false });
  assert.equal(s.target.a, 2);
  assert.equal(s.lastThrow.hit, true);
  s = throwAs(s, '3', { settle: false }); // wrong number
  assert.equal(s.target.a, 2);
  s = throwAs(s, 'T2', { settle: false });
  assert.equal(s.target.a, 3);
  assert.equal(s.phase, 'visit');
  s = { ...s, target: { ...s.target, b: 20 }, phase: 'aim', turn: 'b', dartsLeft: 3, visit: [], deadlineAt: T0 + 50 };
  s = throwAs(s, 'BULL', { settle: false }); // bull before 20: no
  assert.equal(s.target.b, 20);
  s = throwAs(s, '20', { settle: false });
  assert.equal(s.target.b, 21);
  assert.equal(rules.view(s, 'b').checkout, null);
  s = throwAs(s, '25', { settle: false });
  assert.equal(s.target.b, 22);
  s = rules.onDeadline(s, ctx(s.deadlineAt));
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b']);
});

test('checkout suggestions', () => {
  assert.deepEqual(checkout(170), ['T20', 'T20', 'BULL']);
  assert.deepEqual(checkout(100), ['T20', 'D20']);
  assert.deepEqual(checkout(40), ['D20']);
  assert.deepEqual(checkout(2), ['D1']);
  assert.deepEqual(checkout(50), ['BULL']);
  assert.deepEqual(checkout(158), ['T20', 'T20', 'D19']);
  for (const n of [169, 168, 166, 165, 163, 162, 159, 171, 1, 0, -4, 501]) assert.equal(checkout(n), null, String(n));
  assert.equal(checkout(100, 1), null);
  assert.equal(checkout(61, 1), null);
  assert.deepEqual(checkout(61, 2), ['T7', 'D20']);
  // every suggestion really finishes on a double within the darts left
  const val = (l) => (l === 'BULL' ? 50 : l === '25' ? 25 : l[0] === 'T' ? 3 * +l.slice(1) : l[0] === 'D' ? 2 * +l.slice(1) : +l);
  for (let n = 2; n <= 170; n++) for (let d = 1; d <= 3; d++) {
    const c = checkout(n, d);
    if (!c) continue;
    assert.ok(c.length <= d);
    assert.equal(c.reduce((a, l) => a + val(l), 0), n);
    assert.ok(c.at(-1) === 'BULL' || c.at(-1)[0] === 'D');
    const st = segmentAt(at(c.at(-1)).x, at(c.at(-1)).y);
    assert.ok(st.double);
  }
});

test('timeout throws a hurried dart; pauses run on deadlines', () => {
  let s = newGame();
  assert.equal(rules.deadline(s), T0 + 15000);
  s = rules.onDeadline(s, { rng: mulberry32(4), now: T0 + 15000 });
  assert.equal(s.lastThrow.auto, true);
  assert.deepEqual(s.lastThrow.aim, { x: 0, y: 0 });
  assert.equal(s.dartsLeft, 2);
  assert.equal(s.deadlineAt, T0 + 30000);
  s = rules.onDeadline(s, { rng: mulberry32(5), now: s.deadlineAt });
  s = rules.onDeadline(s, { rng: mulberry32(6), now: s.deadlineAt });
  if (s.phase === 'visit') {
    assert.equal(rules.deadline(s) - s.deadlineAt, 0);
    s = rules.onDeadline(s, ctx(s.deadlineAt));
  }
  assert.equal(s.turn, 'b');
  assert.ok(VISIT_MS > 0 && LEG_MS > 0);
});

test('leaving: the rest play on, the last one wins, solo leaving ends it', () => {
  let s = newGame({}, ['a', 'b', 'c']);
  s = throwAs(s, 'T20', { settle: false });
  s = rules.removePlayer(s, 'a', { now: T0 + 2 });
  assert.equal(s.turn, 'b');
  assert.equal(s.remaining.a, 501);
  assert.equal(s.phase, 'aim');
  s = rules.removePlayer(s, 'c', { now: T0 + 3 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b']);
  assert.equal(rules.removePlayer(s, 'b', { now: T0 }), s);
  let solo = newGame({}, ['p']);
  solo = rules.removePlayer(solo, 'p', { now: T0 });
  assert.equal(solo.phase, 'over');
  assert.deepEqual(rules.result(solo).winners, []);
  // leaving while not on turn keeps the turn
  let k = newGame({}, ['a', 'b', 'c']);
  k = rules.removePlayer(k, 'c', { now: T0 });
  assert.equal(k.turn, 'a');
  assert.equal(k.phase, 'aim');
});

test('solo practice: finish every leg, score is darts used', () => {
  let s = newGame({ legs: 3 }, ['p']);
  for (let leg = 0; leg < 3; leg++) {
    s = setRem(s, 'p', 40);
    s = throwAs(s, 'D20', { settle: false });
    s = rules.onDeadline(s, ctx(s.deadlineAt));
    if (leg < 2) { assert.equal(s.phase, 'legover'); s = rules.onDeadline(s, ctx(s.deadlineAt)); }
  }
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s), { winners: ['p'], draw: false, scores: { p: 3 } });
});

test('visit cap decides a stuck leg on position', () => {
  let s = newGame();
  s = { ...s, visits: { a: MAX_VISITS - 1, b: MAX_VISITS - 1 }, remaining: { a: 101, b: 77 }, visitStart: 101 };
  for (let i = 0; i < 6; i++) s = throwAs(s, 'MISS');
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b']);
});

test('view has everything the board needs and nothing more', () => {
  const s = newGame({}, ['a', 'b']);
  const v = rules.view(s, 'b');
  assert.deepEqual(v, rules.view(s, null));
  assert.equal(v.sigma, HAND_SIGMA.normal);
  assert.equal(JSON.stringify(v), JSON.stringify(JSON.parse(JSON.stringify(v))));
  const v2 = rules.view(setRem(s, 'a', 100), 'a');
  assert.deepEqual(v2.checkout, ['T20', 'D20']);
});

test('bots: legal, fast, uses only the view; full games end', () => {
  for (const mode of ['501', '301', 'clock']) {
    for (const lv of ['easy', 'medium', 'hard']) {
      let s = rules.setup({ players: ['x', 'y'], options: { mode }, rng: mulberry32(2), now: T0 });
      const r = mulberry32(8);
      let n = 0, now = T0;
      while (s.phase !== 'over' && n++ < 5000) {
        const ac = rules.actors(s);
        if (!ac.length) { now = s.deadlineAt; s = rules.onDeadline(s, { rng: r, now }); continue; }
        const v = rules.view(s, ac[0]);
        const t0 = performance.now();
        const out = botMove(v, ac[0], lv, r);
        const ms = performance.now() - t0;
        assert.ok(ms < 100, `${mode} ${lv} ${ms} ms`);
        assert.equal(rules.validate(s, ac[0], out.move), null);
        assert.ok(out.thinkMs >= 400 && out.thinkMs <= 2500);
        now += 5;
        s = rules.apply(s, ac[0], out.move, { rng: r, now });
      }
      assert.equal(s.phase, 'over', `${mode} ${lv}`);
    }
  }
  assert.equal(botMove(rules.view(newGame(), 'b'), 'b', 'hard', Math.random), null);
  assert.equal(botMove(null, 'b'), null);
});

test('bot strength: hard beats easy in most games (40-game sample)', () => {
  const lv = (l) => (view, id, r) => botMove(view, id, l, r).move;
  const m = match(lv('hard'), lv('easy'), '501', 40, 11);
  assert.ok(m.rate >= 0.75, JSON.stringify(m));
  const one = playGame({ a: lv('hard') }, { mode: '501' }, 3);
  assert.equal(one.state.phase, 'over');
});

test('bot fast scorer matches the engine segment for segment', async () => {
  const { outcomeKey } = await import('./bot.js');
  const r = mulberry32(42);
  for (let i = 0; i < 20000; i++) {
    const x = (r() - 0.5) * 380, y = (r() - 0.5) * 380;
    const s = segmentAt(x, y);
    const k = s.ring === 'miss' ? 0 : ((s.score * 2 + (s.double ? 1 : 0)) * 26 + s.num) * 2 + (s.num === 25 ? 1 : 0);
    assert.equal(outcomeKey(x, y), k, `${x},${y}`);
  }
});
