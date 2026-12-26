import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { POINTS, CALL_MS, REVEAL_MS } from './index.js';
import { botMove } from './bot.js';

const P = ['a', 'b', 'c', 'd'];
function seeded(seed = 1) {
  let a = seed >>> 0; // mulberry32
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ctx = (seed = 1, now = 1000) => ({ rng: seeded(seed), now });
const start = (opts = {}, seed = 1) => rules.setup({ players: P, options: opts, rng: seeded(seed), now: 0 });
const who = (s, role) => P.find(id => s.roles[id] === role);
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const call = s => rules.apply(s, who(s, 'raja'), { type: 'call' }, ctx());
const guess = (s, target) => rules.apply(s, who(s, 'mantri'), { type: 'guess', target }, ctx());

test('setup: options, defaults, role deal uses ctx rng', () => {
  const s = start();
  assert.equal(s.rounds, 5); assert.equal(s.guessMs, 15000);
  assert.equal(s.phase, 'call'); assert.equal(s.round, 1); assert.equal(s.deadlineAt, CALL_MS);
  assert.deepEqual(Object.values(s.roles).sort(), ['chor', 'mantri', 'raja', 'sipahi']);
  assert.equal(rules.setup({ players: P, options: { rounds: 10, guessSeconds: 30 }, rng: seeded(), now: 0 }).rounds, 10);
  assert.equal(rules.setup({ players: P, options: { rounds: 99, guessSeconds: 'x' }, rng: seeded(), now: 0 }).guessMs, 15000);
  assert.deepEqual(start({}, 7).roles, start({}, 7).roles);
  const seen = new Set();
  for (let i = 1; i < 60; i++) seen.add(JSON.stringify(start({}, i).roles));
  assert.ok(seen.size > 10, 'deals vary with rng');
  // every role lands on every seat over many deals
  const hits = {};
  for (let i = 1; i < 400; i++) { const r = start({}, i * 7919).roles; for (const id of P) hits[id + r[id]] = 1; }
  assert.equal(Object.keys(hits).length, 16);
  assert.throws(() => rules.setup({ players: ['a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
  assert.throws(() => rules.setup({ players: ['a', 'a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
});

test('scoring: correct guess', () => {
  const s = guess(call(start()), who(start(), 'chor'));
  const r = start().roles;
  const id = role => P.find(x => r[x] === role);
  assert.equal(s.phase, 'reveal');
  assert.equal(s.scores[id('raja')], 1000); assert.equal(s.scores[id('mantri')], 800);
  assert.equal(s.scores[id('sipahi')], 500); assert.equal(s.scores[id('chor')], 0);
  assert.equal(s.history[0].correct, true);
});

test('scoring: wrong guess hands 800 to the Chor', () => {
  const s0 = start();
  const s = guess(call(s0), who(s0, 'sipahi'));
  assert.equal(s.scores[who(s0, 'mantri')], 0); assert.equal(s.scores[who(s0, 'chor')], POINTS.mantri);
  assert.equal(s.scores[who(s0, 'sipahi')], 500); assert.equal(s.scores[who(s0, 'raja')], 1000);
  assert.equal(s.guess.correct, false);
});

for (const guesser of ['mantri', 'sipahi']) test(`view hides the two suspects from others in every phase, for every viewer (${guesser} seeks)`, () => {
  const seekRole = guesser;
  for (let seed = 1; seed <= 20; seed++) {
    let s = start({ guesser }, seed);
    const phases = [];
    const check = st => {
      phases.push(st.phase);
      for (const viewer of [...P, null, 'stranger']) {
        const v = JSON.parse(JSON.stringify(rules.view(st, viewer)));
        const open = st.phase === 'reveal' || st.phase === 'over';
        for (const id of P) {
          const role = st.roles[id];
          const allowed = open || id === viewer || role === 'raja' || (role === seekRole && st.phase !== 'call');
          assert.equal(v.roles[id], allowed ? role : null, `${st.phase} viewer ${viewer} seat ${id}`);
        }
        if (!open) {
          // finished rounds are public; everything else about the current deal must not leak
          const json = JSON.stringify({ ...v, history: null, guesser: null }); // guesser is the public room option
          for (const h of v.history) assert.ok(h.round < st.round);
          // the only place a hidden role word may appear is the viewer's own chit
          const hiddenRoles = P.filter(id => id !== viewer && st.roles[id] !== 'raja' && !(st.roles[id] === seekRole && st.phase !== 'call')).map(id => st.roles[id]);
          const mine = P.includes(viewer) ? st.roles[viewer] : null;
          // match the role word as a JSON value (not as a key such as "mantri": null)
          for (const r of hiddenRoles) if (r !== mine) assert.ok(!new RegExp(`"${r}"(?!:)`).test(json), `${r} leaked to ${viewer} in ${st.phase}`);
          assert.equal(v.guess, null);
          if (st.phase === 'call') { assert.equal(v.mantri, null); assert.equal(v.seeker, null); assert.deepEqual(v.suspects, []); }
          if (st.phase === 'guess') assert.equal(v.seeker, who(st, seekRole));
          assert.equal(v.myRole, P.includes(viewer) ? st.roles[viewer] : null);
          // history only holds finished rounds
          assert.equal(v.history.length, st.round - 1);
        }
      }
    };
    while (s.phase !== 'over') { check(s); s = rules.onDeadline(s, ctx(seed + s.round)); }
    check(s);
    for (const p of ['call', 'guess', 'reveal', 'over']) assert.ok(phases.includes(p));
  }
});

test('timeouts: auto call, random auto guess, reveal then next round', () => {
  let s = start({ guessSeconds: 30 });
  s = rules.onDeadline(s, { rng: seeded(3), now: 5000 });
  assert.equal(s.phase, 'guess'); assert.equal(s.deadlineAt, 5000 + 30000); assert.equal(s.calledAuto, true);
  assert.equal(rules.view(s, 'a').mantri, who(s, 'mantri'));
  const targets = new Set();
  for (let i = 1; i < 40; i++) {
    const r = rules.onDeadline(s, { rng: seeded(i), now: 40000 });
    assert.equal(r.phase, 'reveal'); assert.equal(r.guess.auto, true);
    assert.ok(['chor', 'sipahi'].includes(s.roles[r.guess.target]));
    targets.add(r.guess.target);
    assert.equal(r.deadlineAt, 40000 + REVEAL_MS);
  }
  assert.equal(targets.size, 2);
  s = rules.onDeadline(s, ctx());
  const n = rules.onDeadline(s, { rng: seeded(9), now: 90000 });
  assert.equal(n.round, 2); assert.equal(n.phase, 'call'); assert.equal(n.guess, null); assert.equal(n.deadlineAt, 90000 + CALL_MS);
});

test('rounds: game ends after the chosen number of rounds, scores add up', () => {
  for (const rounds of [5, 7, 10]) {
    let s = start({ rounds }, rounds);
    let steps = 0;
    while (s.phase !== 'over') { s = rules.onDeadline(s, ctx(steps++)); assert.ok(steps < 100); }
    assert.equal(s.history.length, rounds);
    assert.equal(rules.deadline(s), null);
    assert.deepEqual(rules.actors(s), []);
    const total = Object.values(s.scores).reduce((x, y) => x + y, 0);
    assert.equal(total, rounds * 2300);
    const res = rules.result(s);
    assert.ok(res);
    assert.deepEqual(res.scores, s.scores);
    assert.equal(rules.validate(s, 'a', { type: 'call' }), 'game-over');
  }
  assert.equal(rules.result(start()), null);
});

test('ties are a draw; a single top score wins', () => {
  const s = { ...start(), phase: 'over', scores: { a: 3000, b: 3000, c: 1000, d: 0 } };
  assert.deepEqual(rules.result(s), { winners: [], draw: true, scores: s.scores });
  assert.deepEqual(rules.view(s, 'a').top, ['a', 'b']);
  const w = { ...s, scores: { a: 3000, b: 2900, c: 1000, d: 0 } };
  assert.deepEqual(rules.result(w), { winners: ['a'], draw: false, scores: w.scores });
});

test('actors follow the phase', () => {
  const s = start();
  assert.deepEqual(rules.actors(s), [who(s, 'raja')]);
  const g = call(s);
  assert.deepEqual(rules.actors(g), [who(s, 'mantri')]);
  assert.deepEqual(rules.actors(guess(g, who(s, 'chor'))), []);
});

test('hostile input is rejected', () => {
  const s = start();
  const raja = who(s, 'raja'), mantri = who(s, 'mantri'), chor = who(s, 'chor'), sipahi = who(s, 'sipahi');
  assert.equal(rules.validate(s, raja, { type: 'call' }), null);
  assert.equal(rules.validate(s, mantri, { type: 'call' }), 'not-your-turn');
  assert.equal(rules.validate(s, mantri, { type: 'guess', target: chor }), 'wrong-phase');
  assert.equal(rules.validate(s, 'zz', { type: 'call' }), 'not-a-player');
  for (const bad of [null, 1, 'call', [], {}, { type: 5 }, { type: 'call', x: 1 }, { type: 'dance' }, { type: 'guess' }, { type: 'guess', target: chor, extra: 1 }, { type: 'guess', x: chor }]) {
    assert.ok(rules.validate(s, raja, bad), JSON.stringify(bad));
  }
  const g = call(s);
  assert.equal(rules.validate(g, raja, { type: 'call' }), 'wrong-phase');
  assert.equal(rules.validate(g, mantri, { type: 'guess', target: chor }), null);
  assert.equal(rules.validate(g, mantri, { type: 'guess', target: sipahi }), null);
  assert.equal(rules.validate(g, sipahi, { type: 'guess', target: chor }), 'not-your-turn');
  assert.equal(rules.validate(g, chor, { type: 'guess', target: sipahi }), 'not-your-turn');
  assert.equal(rules.validate(g, raja, { type: 'guess', target: chor }), 'not-your-turn');
  assert.equal(rules.validate(g, mantri, { type: 'guess', target: mantri }), 'cannot-guess-self');
  assert.equal(rules.validate(g, mantri, { type: 'guess', target: raja }), 'cannot-guess-raja');
  for (const t of ['zz', 3, null, { id: chor }, '__proto__', 'constructor']) {
    assert.equal(rules.validate(g, mantri, { type: 'guess', target: t }), 'bad-target', String(t));
  }
  const r = guess(g, chor);
  assert.equal(rules.validate(r, mantri, { type: 'guess', target: chor }), 'wrong-phase');
});

test('removePlayer: seat kept, score kept, left Mantri guesses at random, game runs to the end', () => {
  let s = start();
  const mantri = who(s, 'mantri');
  // Mantri leaves during the call: the call triggers an immediate random guess.
  const l = rules.removePlayer(s, mantri, ctx());
  assert.deepEqual(l.left, [mantri]);
  assert.equal(rules.validate(l, mantri, { type: 'call' }), 'player-left');
  const afterCall = call(l);
  assert.equal(afterCall.phase, 'reveal'); assert.equal(afterCall.guess.auto, true);
  // Mantri leaves during the guess.
  const g = call(s);
  const lg = rules.removePlayer(g, mantri, ctx());
  assert.equal(lg.phase, 'reveal'); assert.equal(lg.guess.auto, true);
  // Raja who left is not an actor; the deadline calls for them.
  const raja = who(s, 'raja');
  const lr = rules.removePlayer(s, raja, ctx());
  assert.deepEqual(rules.actors(lr), []);
  assert.equal(rules.onDeadline(lr, ctx()).phase, 'guess');
  // Removing twice or an unknown id changes nothing.
  assert.equal(rules.removePlayer(l, mantri, ctx()), l);
  assert.equal(rules.removePlayer(s, 'zz', ctx()), s);
  // Run a game with three leavers to the end.
  s = rules.removePlayer(rules.removePlayer(rules.removePlayer(start({ rounds: 7 }), 'a', ctx()), 'b', ctx()), 'c', ctx());
  let n = 0;
  while (s.phase !== 'over') {
    const act = rules.actors(s);
    for (const id of act) assert.ok(!s.left.includes(id));
    s = rules.onDeadline(s, ctx(n++));
    assert.ok(n < 100);
  }
  assert.equal(s.history.length, 7);
  assert.ok(rules.result(s));
});

test('purity: no mutation, JSON round-trip, deterministic', () => {
  let s = deepFreeze(start({ rounds: 7 }, 11));
  let n = 0;
  while (s.phase !== 'over') {
    const copy = JSON.parse(JSON.stringify(s));
    assert.deepEqual(copy, s);
    for (const id of [...P, null]) deepFreeze(rules.view(s, id));
    const act = rules.actors(s);
    let next;
    if (act.length && n % 2 === 0) {
      const b = botMove(rules.view(s, act[0]), act[0], 'hard', seeded(n));
      assert.ok(b && b.move);
      assert.equal(rules.validate(s, act[0], b.move), null);
      assert.ok(b.thinkMs >= 600 && b.thinkMs <= 3000);
      next = rules.apply(s, act[0], b.move, ctx(n));
      assert.deepEqual(rules.apply(copy, act[0], b.move, ctx(n)), next);
    } else {
      next = rules.onDeadline(s, ctx(n));
      assert.deepEqual(rules.onDeadline(copy, ctx(n)), next);
    }
    s = deepFreeze(JSON.parse(JSON.stringify(next)));
    n++;
  }
  assert.ok(rules.result(s));
});

test('bot: moves only on its own turn, guesses uniformly among the two suspects', () => {
  const s = start();
  for (const id of P) {
    const b = botMove(rules.view(s, id), id, 'medium', seeded());
    if (id === who(s, 'raja')) assert.deepEqual(b.move, { type: 'call' }); else assert.equal(b, null);
  }
  const g = call(s);
  const m = who(s, 'mantri');
  const counts = {};
  for (let i = 0; i < 2000; i++) {
    const b = botMove(rules.view(g, m), m, ['easy', 'medium', 'hard'][i % 3], seeded(i + 1));
    assert.equal(rules.validate(g, m, b.move), null);
    counts[b.move.target] = (counts[b.move.target] || 0) + 1;
    assert.ok(b.thinkMs >= 1200 && b.thinkMs <= 3000);
  }
  for (const c of Object.values(counts)) assert.ok(c > 850 && c < 1150, JSON.stringify(counts));
});

test('option guesser=sipahi: the Sipahi seeks among Mantri and Chor; a miss swaps Sipahi and Chor points', () => {
  assert.equal(start().guesser, 'mantri');
  assert.equal(start({ guesser: 'nope' }).guesser, 'mantri');
  for (let seed = 1; seed <= 12; seed++) {
    const s = start({ guesser: 'sipahi' }, seed);
    const raja = who(s, 'raja'), mantri = who(s, 'mantri'), chor = who(s, 'chor'), sipahi = who(s, 'sipahi');
    const g = call(s);
    assert.deepEqual(rules.actors(g), [sipahi]);
    assert.deepEqual([...rules.view(g, raja).suspects].sort(), [mantri, chor].sort());
    assert.equal(rules.view(g, raja).seeker, sipahi);
    assert.equal(rules.view(g, raja).roles[mantri], null);
    assert.equal(rules.validate(g, mantri, { type: 'guess', target: chor }), 'not-your-turn');
    assert.equal(rules.validate(g, sipahi, { type: 'guess', target: raja }), 'cannot-guess-raja');
    assert.equal(rules.validate(g, sipahi, { type: 'guess', target: sipahi }), 'cannot-guess-self');
    const hit = rules.apply(g, sipahi, { type: 'guess', target: chor }, ctx());
    assert.equal(hit.scores[sipahi], 500); assert.equal(hit.scores[chor], 0); assert.equal(hit.scores[mantri], 800); assert.equal(hit.scores[raja], 1000);
    const miss = rules.apply(g, sipahi, { type: 'guess', target: mantri }, ctx());
    assert.equal(miss.scores[sipahi], 0); assert.equal(miss.scores[chor], 500); assert.equal(miss.scores[mantri], 800);
    // bot plays the Sipahi seat legally
    const b = botMove(rules.view(g, sipahi), sipahi, 'hard', seeded(seed));
    assert.equal(rules.validate(g, sipahi, b.move), null);
    // a Sipahi who leaves mid-guess gets a random guess
    const l = rules.removePlayer(g, sipahi, ctx());
    assert.equal(l.phase, 'reveal');
  }
});
