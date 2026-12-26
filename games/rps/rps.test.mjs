import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { outcome, REVEAL_MS } from './index.js';
import { botMove } from './bot.js';
import { STRATEGIES, PATTERNED, mulberry32 } from '../../tools/train-rps.mjs';

const A = 'alice'; const B = 'bob';
const fresh = (options = {}, now = 1000) => rules.setup({ players: [A, B], options, rng: mulberry32(1), now });
const ctx = (now = 2000, seed = 5) => ({ rng: mulberry32(seed), now });
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const play = (s, id, pick, now = 2000) => {
  const err = rules.validate(s, id, { pick });
  assert.equal(err, null, `${id} ${pick}: ${err}`);
  return rules.apply(s, id, { pick }, ctx(now));
};

test('outcome table', () => {
  assert.equal(outcome('rock', 'scissors'), 1);
  assert.equal(outcome('scissors', 'paper'), 1);
  assert.equal(outcome('paper', 'rock'), 1);
  assert.equal(outcome('rock', 'paper'), -1);
  assert.equal(outcome('paper', 'paper'), 0);
});

test('setup defaults and options', () => {
  const s = fresh();
  assert.equal(s.firstTo, 3); assert.equal(s.pickMs, 15000); assert.equal(s.deadlineAt, 16000);
  assert.deepEqual(rules.actors(s).sort(), [A, B]);
  const t = fresh({ firstTo: 7, pickSeconds: 10 });
  assert.equal(t.firstTo, 7); assert.equal(t.pickMs, 10000);
  const u = fresh({ firstTo: 99, pickSeconds: '15' });
  assert.equal(u.firstTo, 3); assert.equal(u.pickMs, 15000);
  assert.throws(() => rules.setup({ players: [A], options: {}, rng: Math.random, now: 0 }));
});

test('scoring, reveal pause and next round', () => {
  let s = fresh();
  s = play(s, A, 'rock');
  assert.deepEqual(rules.actors(s), [B]);
  s = play(s, B, 'scissors', 3000);
  assert.equal(s.phase, 'reveal');
  assert.equal(s.scores[A], 1);
  assert.equal(s.history[0].winner, A);
  assert.equal(rules.deadline(s), 3000 + REVEAL_MS);
  assert.deepEqual(rules.actors(s), []);
  assert.equal(rules.validate(s, A, { pick: 'rock' }), 'not-picking');
  s = rules.onDeadline(s, ctx(5200));
  assert.equal(s.phase, 'pick'); assert.equal(s.round, 2); assert.equal(rules.deadline(s), 5200 + 15000);
  s = play(s, A, 'paper'); s = play(s, B, 'paper');
  assert.equal(s.history[1].winner, null);
  assert.deepEqual(s.scores, { [A]: 1, [B]: 0 });
});

test('first to N ends the match', () => {
  for (const n of [3, 5, 7]) {
    let s = fresh({ firstTo: n });
    for (let i = 0; i < n; i++) {
      s = play(s, B, 'paper'); s = play(s, A, 'rock');
      if (i < n - 1) { assert.equal(rules.result(s), null); s = rules.onDeadline(s, ctx()); }
    }
    assert.equal(s.phase, 'over');
    assert.deepEqual(rules.result(s), { winners: [B], draw: false, scores: { [A]: 0, [B]: n } });
    assert.equal(rules.deadline(s), null);
    assert.equal(rules.validate(s, A, { pick: 'rock' }), 'game-over');
  }
});

test('opponent pick is hidden until reveal, changed pick allowed', () => {
  let s = fresh();
  s = play(s, A, 'scissors');
  s = play(s, A, 'paper'); // change before reveal
  const vb = rules.view(s, B);
  const json = JSON.stringify(vb);
  assert.ok(!json.includes('paper') && !json.includes('scissors'), json);
  assert.equal(vb.picked[A], true); assert.equal(vb.picked[B], false); assert.equal(vb.myPick, null);
  const spec = JSON.stringify(rules.view(s, null));
  assert.ok(!spec.includes('paper') && !spec.includes('scissors'));
  assert.equal(rules.view(s, A).myPick, 'paper');
  // B picks too; still hidden from A between B's pick and reveal? (reveal is immediate)
  s = play(s, B, 'rock');
  const va = rules.view(s, A);
  assert.equal(va.history[0].picks[B], 'rock');
  assert.equal(va.history[0].picks[A], 'paper');
  // next round: B picks, A's view must not show it
  s = rules.onDeadline(s, ctx());
  s = play(s, B, 'scissors');
  const va2 = JSON.stringify(rules.view(s, A).picked) + JSON.stringify(rules.view(s, A).myPick);
  assert.ok(!va2.includes('scissors'));
  assert.equal(rules.view(s, A).history.length, 1);
});

test('timeout gives random auto picks', () => {
  let s = fresh();
  s = play(s, A, 'rock');
  s = rules.onDeadline(s, ctx(16000, 9));
  assert.equal(s.phase === 'reveal' || s.phase === 'over', true);
  const h = s.history[0];
  assert.equal(h.auto[A], false); assert.equal(h.auto[B], true);
  assert.ok(['rock', 'paper', 'scissors'].includes(h.picks[B]));
  let t = fresh();
  t = rules.onDeadline(t, ctx(16000, 3));
  assert.equal(t.history[0].auto[A], true); assert.equal(t.history[0].auto[B], true);
});

test('hostile input is rejected', () => {
  const s = fresh();
  const bad = [null, undefined, 5, 'rock', [], ['rock'], {}, { pick: 'Rock' }, { pick: 'lizard' }, { pick: 1 },
    { pick: { toString: () => 'rock' } }, { pick: 'rock', extra: 1 }, { pick: '__proto__' }, JSON.parse('{"__proto__":{"pick":"rock"}}')];
  for (const m of bad) assert.notEqual(rules.validate(s, A, m), null, JSON.stringify(m));
  assert.equal(rules.validate(s, 'mallory', { pick: 'rock' }), 'not-a-player');
  assert.equal(rules.validate(s, null, { pick: 'rock' }), 'not-a-player');
});

test('purity: no mutation and JSON round-trip', () => {
  let s = deepFreeze(fresh());
  const snap = JSON.stringify(s);
  let n = rules.apply(s, A, { pick: 'rock' }, ctx());
  assert.equal(JSON.stringify(s), snap);
  n = deepFreeze(JSON.parse(JSON.stringify(n)));
  const r = deepFreeze(rules.apply(n, B, { pick: 'paper' }, ctx()));
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  const d = rules.onDeadline(r, ctx());
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
  rules.view(r, A); rules.removePlayer(r, A, ctx());
  const a = rules.onDeadline(fresh(), ctx(16000, 4)); const b = rules.onDeadline(fresh(), ctx(16000, 4));
  assert.deepEqual(a, b, 'deterministic given rng');
});

test('removePlayer: remaining player wins', () => {
  let s = fresh();
  s = play(s, A, 'rock');
  s = rules.removePlayer(s, A, ctx());
  assert.deepEqual(rules.result(s).winners, [B]);
  assert.equal(rules.deadline(s), null);
  assert.deepEqual(rules.actors(s), []);
  assert.equal(rules.removePlayer(s, B, ctx()), s);
});

// Full matches through the rules + views, bot vs scripted strategy.
function match(strategy, difficulty, seed, firstTo = 5) {
  const rng = mulberry32(seed);
  const opp = STRATEGIES[strategy](rng);
  let s = rules.setup({ players: [A, B], options: { firstTo }, rng, now: 0 });
  const mine = []; const theirs = [];
  const I = { rock: 0, paper: 1, scissors: 2 }; const N = ['rock', 'paper', 'scissors'];
  while (s.phase !== 'over') {
    if (s.phase === 'reveal') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const v = rules.view(s, A);
    const { move, thinkMs } = botMove(v, A, difficulty, rng);
    assert.ok(thinkMs >= 600 && thinkMs <= 1800);
    const h = opp(mine, theirs, rng);
    s = rules.apply(s, B, { pick: N[h] }, { rng, now: 0 });
    // bot moves after the opponent locked in: its view must still not show the pick
    const v2 = rules.view(s, A);
    assert.equal(v2.picked[B], true);
    assert.equal(rules.validate(s, A, move), null);
    s = rules.apply(s, A, move, { rng, now: 0 });
    const last = s.history[s.history.length - 1];
    theirs.push(I[last.picks[A]]); mine.push(I[last.picks[B]]);
  }
  return rules.result(s).winners[0] === A ? 1 : 0;
}

test('hard bot beats patterned strategies and holds even vs random', () => {
  const M = 600; const out = {};
  for (const s of [...PATTERNED, 'random']) {
    let w = 0; for (let i = 0; i < M; i++) w += match(s, 'hard', 1000 + i * 31 + s.length);
    out[s] = w / M;
  }
  console.log('hard bot match win rate (first to 5):', JSON.stringify(out));
  for (const s of PATTERNED) assert.ok(out[s] > 0.6, `${s}: ${out[s]}`);
  assert.ok(out.random >= 0.45, `random: ${out.random}`);
});

test('difficulty order: easy <= medium <= hard against every patterned strategy', () => {
  const M = 200; const r = {}; const per = {};
  for (const d of ['easy', 'medium', 'hard']) {
    let w = 0; per[d] = {};
    for (const s of PATTERNED) {
      let ws = 0; for (let i = 0; i < M; i++) ws += match(s, d, 5000 + i);
      per[d][s] = ws / M; w += ws;
    }
    r[d] = w / (M * PATTERNED.length);
  }
  console.log('mean win rate vs patterned by difficulty:', JSON.stringify(r));
  console.log('per strategy:', JSON.stringify(per));
  // averaged: clear steps
  assert.ok(r.medium > r.easy + 0.15, JSON.stringify(r));
  assert.ok(r.hard > r.medium + 0.07, JSON.stringify(r));
  // per strategy, with a small noise tolerance: medium never loses to random play (it used to be
  // exploited by copy-last / beat-last opponents) and never beats hard.
  const TOL = 0.02;
  for (const s of PATTERNED) {
    assert.ok(per.medium[s] >= per.easy[s] - TOL, `${s}: medium ${per.medium[s]} < easy ${per.easy[s]}`);
    assert.ok(per.hard[s] >= per.medium[s] - TOL, `${s}: hard ${per.hard[s]} < medium ${per.medium[s]}`);
  }
});

test('bot handles an empty or odd view', () => {
  const m = botMove({ players: [A, B], history: [{ picks: { [A]: 'x' } }, null] }, A, 'hard', mulberry32(2));
  assert.ok(['rock', 'paper', 'scissors'].includes(m.move.pick));
  assert.ok(['rock', 'paper', 'scissors'].includes(botMove({}, A, 'medium', mulberry32(3)).move.pick));
});

test('three auto picks in a row forfeit the match; a real pick resets the count', () => {
  let s = fresh({ firstTo: 7 });
  // A is away, B picks every round. Round 2 A picks once, so the run restarts.
  const round = (st, aPicks) => {
    if (aPicks) st = play(st, A, 'rock');
    st = play(st, B, 'rock');
    return st;
  };
  s = play(s, B, 'rock'); s = rules.onDeadline(s, ctx(20000, 1)); // A auto 1
  assert.equal(s.autoRun[A], 1); assert.equal(s.phase, 'reveal');
  s = rules.onDeadline(s, ctx(23000));
  s = round(s, true); assert.equal(s.autoRun[A], 0);
  for (let i = 0; i < 3; i++) {
    s = rules.onDeadline(s, ctx(30000 + i * 1000));
    if (s.phase !== 'pick') break;
    s = play(s, B, 'paper'); s = rules.onDeadline(s, ctx(40000 + i * 1000, i + 2));
    if (s.phase === 'over') break;
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.endedBy, 'afk');
  assert.equal(s.winner, B);
  assert.deepEqual(rules.view(s, A).away, [A]);
  assert.deepEqual(rules.result(s).winners, [B]);
});

test('both players away: match ends as a draw', () => {
  let s = fresh();
  for (let i = 0; i < 3 && s.phase !== 'over'; i++) {
    s = rules.onDeadline(s, ctx(20000 + i * 5000, i + 1));
    if (s.phase === 'reveal') s = rules.onDeadline(s, ctx(22000 + i * 5000));
  }
  // Three all-auto rounds (draws or not): ended for being away, unless someone reached 3 first.
  assert.equal(s.phase, 'over');
  if (s.endedBy === 'afk') { assert.equal(s.winner, null); assert.equal(rules.result(s).draw, true); }
});
