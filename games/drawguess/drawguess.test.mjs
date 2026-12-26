import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { unitsOf, moderateFields, MAX_STROKE_MSGS, PICK_MS } from './index.js';
import { botMove, candidates } from './bot.js';

const P = ['a', 'b', 'c', 'd'];
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ctx = (seed = 1, now = 1000) => ({ rng: seeded(seed), now });
const start = (opts = {}, seed = 1, players = P) => rules.setup({ players, options: opts, rng: seeded(seed), now: 0 });
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const drawing = (opts = {}, seed = 1) => { const s = start(opts, seed); return rules.apply(s, s.drawer, { type: 'pick', index: 0 }, ctx(1, 100)); };

test('setup, options and deterministic offers', () => {
  const s = start();
  assert.equal(s.rounds, 2); assert.equal(s.drawMs, 60000); assert.equal(s.lang, 'en');
  assert.equal(s.phase, 'pick'); assert.equal(s.drawer, 'a'); assert.equal(s.choices.length, 3);
  assert.equal(s.deadlineAt, PICK_MS);
  const o = start({ rounds: 3, drawSeconds: 80, lang: 'hi' });
  assert.equal(o.rounds, 3); assert.equal(o.drawMs, 80000); assert.equal(o.lang, 'hi');
  assert.equal(start({ rounds: 9, lang: 'xx' }).rounds, 2);
  assert.deepEqual(start({}, 5).choices, start({}, 5).choices);
  assert.throws(() => start({}, 1, ['a', 'b']));
  assert.throws(() => start({}, 1, ['a', 'a', 'b']));
  assert.deepEqual(moderateFields, ['text']);
});

test('hidden info: choices and word only for the right viewers', () => {
  const s = start();
  const vd = JSON.stringify(rules.view(s, 'a')); const vb = JSON.stringify(rules.view(s, 'b')); const vs = JSON.stringify(rules.view(s, null));
  for (const w of s.choices) { assert.ok(vd.includes(w)); assert.ok(!vb.includes(`"${w}"`)); assert.ok(!vs.includes(`"${w}"`)); }
  const d = drawing();
  const word = d.word;
  assert.ok(JSON.stringify(rules.view(d, 'a')).includes(word));
  assert.ok(!JSON.stringify(rules.view(d, 'b')).includes(`"${word}"`));
  assert.ok(!JSON.stringify(rules.view(d, null)).includes(`"${word}"`));
  assert.equal(rules.view(d, 'b').word, null);
  assert.equal(rules.view(d, 'b').choices, null);
  assert.equal(rules.view(d, 'b').mask.length, unitsOf(word).length);
  assert.ok(rules.view(d, 'b').mask.every(u => u === null || u === ' '));
});

test('picks, reroll, pick timeout', () => {
  const s = start();
  assert.equal(rules.validate(s, 'b', { type: 'pick', index: 0 }), 'not-your-turn');
  assert.equal(rules.validate(s, 'a', { type: 'pick', index: 3 }), 'bad-choice');
  assert.equal(rules.validate(s, 'a', { type: 'pick', index: 1.5 }), 'bad-choice');
  const r = rules.apply(s, 'a', { type: 'reroll' }, ctx());
  assert.equal(r.choices.length, 3); assert.equal(rules.validate(r, 'a', { type: 'reroll' }), 'already-rerolled');
  assert.ok(r.choices.every(w => !s.choices.includes(w)));
  assert.equal(rules.view(r, 'a').canReroll, false);
  const t = rules.onDeadline(s, ctx(1, PICK_MS));
  assert.equal(t.phase, 'draw'); assert.equal(t.word, s.choices[0]);
  assert.equal(rules.onDeadline(s, ctx(1, PICK_MS - 1)), s);
});

test('stroke validation, quantising, cont, undo, clear and caps', () => {
  const d = drawing();
  const v = (p, m) => rules.validate(d, p, m);
  const ok = { type: 'stroke', pts: [[0.1234, 0.5], [1, 0]], color: 1, width: 2 };
  assert.equal(v('a', ok), null);
  assert.equal(v('b', ok), 'not-your-turn');
  for (const bad of [
    { ...ok, pts: [] }, { ...ok, pts: Array(65).fill([0, 0]) }, { ...ok, pts: [[2, 0]] }, { ...ok, pts: [[NaN, 0]] },
    { ...ok, pts: [[0]] }, { ...ok, pts: 'x' }, { ...ok, color: 8 }, { ...ok, width: -1 }, { ...ok, color: 1.5 }, { ...ok, cont: true }, { ...ok, cont: 'y' },
  ]) assert.equal(v('a', bad), 'bad-stroke', JSON.stringify(bad));
  let s = rules.apply(d, 'a', ok, ctx());
  assert.deepEqual(s.strokes[0].pts, [[123, 500], [1000, 0]]);
  s = rules.apply(s, 'a', { type: 'stroke', pts: [[0.5, 0.5]], color: 1, width: 2, cont: true }, ctx());
  assert.equal(s.strokes.length, 1); assert.equal(s.strokes[0].pts.length, 3);
  s = rules.apply(s, 'a', { type: 'stroke', pts: [[0.5, 0.5]], color: 3, width: 0 }, ctx());
  assert.equal(s.strokes.length, 2);
  assert.equal(rules.apply(s, 'a', { type: 'undo' }, ctx()).strokes.length, 1);
  assert.equal(rules.apply(s, 'a', { type: 'clear' }, ctx()).strokes.length, 0);
  assert.equal(rules.validate(s, 'b', { type: 'clear' }), 'not-your-turn');
  let c = d;
  for (let i = 0; i < MAX_STROKE_MSGS; i++) c = rules.apply(c, 'a', { type: 'stroke', pts: [[0.5, 0.5]], color: 0, width: 0 }, ctx());
  assert.equal(rules.validate(c, 'a', ok), 'stroke-limit');
  assert.equal(rules.validate(c, 'a', { type: 'undo' }), 'stroke-limit');
  assert.equal(rules.view(c, 'b').msgsLeft, 0);
  assert.equal(rules.view(s, 'b').strokes.length, 2);
});

test('guessing: correct never in feed, close is private, scoring by order and time', () => {
  const d = drawing();
  const w = d.word;
  const wrong = rules.apply(d, 'b', { type: 'guess', text: '  Zzzq  ' }, ctx(1, 5000));
  assert.deepEqual(rules.view(wrong, 'c').feed.map(e => e.text), ['zzzq']);
  const close = w.length >= 4 ? w.slice(0, -1) : w + 'x';
  const cl = rules.apply(d, 'b', { type: 'guess', text: close }, ctx(1, 5000));
  assert.equal(rules.view(cl, 'b').feed[0].kind, 'close');
  assert.equal(rules.view(cl, 'c').feed.length, 0);
  assert.ok(!JSON.stringify(rules.view(cl, 'c')).includes(close));
  const g1 = rules.apply(d, 'b', { type: 'guess', text: w.toUpperCase() }, ctx(1, 100));
  assert.deepEqual(g1.guessed, ['b']);
  assert.ok(!JSON.stringify(g1.feed).includes(w));
  assert.deepEqual(rules.view(g1, 'c').feed, [{ id: 'b', kind: 'guessed' }]);
  assert.equal(rules.view(g1, 'b').word, w); assert.equal(rules.view(g1, 'c').word, null);
  assert.equal(rules.validate(g1, 'b', { type: 'guess', text: 'x' }), 'already-guessed');
  const g2 = rules.apply(g1, 'c', { type: 'guess', text: w }, ctx(1, 30000));
  assert.ok(g1.scores.b > g2.scores.c, 'first and faster scores more');
  assert.equal(g2.scores.a, 100);
  const g3 = rules.apply(g2, 'd', { type: 'guess', text: w }, ctx(1, 31000));
  assert.equal(g3.phase, 'reveal');
  assert.equal(rules.view(g3, 'd').word, w);
  assert.equal(rules.view(g3, 'd').turnPoints.a, 150);
  assert.equal(rules.validate(d, 'a', { type: 'guess', text: 'x' }), 'drawer-cannot-guess');
  for (const t of [5, '', '   ', 'x'.repeat(41), null]) assert.equal(rules.validate(d, 'b', { type: 'guess', text: t }), 'bad-guess');
  let s = d;
  for (let i = 0; i < 40; i++) s = rules.apply(s, 'b', { type: 'guess', text: 'q' + i }, ctx());
  assert.equal(rules.validate(s, 'b', { type: 'guess', text: 'q' }), 'too-many-guesses');
  assert.ok(s.feed.length <= 40, 'feed capped');
});

test('hints reveal letters by deadline; whole game runs on timeouts', () => {
  let s;
  for (let seed = 1; seed < 80; seed++) { s = start({ rounds: 2, drawSeconds: 60 }, seed); s = rules.apply(s, 'a', { type: 'pick', index: 0 }, ctx(1, 0)); if (unitsOf(s.word).length >= 5) break; }
  s = rules.apply(s, 'a', { type: 'stroke', pts: [[0.1, 0.1], [0.2, 0.2]], color: 0, width: 1 }, ctx(1, 10)); // the drawer is drawing
  assert.equal(rules.deadline(s), 24000);
  assert.equal(rules.onDeadline(s, ctx(1, 23999)), s);
  s = rules.onDeadline(s, ctx(3, 24000));
  assert.equal(s.revealed.filter(Boolean).length, 1); assert.equal(rules.deadline(s), 42000);
  assert.equal(rules.view(s, 'b').mask.filter(u => u !== null).length, 1);
  s = rules.onDeadline(s, ctx(4, 42000));
  assert.ok(s.revealed.filter(Boolean).length <= Math.ceil(s.units.length / 2));
  assert.equal(rules.deadline(s), 60000);
  s = rules.onDeadline(s, ctx(1, 60000));
  assert.equal(s.phase, 'reveal');
  assert.equal(rules.view(s, 'c').word, s.word);
  let n = 0;
  while (s.phase !== 'over' && n++ < 200) s = rules.onDeadline(s, ctx(n, rules.deadline(s)));
  assert.equal(s.phase, 'over'); assert.equal(rules.deadline(s), null);
  assert.equal(new Set(s.used).size, s.used.length, 'no word repeats'); assert.equal(s.used.length, 8);
  const r = rules.result(s);
  assert.deepEqual(r.scores, { a: 0, b: 0, c: 0, d: 0 }); assert.equal(r.draw, true);
});

test('removePlayer: drawer leaves, guessers leave, too few ends', () => {
  const d = drawing();
  let s = rules.removePlayer(d, 'a', ctx());
  assert.equal(s.phase, 'reveal'); assert.deepEqual(s.left, ['a']);
  s = rules.onDeadline(s, ctx(1, 1e7));
  assert.equal(s.drawer, 'b');
  const p = rules.removePlayer(start(), 'a', ctx());
  assert.equal(p.phase, 'pick'); assert.equal(p.drawer, 'b');
  let g = rules.removePlayer(d, 'b', ctx()); g = rules.removePlayer(g, 'c', ctx()); g = rules.removePlayer(g, 'd', ctx());
  assert.equal(g.phase, 'over');
  let three = start({}, 1, ['a', 'b', 'c']);
  three = rules.removePlayer(three, 'c', ctx()); assert.equal(three.phase, 'pick');
  three = rules.removePlayer(three, 'b', ctx()); assert.equal(three.phase, 'over');
  assert.deepEqual(rules.result(three).winners, ['a']);
  assert.equal(rules.removePlayer(three, 'a', ctx()), three);
  assert.equal(rules.validate(rules.removePlayer(d, 'b', ctx()), 'b', { type: 'guess', text: 'x' }), 'player-left');
});

test('hostile input and purity', () => {
  const d = drawing();
  for (const m of [null, undefined, 5, 'x', [], {}, { type: 5 }, { type: 'nope' }, { type: 'pick' }]) assert.ok(rules.validate(d, 'a', m), JSON.stringify(m));
  assert.equal(rules.validate(d, 'zz', { type: 'undo' }), 'not-a-player');
  assert.equal(rules.validate(d, 'b', { type: 'pick', index: 0 }), 'wrong-phase');
  assert.equal(rules.validate(start(), 'a', { type: 'guess', text: 'x' }), 'wrong-phase');
  const frozen = deepFreeze(JSON.parse(JSON.stringify(d)));
  const moves = [['a', { type: 'stroke', pts: [[0.1, 0.1]], color: 0, width: 0 }], ['a', { type: 'undo' }], ['b', { type: 'guess', text: 'hello' }], ['b', { type: 'guess', text: d.word }]];
  for (const [p, m] of moves) { const n = rules.apply(frozen, p, m, ctx()); assert.deepEqual(JSON.parse(JSON.stringify(n)), n); rules.view(frozen, p); }
  rules.removePlayer(frozen, 'b', ctx()); rules.onDeadline(frozen, ctx(1, 1e9));
  const over = rules.removePlayer(start({}, 1, ['a', 'b', 'c']), 'c', ctx());
  const over2 = rules.removePlayer(over, 'b', ctx());
  assert.equal(rules.validate(over2, 'a', { type: 'pick', index: 0 }), 'game-over');
});

test('Hindi: aksharas, guesses and mask', () => {
  assert.deepEqual(unitsOf('सूरज'), ['सू', 'र', 'ज']);
  assert.deepEqual(unitsOf('पत्थर'), ['प', 'त्थ', 'र']);
  assert.deepEqual(unitsOf('ice cream'), 'ice cream'.split(''));
  let s = start({ lang: 'hi' }, 2); s = rules.apply(s, 'a', { type: 'pick', index: 0 }, ctx(1, 0));
  assert.ok(s.units.length >= 1);
  const g = rules.apply(s, 'b', { type: 'guess', text: s.word }, ctx(1, 100));
  assert.deepEqual(g.guessed, ['b']);
});

function playBots(seed, diff, lang) {
  const rng = seeded(seed);
  let s = rules.setup({ players: P, options: { lang, rounds: 2, drawSeconds: 60 }, rng, now: 0 });
  let now = 0, steps = 0, maxMs = 0;
  while (s.phase !== 'over' && steps++ < 4000) {
    let best = null;
    for (const id of rules.actors(s)) {
      const t0 = performance.now();
      const b = botMove(rules.view(s, id), id, diff, rng);
      maxMs = Math.max(maxMs, performance.now() - t0);
      if (b && (!best || b.thinkMs < best.b.thinkMs)) best = { id, b };
    }
    const dl = rules.deadline(s);
    if (best && (dl === null || now + best.b.thinkMs < dl)) {
      now += best.b.thinkMs;
      assert.equal(rules.validate(s, best.id, best.b.move), null, JSON.stringify(best.b.move));
      s = rules.apply(s, best.id, best.b.move, { rng, now });
    } else { now = dl; s = rules.onDeadline(s, { rng, now }); }
  }
  return { s, maxMs };
}

test('bots: full games finish, speed, difficulty ordering', () => {
  for (const lang of ['en', 'hi']) {
    const res = {};
    for (const diff of ['easy', 'medium', 'hard']) {
      let total = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const { s, maxMs } = playBots(seed, diff, lang);
        assert.equal(s.phase, 'over'); assert.ok(maxMs < 50, `bot too slow ${maxMs}`);
        total += Object.values(s.scores).reduce((a, b) => a + b, 0);
      }
      res[diff] = total;
    }
    console.log('bot total points', lang, JSON.stringify(res));
    assert.ok(res.hard >= res.easy, `hard should score at least easy ${JSON.stringify(res)}`);
  }
});

test('bot candidates shrink with hints and exclude wrong guesses', () => {
  const d = drawing();
  const v = rules.view(d, 'b');
  const c0 = candidates(v);
  assert.ok(c0.includes(d.word));
  const hint = { ...v, mask: v.mask.map((u, i) => (i === 0 ? unitsOf(d.word)[0] : u)) };
  assert.ok(candidates(hint).length < c0.length);
  const tried = { ...v, feed: [{ id: 'c', kind: 'text', text: c0[0] }] };
  assert.ok(!candidates(tried).includes(c0[0]));
});

test('bot draws its own sketch word and picks the sketchable choice', () => {
  const s = start();
  const pick = botMove(rules.view(s, 'a'), 'a', 'hard', seeded(1));
  assert.equal(rules.validate(s, 'a', pick.move), null);
  let cur = rules.apply(s, 'a', pick.move, ctx(1, 0)), n = 0;
  while (n++ < 60) { const b = botMove(rules.view(cur, 'a'), 'a', 'easy', seeded(n)); if (!b) break; assert.equal(rules.validate(cur, 'a', b.move), null); cur = rules.apply(cur, 'a', b.move, ctx()); }
  assert.ok(cur.strokes.length >= 3, 'sketch drawn');
  assert.equal(botMove(rules.view(cur, 'b'), 'b', 'easy', seeded(1)).move.type, 'guess');
  assert.equal(botMove({ ...rules.view(cur, 'b'), left: ['b'] }, 'b', 'easy', seeded(1)), null);
});

test('chatSecrets: the word is secret for every player only while it is being drawn', () => {
  const s0 = start();
  assert.deepEqual(rules.chatSecrets(s0, s0.drawer), [], 'pick phase: nothing chosen yet');
  const s = drawing();
  for (const p of P) assert.deepEqual(rules.chatSecrets(s, p), [s.word]);
  assert.deepEqual(rules.chatSecrets(s, 'stranger'), []);
  const other = P.find(p => p !== s.drawer);
  const g = rules.apply(s, other, { type: 'guess', text: s.word }, ctx(2, 200));
  assert.ok(g.guessed.includes(other));
  assert.deepEqual(rules.chatSecrets(g, other), [s.word], 'still secret for one who guessed');
  const r = rules.onDeadline({ ...s, endsAt: 0, deadlineAt: 0 }, ctx(3, 999999));
  if (r.phase !== 'draw') assert.deepEqual(rules.chatSecrets(r, other), [], 'after the reveal anyone may say it');
  const hi = drawing({ lang: 'hi' });
  assert.deepEqual(rules.chatSecrets(hi, hi.drawer), [hi.word]);
});

test('a message that contains the word stays private (no leak to others)', () => {
  const d = drawing();
  const w = d.word;
  const t = `is it ${w} maybe`;
  const s = rules.apply(d, 'b', { type: 'guess', text: t }, ctx(1, 5000));
  assert.deepEqual(s.guessed, [], 'not counted as correct');
  assert.equal(rules.view(s, 'b').feed[0].kind, 'close');
  for (const id of ['a', 'c', 'd']) assert.ok(!JSON.stringify(rules.view(s, id).feed).includes(normWord(w)), id);
});
const normWord = w => String(w).normalize('NFC').toLowerCase();

test('a drawer who draws nothing by the first hint ends the turn early', () => {
  const d = drawing();
  assert.equal(rules.deadline(d), 100 + 24000);
  const s = rules.onDeadline(d, ctx(1, 100 + 24000));
  assert.equal(s.phase, 'reveal');
  assert.equal(rules.view(s, 'b').idle, true);
  assert.deepEqual(rules.view(s, 'b').feed.at(-1), { id: d.drawer, kind: 'idle' });
  const next = rules.onDeadline(s, ctx(2, rules.deadline(s)));
  assert.equal(next.phase, 'pick'); assert.equal(rules.view(next, 'b').idle, false);
  // One stroke is enough to keep the turn going.
  const drawn = rules.apply(d, d.drawer, { type: 'stroke', pts: [[0.5, 0.5]], color: 0, width: 0 }, ctx(1, 200));
  assert.equal(rules.onDeadline(drawn, ctx(1, 100 + 24000)).phase, 'draw');
});
