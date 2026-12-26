import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import rules, { REVEAL_MS, BREAK_MS } from './index.js';
import { botMove, mixFor, predict } from './bot.js';

const mk = (s = 1) => { let x = s >>> 0; return () => { x = (x + 0x6D2B79F5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const start = (options = {}, seed = 1) => rules.setup({ players: ['a', 'b'], options, rng: mk(seed), now: 1000 });
const ctx = { rng: mk(9), now: 2000 };
const go = (s, id, move) => { assert.equal(rules.validate(s, id, move), null, `${id} ${JSON.stringify(move)} in ${s.phase}`); return rules.apply(s, id, move, ctx); };
const tick = (s) => rules.onDeadline(s, ctx);
// Toss won by the caller, who bats.
function inPlay(options, choose = 'bat') {
  let s = start(options);
  const c = s.caller;
  const o = c === 'a' ? 'b' : 'a';
  s = go(s, c, { call: 'even' });
  s = go(s, c, { n: 2 });
  s = go(s, o, { n: 4 });
  s = go(s, c, { choose });
  return s;
}
const ball = (s, batN, bowlN) => { const bowl = s.players.find((p) => p !== s.bat); return go(go(s, s.bat, { n: batN }), bowl, { n: bowlN }); };

test('options fall back to defaults', () => {
  const s = start({ overs: 99, wickets: -1, pickSeconds: 'x' });
  assert.deepEqual(s.options, { overs: 2, wickets: 1, pickSeconds: 15 });
});

test('toss: parity decides and only the winner chooses', () => {
  let s = start();
  const c = s.caller;
  const o = c === 'a' ? 'b' : 'a';
  assert.deepEqual(rules.actors(s), [c]);
  assert.equal(rules.validate(s, o, { call: 'odd' }), 'not-your-turn');
  s = go(s, c, { call: 'odd' });
  s = go(go(s, o, { n: 2 }), c, { n: 3 });
  assert.equal(s.toss.winner, c);
  assert.equal(rules.validate(s, o, { choose: 'bat' }), 'not-your-turn');
  s = go(s, c, { choose: 'bowl' });
  assert.equal(s.bat, o);
});

test('same number is out, different numbers score the batter number', () => {
  let s = inPlay({ overs: 2, wickets: 3 });
  const bat = s.bat;
  s = ball(s, 6, 2);
  assert.equal(s.runs[bat], 6);
  assert.equal(s.phase, 'reveal');
  s = tick(s);
  s = ball(s, 4, 4);
  assert.equal(s.wkts, 1);
  assert.equal(s.runs[bat], 6);
});

test('a hidden pick never appears in the other view', () => {
  let s = inPlay();
  s = go(s, s.bat, { n: 5 });
  const bowl = s.players.find((p) => p !== s.bat);
  for (const who of [bowl, null]) {
    const v = rules.view(s, who);
    assert.equal(v.myPick, null);
    assert.equal(v.picked[s.bat], true);
    assert.ok(!('picks' in v));
    assert.equal(v.history.length, 0);
  }
  assert.equal(rules.view(s, s.bat).myPick, 5);
  // Nor in the toss.
  let t = start();
  const c = t.caller;
  t = go(t, c, { call: 'odd' });
  t = go(t, c, { n: 6 });
  assert.ok(!JSON.stringify(rules.view(t, c === 'a' ? 'b' : 'a')).includes('6,'), 'toss pick hidden');
  assert.equal(rules.view(t, c === 'a' ? 'b' : 'a').toss, null);
});

test('illegal and hostile moves are refused', () => {
  const s = inPlay();
  for (const m of [null, 1, 'x', [], {}, { n: 0 }, { n: 7 }, { n: 1.5 }, { n: '3' }, { n: 3, x: 1 }, { call: 'odd' }, { choose: 'bat' }]) {
    assert.ok(rules.validate(s, s.bat, m), JSON.stringify(m));
  }
  assert.equal(rules.validate(s, 'z', { n: 1 }), 'not-a-player');
  const picked = go(s, s.bat, { n: 1 });
  assert.equal(rules.validate(picked, s.bat, { n: 2 }), 'not-your-turn');
});

test('innings break, chase and result', () => {
  let s = inPlay({ overs: 1, wickets: 1 });
  const first = s.bat;
  s = ball(s, 6, 1);
  s = tick(s);
  s = ball(s, 2, 2);
  assert.equal(s.deadlineAt, ctx.now + REVEAL_MS);
  s = tick(s);
  assert.equal(s.phase, 'break');
  assert.equal(s.deadlineAt, ctx.now + BREAK_MS);
  assert.deepEqual(rules.actors(s), []);
  s = tick(s);
  assert.notEqual(s.bat, first);
  assert.equal(rules.view(s, first).target, 7);
  s = tick(ball(s, 6, 1));
  assert.equal(s.phase, 'play');
  s = tick(ball(s, 1, 2));
  assert.equal(s.phase, 'over');
  const r = rules.result(s);
  assert.deepEqual(r.winners, [s.bat]);
  assert.equal(r.scores[s.bat], 7);
});

test('balls run out; equal scores are a draw', () => {
  let s = inPlay({ overs: 1, wickets: 1 });
  for (let k = 0; k < 6; k += 1) s = tick(ball(s, 2, 1));
  assert.equal(s.phase, 'break');
  s = tick(s);
  for (let k = 0; k < 6; k += 1) s = tick(ball(s, 2, 1));
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s), { winners: [], draw: true, scores: { a: 12, b: 12 } });
});

test('timeouts play the whole match without any input', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    let s = start({ overs: 5, wickets: 3 }, seed);
    const rng = mk(seed);
    let guard = 0;
    while (s.phase !== 'over') { s = rules.onDeadline(s, { rng, now: guard }); assert.ok((guard += 1) < 400); }
    assert.ok(rules.result(s));
  }
});

test('a player leaving hands the match to the other, at any phase', () => {
  for (const s of [start(), inPlay()]) {
    const out = rules.removePlayer(s, 'a', ctx);
    assert.deepEqual(rules.result(out).winners, ['b']);
    assert.equal(rules.validate(out, 'b', { n: 1 }), 'game-over');
  }
});

test('same seed, same match', () => {
  const run = () => { let s = start({}, 4); const rng = mk(5); while (s.phase !== 'over') s = rules.onDeadline(s, { rng, now: 0 }); return s; };
  assert.deepEqual(run(), run());
});

test('the opponent model leans to the favourite number', () => {
  const history = Array.from({ length: 20 }, () => ({ bat: 'b', picks: { a: 1, b: 6 } }));
  assert.ok(predict(history, 'b', true).p[5] > 0.8);
  const view = { bat: 'b', players: ['a', 'b'], wickets: 1, wkts: 0, balls: 12, bowled: 3, innings: 0, runs: { a: 0, b: 0 }, history };
  assert.ok(mixFor(view, 'a', 'hard')[5] > 0.6);
});

function play(levelA, levelB, games) {
  let pts = 0;
  for (let g = 0; g < games; g += 1) {
    const rng = mk(g + 100);
    let s = start({ overs: [1, 2, 5][g % 3], wickets: g % 2 ? 3 : 1 }, g + 1);
    while (s.phase !== 'over') {
      const actors = rules.actors(s);
      if (!actors.length) { s = tick(s); continue; }
      const id = actors[0];
      const level = id === 'a' ? levelA : levelB;
      const view = rules.view(s, id);
      const move = level === 'random'
        ? view.phase === 'call' ? { call: 'odd' } : view.phase === 'decide' ? { choose: 'bat' } : { n: 1 + Math.floor(rng() * 6) }
        : botMove(view, id, level, rng).move;
      s = go(s, id, move);
    }
    const r = rules.result(s);
    pts += r.draw ? 0.5 : r.winners[0] === 'a' ? 1 : 0;
  }
  return (100 * pts) / games;
}

test('hard beats easy and random', () => {
  const easy = play('hard', 'easy', 200);
  const random = play('hard', 'random', 200);
  const medium = play('hard', 'medium', 200);
  console.log(`handcricket hard vs easy ${easy}%, vs random ${random}%, vs medium ${medium}%`);
  assert.ok(easy > 58, String(easy));
  assert.ok(random > 55, String(random));
});

test('policy is small and every bot move is quick', () => {
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000);
  const s = inPlay({ overs: 5, wickets: 3 });
  const t = performance.now();
  for (let i = 0; i < 100; i += 1) botMove(rules.view(s, s.bat), s.bat, 'hard', mk(i));
  assert.ok((performance.now() - t) / 100 < 20);
});
