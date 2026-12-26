import test from 'node:test';
import assert from 'node:assert/strict';
import game, { REVEAL_MS } from './index.js';
import { botMove, botObserve, decide, newMemory, observe, PARAMS } from './bot.js';
import { playMatch } from '../../tools/train-memory.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mk = (n = 2, options = {}, seed = 1) => game.setup({ players: ['a', 'b', 'c', 'd'].slice(0, n), options, rng: mulberry32(seed), now: 0 });
const pairOf = (s, i) => s.deck.findIndex((f, j) => j !== i && f === s.deck[i]);
const other = (s, i) => s.deck.findIndex((f, j) => j !== i && f !== s.deck[i] && s.owners[j] === null);

test('setup options and deck', () => {
  const s = mk(2, { grid: 36 });
  assert.equal(s.deck.length, 36);
  for (const f of new Set(s.deck)) assert.equal(s.deck.filter((x) => x === f).length, 2);
  assert.equal(mk().deck.length, 20);
  assert.equal(mk().options.turnTime, 15);
  assert.throws(() => mk(2, { grid: 25 }));
  assert.throws(() => game.setup({ players: ['a'], rng: Math.random }));
  assert.throws(() => game.setup({ players: ['a', 'a'], rng: Math.random }));
});

test('match keeps turn and scores; mismatch reveals then passes', () => {
  let s = mk();
  const snap = JSON.stringify(s);
  s = game.apply(s, 'a', { type: 'flip', index: 0 }, { now: 100 });
  assert.equal(JSON.stringify(mk()), snap);
  s = game.apply(s, 'a', { type: 'flip', index: pairOf(s, 0) }, { now: 200 });
  assert.equal(s.scores.a, 1);
  assert.equal(s.turn, 'a');
  assert.equal(s.phase, 'play');
  const i = s.owners.findIndex((o) => o === null);
  s = game.apply(s, 'a', { type: 'flip', index: i }, { now: 300 });
  s = game.apply(s, 'a', { type: 'flip', index: other(s, i) }, { now: 400 });
  assert.equal(s.phase, 'reveal');
  assert.equal(game.deadline(s), 400 + REVEAL_MS);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, 'b', { type: 'flip', index: 0 }), 'wait-reveal');
  s = game.onDeadline(s, { now: 1600 });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.flipped, []);
});

test('view never leaks face-down cards (every phase)', () => {
  let s = mk(3);
  const check = (st) => {
    const v = game.view(st);
    const j = JSON.stringify(v);
    assert.ok(!('deck' in v));
    for (let i = 0; i < st.deck.length; i++) {
      const up = st.owners[i] !== null || st.flipped.includes(i);
      assert.equal(v.cards[i], up ? st.deck[i] : null);
    }
    assert.ok(!j.includes('"deck"'));
    assert.deepEqual(JSON.parse(j), v);
  };
  check(s);
  s = game.apply(s, 'a', { type: 'flip', index: 0 }, { now: 1 });
  check(s);
  s = game.apply(s, 'a', { type: 'flip', index: other(s, 0) }, { now: 2 });
  check(s);
  s = game.onDeadline(s, { now: 3000 });
  check(s);
  s = game.removePlayer(s, 'b', {});
  check(s);
  s = game.removePlayer(s, 'c', {});
  assert.equal(s.phase, 'over');
  check(s);
});

test('hostile input', () => {
  const s = mk();
  const bad = [null, undefined, 5, 'x', [], {}, { type: 'flip' }, { index: 1 }, { type: 'flip', index: -1 }, { type: 'flip', index: 20 },
    { type: 'flip', index: 1.5 }, { type: 'flip', index: '1' }, { type: 'flip', index: NaN }, { type: 'pick', index: 1 }, { type: 'flip', index: 1, x: 1 }];
  for (const m of bad) assert.ok(game.validate(s, 'a', m), JSON.stringify(m));
  assert.equal(game.validate(s, 'b', { type: 'flip', index: 0 }), 'not-your-turn');
  assert.equal(game.validate(s, 'zz', { type: 'flip', index: 0 }), 'not-a-player');
  const s1 = game.apply(s, 'a', { type: 'flip', index: 3 }, { now: 1 });
  assert.equal(game.validate(s1, 'a', { type: 'flip', index: 3 }), 'card-up');
  assert.throws(() => game.apply(s, 'b', { type: 'flip', index: 0 }));
});

test('timeout passes the turn and never scores for the idle player', () => {
  let s = mk(2, {}, 5);
  s = game.onDeadline(s, { rng: mulberry32(3), now: 20000 });
  assert.equal(s.timeouts.a, 1);
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 'b');
  assert.equal(s.scores.a, 0);
  assert.deepEqual(s.flipped, []);
  assert.ok(s.lastMove.auto);
  assert.equal(s.deadline, 20000 + 15000);
  // With one card up, the card turns back and the turn still passes.
  s = game.apply(s, 'b', { type: 'flip', index: 0 }, { now: 21000 });
  s = game.onDeadline(s, { now: 40000 });
  assert.deepEqual(s.flipped, []);
  assert.equal(s.turn, 'a');
  assert.equal(s.scores.b, 0);
  assert.equal(game.view(s).cards[0], null);
});

test('full random game ends, result consistent; removePlayer', () => {
  for (let seed = 1; seed < 40; seed++) {
    const rng = mulberry32(seed);
    let s = mk(2 + (seed % 3), { grid: [16, 20, 36][seed % 3] }, seed);
    let now = 0, guard = 0;
    while (s.phase !== 'over' && guard++ < 3000) {
      if (s.phase === 'reveal') { now = game.deadline(s); s = game.onDeadline(s, { rng, now }); continue; }
      if (rng() < 0.2) { now = game.deadline(s); s = game.onDeadline(s, { rng, now }); continue; }
      const free = s.deck.map((_, i) => i).filter((i) => s.owners[i] === null && !s.flipped.includes(i));
      s = game.apply(s, s.turn, { type: 'flip', index: free[Math.floor(rng() * free.length)] }, { now });
    }
    assert.equal(s.phase, 'over');
    const r = game.result(s);
    assert.equal(Object.values(r.scores).reduce((x, y) => x + y, 0), s.deck.length / 2);
    assert.equal(r.draw, r.winners.length === 0);
  }
  let s = mk(3);
  s = game.apply(s, 'a', { type: 'flip', index: 0 }, { now: 1 });
  s = game.removePlayer(s, 'a', { now: 5 });
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.flipped, []);
  assert.equal(game.validate(s, 'a', { type: 'flip', index: 0 }), 'not-a-player');
  s = game.removePlayer(s, 'b', {});
  assert.equal(s.winner, 'c');
  assert.deepEqual(game.result(s).winners, ['c']);
});

test('bot: legal moves, own view only, fast', () => {
  const rng = mulberry32(9);
  let s = mk(2, {}, 3);
  let t0 = performance.now(), n = 0, now = 0;
  while (s.phase !== 'over' && n < 2000) {
    if (s.phase === 'reveal') { now = game.deadline(s); s = game.onDeadline(s, { rng, now }); continue; }
    const v = game.view(s);
    botObserve(v, 'a'); botObserve(v, 'b');
    const m = botMove(v, s.turn, 'hard', rng);
    assert.equal(game.validate(s, s.turn, m.move), null);
    assert.ok(m.thinkMs >= 600 && m.thinkMs <= 1400);
    s = game.apply(s, s.turn, m.move, { now, rng }); n++;
  }
  assert.equal(s.phase, 'over');
  assert.ok((performance.now() - t0) / n < 5);
});

test('bot difficulty ordering vs reference human', () => {
  const rng = mulberry32(77);
  const human = { capacity: 6, retention: 0.9, slip: 0.06 };
  const rate = (p) => { let x = 0; for (let i = 0; i < 300; i++) x += playMatch(p, human, rng, 20, i % 2 === 0); return x / 300; };
  const e = rate(PARAMS.easy), m = rate(PARAMS.medium), h = rate(PARAMS.hard);
  assert.ok(e < m && m < h, `${e} ${m} ${h}`);
  assert.ok(h > 0.6 && e < 0.4, `${e} ${h}`);
});
