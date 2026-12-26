import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { makeQuestion, LEVEL_BOUNDS, REVEAL_MS } from './index.js';
import { botMove, solve, POLICY } from './bot.js';
import { rngFrom, report, TARGETS } from '../../tools/train-math.mjs';

const T0 = 1_000_000;
const mk = (players = ['a', 'b'], options = {}, seed = 1) =>
  rules.setup({ players, options, rng: rngFrom(seed), now: T0 });
const ctx = (now = T0 + 1000, seed = 2) => ({ rng: rngFrom(seed), now });
const ans = (s) => s.q.answer;
const play = (s, id, answer, now = T0 + 1000) => {
  const err = rules.validate(s, id, { answer });
  assert.equal(err, null, `move rejected: ${err}`);
  return rules.apply(s, id, { answer }, ctx(now));
};

test('questions: whole-number answers within level bounds over many seeds', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const [lo, hi] = LEVEL_BOUNDS[level];
    const kinds = new Set();
    for (let seed = 1; seed <= 5000; seed++) {
      const q = makeQuestion(level, rngFrom(seed * 31 + level.length));
      kinds.add(q.kind);
      assert.ok(Number.isSafeInteger(q.answer), `${level} ${q.expr.join(' ')} = ${q.answer}`);
      assert.ok(q.answer >= lo && q.answer <= hi, `${level} out of bounds ${q.expr.join(' ')} = ${q.answer}`);
      for (const t of q.expr) if (typeof t === 'number') {
        assert.ok(Number.isSafeInteger(t) && t >= 0);
        if (level !== 'hard') assert.ok(t <= hi, `${level} operand ${t}`);
      }
      if (level === 'medium' && q.kind === 'div') assert.equal(q.expr[0] % q.expr[2], 0);
    }
    if (level === 'easy') assert.deepEqual([...kinds].sort(), ['add', 'sub']);
    if (level === 'medium') assert.deepEqual([...kinds].sort(), ['add', 'div', 'mul', 'sub']);
    if (level === 'hard') assert.ok(kinds.has('pct') && kinds.has('square') && kinds.size >= 7);
  }
});

test('bot solver gets every generated question right when it never slips', () => {
  const perfect = { base: POLICY.base, difficulty: { hard: { speed: 0, err: -50 } } };
  for (const level of ['easy', 'medium', 'hard']) {
    for (let seed = 1; seed <= 3000; seed++) {
      const q = makeQuestion(level, rngFrom(seed));
      assert.equal(solve(q.expr), q.answer, q.expr.join(' '));
      const view = { phase: 'question', q: { expr: q.expr }, timeLimit: 15 };
      const { move, thinkMs } = botMove(view, 'bot', 'hard', rngFrom(seed + 9), perfect);
      assert.equal(move.answer, q.answer);
      assert.ok(thinkMs >= 700 && thinkMs <= 14600);
    }
  }
  assert.equal(solve(['(', 3, '+']), null);
  assert.equal(solve('7 + 1'), null);
});

test('options: defaults and unknown values fall back', () => {
  const s = mk();
  assert.deepEqual(s.options, { questions: 10, level: 'medium', time: 15 });
  const s2 = mk(['a', 'b'], { questions: 999, level: 'x', time: 5 });
  assert.deepEqual(s2.options, { questions: 10, level: 'medium', time: 15 });
  const s3 = mk(['a', 'b'], { questions: 5, level: 'hard', time: 20 });
  assert.equal(s3.endsAt - s3.startedAt, 20000);
});

test('scoring: first 3, later 1, wrong -1 lockout, floor 0', () => {
  let s = mk(['a', 'b', 'c', 'd'], {}, 5);
  s = play(s, 'c', ans(s) + 1); // wrong at score 0 stays 0
  assert.equal(s.scores.c, 0);
  assert.equal(s.subs.c.points, 0);
  assert.equal(rules.validate(s, 'c', { answer: ans(s) }), 'already-answered');
  s = play(s, 'b', ans(s), T0 + 2000);
  s = play(s, 'a', ans(s), T0 + 3000);
  assert.equal(s.scores.b, 3);
  assert.equal(s.scores.a, 1);
  assert.equal(s.phase, 'question');
  assert.deepEqual(rules.actors(s), ['d']);
  s = play(s, 'd', ans(s) + 2, T0 + 4000);
  assert.equal(s.phase, 'reveal');
  assert.equal(s.endsAt, T0 + 4000 + REVEAL_MS);
  assert.equal(s.streaks.b, 1);
  // next round: b answers wrong with a positive score -> -1
  s = rules.onDeadline(s, ctx(s.endsAt));
  assert.equal(s.phase, 'question');
  s = play(s, 'b', ans(s) + 1);
  assert.equal(s.scores.b, 2);
  assert.equal(s.subs.b.points, -1);
  assert.equal(s.subs.b.status, 'wrong');
});

test('view hides the answer and others\' values until reveal', () => {
  let s = mk(['a', 'b', 'c'], {}, 11);
  const secret = ans(s) + 777; // a wrong value that won't collide with anything in the view
  s = play(s, 'a', secret);
  s = play(s, 'b', ans(s));
  const vc = rules.view(s, 'c');
  const json = JSON.stringify(vc);
  assert.ok(!json.includes('"answer"'), 'no answer field before reveal');
  assert.ok(!json.includes(String(secret)), 'no other player value before reveal');
  assert.equal(vc.reveal, null);
  assert.equal(vc.mine, null);
  assert.equal(vc.status.a, 'locked');
  assert.equal(vc.status.b, 'first');
  assert.equal(vc.status.c, 'thinking');
  assert.ok(!JSON.stringify(rules.view(s, null)).includes(String(secret)));
  // a sees only their own value
  const va = rules.view(s, 'a');
  assert.equal(va.mine.value, secret);
  assert.ok(!JSON.stringify({ ...va, mine: null }).includes(String(secret)));
  // reveal shows everything
  s = rules.onDeadline(s, ctx(s.endsAt));
  const vr = rules.view(s, 'c');
  assert.equal(vr.phase, 'reveal');
  assert.equal(vr.reveal.answer, ans(s));
  assert.equal(vr.reveal.results.a.value, secret);
  assert.equal(vr.reveal.firstId, 'b');
  assert.equal(vr.status.c, 'missed');
  // the next question's view does not carry the reveal over
  s = rules.onDeadline(s, ctx(s.endsAt));
  const vn = rules.view(s, 'c');
  assert.equal(vn.reveal, null);
  assert.ok(!JSON.stringify(vn).includes('"answer"'));
});

test('round flow by deadlines to the end; highest score wins', () => {
  let s = mk(['a', 'b'], { questions: 5 }, 3);
  for (let r = 0; r < 5; r++) {
    assert.equal(s.round, r);
    assert.equal(rules.deadline(s), s.startedAt + 15000);
    if (r % 2 === 0) s = play(s, 'a', ans(s), s.startedAt + 500);
    s = rules.onDeadline(s, ctx(rules.deadline(s)));
    assert.equal(s.phase, 'reveal');
    s = rules.onDeadline(s, ctx(rules.deadline(s)));
  }
  assert.equal(s.phase, 'over');
  assert.equal(rules.deadline(s), null);
  assert.deepEqual(rules.result(s), { winners: ['a'], draw: false, scores: { a: 9, b: 0 } });
  assert.equal(rules.validate(s, 'a', { answer: 1 }), 'game-over');
});

test('tied leaders is a draw', () => {
  let s = mk(['a', 'b'], { questions: 10 }, 4);
  for (let r = 0; r < 10; r++) {
    const first = r % 2 ? 'a' : 'b';
    s = play(s, first, ans(s), s.startedAt + 100);
    s = play(s, first === 'a' ? 'b' : 'a', ans(s), s.startedAt + 200);
    s = rules.onDeadline(s, ctx(rules.deadline(s)));
  }
  const r = rules.result(s);
  assert.equal(r.draw, true);
  assert.deepEqual(r.winners.sort(), ['a', 'b']);
  assert.equal(r.scores.a, r.scores.b);
});

test('removePlayer: continues with 2+, last one wins, can end a round', () => {
  let s = mk(['a', 'b', 'c'], {}, 8);
  s = play(s, 'a', ans(s));
  s = play(s, 'b', ans(s));
  s = rules.removePlayer(s, 'c', ctx());
  assert.equal(s.phase, 'reveal', 'everyone left has answered');
  assert.equal(rules.validate(s, 'c', { answer: 1 }), 'not-in-game');
  assert.equal(rules.view(s, 'a').status.c, 'left');
  s = rules.removePlayer(s, 'a', ctx());
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b']);
  assert.equal(rules.result(s).draw, false);
  assert.equal(rules.removePlayer(s, 'b', ctx()), s);
});

test('hostile input is rejected', () => {
  const s = mk();
  const bad = [null, undefined, 5, 'x', [], [1], {}, { answer: '5' }, { answer: 1.5 }, { answer: NaN },
    { answer: Infinity }, { answer: 1e12 }, { answer: -100000 }, { answer: 2 ** 60 }, { answer: true },
    { answer: 3, extra: 1 }, { answer: { valueOf: () => 3 } }];
  for (const m of bad) assert.notEqual(rules.validate(s, 'a', m), null, JSON.stringify(m));
  assert.equal(rules.validate(s, 'zz', { answer: 1 }), 'not-in-game');
  assert.equal(rules.validate(s, 'a', { answer: -5 }), null);
  const s2 = rules.onDeadline(s, ctx(s.endsAt));
  assert.equal(rules.validate(s2, 'a', { answer: 1 }), 'round-closed');
});

test('purity: no mutation, JSON round-trip, deterministic', () => {
  const s = mk(['a', 'b'], {}, 9);
  const frozen = JSON.stringify(s);
  const s2 = rules.apply(s, 'a', { answer: ans(s) }, ctx());
  rules.view(s2, 'a');
  rules.onDeadline(s2, ctx(s2.endsAt));
  rules.removePlayer(s2, 'b', ctx());
  assert.equal(JSON.stringify(s), frozen);
  assert.deepEqual(JSON.parse(JSON.stringify(s2)), s2);
  assert.deepEqual(mk(['a', 'b'], {}, 9), s);
});

test('bot plays legal moves from its own view', () => {
  for (const d of ['easy', 'medium', 'hard']) {
    let s = mk(['bot', 'h'], { level: 'hard', time: 10 }, 12);
    const v = rules.view(s, 'bot');
    const { move, thinkMs } = botMove(v, 'bot', d, rngFrom(1));
    assert.equal(rules.validate(s, 'bot', move), null);
    assert.ok(thinkMs <= 9600 && thinkMs >= 700);
  }
});

test('trained bots land near their target win rates', () => {
  const r = report(POLICY, 1500);
  for (const d of ['easy', 'medium', 'hard']) {
    assert.ok(Math.abs(r[d] - TARGETS[d]) < 0.06, `${d}: ${r[d]} vs ${TARGETS[d]}`);
  }
  assert.ok(r.easy < r.medium && r.medium < r.hard);
  assert.ok(JSON.stringify(POLICY).length < 60_000);
});

test('no question repeats within a match', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    let x = seed;
    const rng = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    let s = rules.setup({ players: ['a', 'b'], options: { level: 'easy', questions: 15 }, rng, now: 0 });
    const asked = [];
    let now = 0;
    while (s.phase !== 'over') {
      if (s.phase === 'question') asked.push(s.q.expr.join(' '));
      now = rules.deadline(s);
      s = rules.onDeadline(s, { rng, now });
    }
    assert.equal(new Set(asked).size, asked.length, `seed ${seed}`);
  }
});

test('math: a rematch in the same room repeats no question', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const rng = rngFrom(9);
    let previous = null;
    for (let m = 0; m < 6; m += 1) {
      let s = rules.setup({ players: ['a', 'b'], options: { level, questions: 15 }, rng, now: 0, previous });
      while (s.phase !== 'over') s = rules.onDeadline(s, { rng, now: s.endsAt });
      assert.equal(s.seen.length, 15);
      assert.ok(s.past.length <= 3);
      if (previous) assert.deepEqual(s.seen.filter((k) => previous.seen.includes(k)), []);
      previous = JSON.parse(JSON.stringify(s));
    }
  }
});
