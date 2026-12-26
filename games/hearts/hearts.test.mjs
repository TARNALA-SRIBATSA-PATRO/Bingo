import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { legalCards, handScores, deckFor, openCard, passOffset, quickPass, TRICK_MS, ROUND_MS } from './index.js';
import { botMove } from './bot.js';

const P = ['a', 'b', 'c', 'd', 'e'];
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const start = (n = 4, opts = {}, seed = 1) => rules.setup({ players: P.slice(0, n), options: opts, rng: seeded(seed), now: 0 });
const freeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const isWait = s => s.phase === 'trick' || s.phase === 'roundEnd';
const FAST = { samples: 6, budgetMs: Infinity };

function assertHidden(s) {
  for (const viewer of [...s.players, null]) {
    const v = rules.view(s, viewer);
    assert.ok(!('hands' in v));
    const open = new Set([...(v.hand || []), ...v.sent, ...v.received, ...v.trick.map(t => t.c), ...v.tricks.flatMap(t => t.cards.map(x => x.c)), v.open]);
    for (const c of JSON.stringify(v).match(/"(10|[2-9JQKA])[SHDC]"/g) || []) assert.ok(open.has(c.slice(1, -1)), `hidden card ${c} in view of ${viewer}`);
    for (const id of s.players) {
      if (id === viewer) continue;
      for (const c of s.hands[id]) assert.ok(!(v.hand || []).includes(c));
    }
    if (s.phase === 'pass') assert.deepEqual(v.received, []);
  }
}

// Plays a whole game with bots, checking legality, hidden information and immutability.
function playGame(n, seed, diff, { check = false, opts = { target: 50 } } = {}) {
  const rng = seeded(seed);
  let s = rules.setup({ players: P.slice(0, n), options: opts, rng, now: 0 });
  let steps = 0;
  while (s.phase !== 'over') {
    if (check) { assertHidden(s); freeze(s); }
    if (isWait(s)) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const b = botMove(rules.view(s, id), id, diff(id), rng, { mc: FAST });
    assert.equal(rules.validate(s, id, b.move), null, `bot move legal: ${JSON.stringify(b.move)}`);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
    assert.ok(++steps < 5000);
  }
  return s;
}

test('deck, deal and open card for 3, 4 and 5 players', () => {
  for (const [n, size] of [[3, 17], [4, 13], [5, 10]]) {
    const s = start(n);
    for (const id of s.players) assert.equal(s.hands[id].length, size);
    const all = s.players.flatMap(id => s.hands[id]);
    assert.deepEqual([...all].sort(), deckFor(n).sort());
    assert.ok(all.includes(openCard(n)));
  }
  assert.ok(!deckFor(5).includes('2C'));
  assert.equal(openCard(5), '3C');
  assert.throws(() => start(2));
  assert.throws(() => rules.setup({ players: ['a', 'a', 'b'], options: {}, rng: seeded(), now: 0 }));
  assert.equal(start(4, { target: 77, turnSeconds: 1 }).target, 100);
  assert.deepEqual(start(4, {}, 7), start(4, {}, 7));
});

test('pass rotation', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(r => passOffset(4, r)), [1, 3, 2, 0, 1]);
  assert.deepEqual([1, 2, 3, 4].map(r => passOffset(3, r)), [1, 2, 0, 1]);
  assert.deepEqual([1, 2, 3, 4, 5].map(r => passOffset(5, r)), [1, 4, 2, 3, 0]);
});

test('passing is simultaneous, hidden and exchanged at once', () => {
  let s = start(4);
  assert.equal(s.phase, 'pass');
  assert.deepEqual(rules.actors(s), ['a', 'b', 'c', 'd']);
  const picks = {};
  for (const id of ['c', 'a', 'd']) {
    picks[id] = s.hands[id].slice(0, 3);
    s = rules.apply(s, id, { type: 'pass', cards: picks[id] }, { now: 5 });
    assertHidden(s);
  }
  assert.deepEqual(rules.actors(s), ['b']);
  assert.equal(rules.validate(s, 'a', { type: 'pass', cards: s.hands.a.slice(0, 3) }), 'already-passed');
  assert.deepEqual(rules.view(s, 'b').sent, []);
  assert.deepEqual(rules.view(s, 'a').sent, picks.a);
  picks.b = s.hands.b.slice(-3);
  s = rules.apply(s, 'b', { type: 'pass', cards: picks.b }, { now: 6 });
  assert.equal(s.phase, 'play');
  assert.deepEqual(rules.view(s, 'b').received, picks.a, 'left pass: b gets a');
  assert.deepEqual(rules.view(s, 'a').received, picks.d);
  for (const id of s.players) assert.equal(s.hands[id].length, 13);
  assert.ok(s.hands[s.players[s.turn]].includes('2C'));
});

test('bad passes and moves are refused', () => {
  const s = start(4);
  const h = s.hands.a;
  for (const [move, code] of [
    [null, 'bad-move'], [{ type: 'x' }, 'bad-move'], [{ type: 'pass' }, 'bad-move'],
    [{ type: 'pass', cards: h.slice(0, 2) }, 'pick-three'], [{ type: 'pass', cards: [h[0], h[0], h[1]] }, 'pick-three'],
    [{ type: 'pass', cards: [h[0], h[1], 5] }, 'pick-three'], [{ type: 'pass', cards: [h[0], h[1], s.hands.b[0]] }, 'not-in-hand'],
    [{ type: 'pass', cards: h.slice(0, 3), x: 1 }, 'bad-move'], [{ type: 'play', card: h[0] }, 'wrong-phase'],
  ]) assert.equal(rules.validate(s, 'a', move), code, JSON.stringify(move));
  assert.equal(rules.validate(s, 'zz', { type: 'pass', cards: h.slice(0, 3) }), 'not-a-player');
});

test('legal cards: opening, first trick, broken hearts, following', () => {
  const hand = ['2C', 'KC', '3H', 'QS', '5D'];
  assert.deepEqual(legalCards(hand, [], { first: true }), ['2C']);
  assert.deepEqual(legalCards(hand, [], {}), ['2C', 'KC', 'QS', '5D']);
  assert.deepEqual(legalCards(hand, [], { broken: true }), hand);
  assert.deepEqual(legalCards(['3H', '9H'], [], {}), ['3H', '9H']);
  assert.deepEqual(legalCards(hand, [{ p: 'a', c: '4C' }], {}), ['2C', 'KC']);
  assert.deepEqual(legalCards(['3H', 'QS', '5D'], [{ p: 'a', c: '4C' }], { first: true }), ['5D']);
  assert.deepEqual(legalCards(['3H', 'QS'], [{ p: 'a', c: '4C' }], { first: true }), ['3H', 'QS']);
  assert.deepEqual(legalCards(['3H', 'QS', '5D'], [{ p: 'a', c: '4C' }], {}), ['3H', 'QS', '5D']);
});

test('scoring and shooting the moon', () => {
  assert.deepEqual(handScores(['a', 'b', 'c'], { a: 3, b: 13, c: 10 }), { points: { a: 3, b: 13, c: 10 }, moon: null });
  assert.deepEqual(handScores(['a', 'b', 'c'], { a: 0, b: 26, c: 0 }), { points: { a: 26, b: 0, c: 26 }, moon: 'b' });
});

test('game reaches the target, lowest total wins, for every table size', () => {
  for (const n of [3, 4, 5]) {
    const s = playGame(n, 11 + n, () => 'medium', { check: n === 4 });
    const r = rules.result(s);
    assert.ok(Math.max(...Object.values(r.scores)) >= 50);
    assert.equal(r.scores[r.winners[0]], Math.min(...Object.values(r.scores)));
    for (const h of s.history) assert.ok([26, 26 * (n - 1)].includes(Object.values(h.points).reduce((a, b) => a + b, 0)));
    assert.equal(rules.validate(s, 'a', { type: 'play', card: '2C' }), 'game-over');
    assert.deepEqual(rules.actors(s), []);
    assert.equal(rules.deadline(s), null);
  }
});

test('determinism: same seed, same game', () => {
  assert.deepEqual(playGame(4, 5, () => 'medium'), playGame(4, 5, () => 'medium'));
});

test('timeouts play a whole game by themselves', () => {
  const rng = seeded(3);
  let s = rules.setup({ players: P.slice(0, 4), options: { target: 50 }, rng, now: 0 });
  let now = 0;
  for (let i = 0; s.phase !== 'over'; i++) {
    assert.ok(i < 3000);
    const d = rules.deadline(s);
    assert.ok(d > now);
    now = d;
    s = rules.onDeadline(s, { rng, now });
  }
  assert.ok(rules.result(s));
  assert.equal(quickPass(['2C', 'QS', 'AH', '3D']).includes('QS'), true);
  assert.ok(TRICK_MS > 0 && ROUND_MS > 0);
});

test('a player leaving is played for; one player left wins', () => {
  const rng = seeded(9);
  let s = start(4, { target: 50 }, 9);
  s = rules.removePlayer(s, 'b', { rng, now: 0 });
  assert.ok(s.sent.b, 'passed for them at once');
  assert.ok(!rules.actors(s).includes('b'));
  assert.equal(rules.validate(s, 'b', { type: 'pass', cards: [] }), 'player-left');
  while (s.phase !== 'over') {
    if (isWait(s) ) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    assert.notEqual(id, 'b');
    s = rules.apply(s, id, botMove(rules.view(s, id), id, 'medium', rng).move, { rng, now: 0 });
  }
  let t = start(3);
  t = rules.removePlayer(t, 'a', { rng, now: 0 });
  t = rules.removePlayer(t, 'c', { rng, now: 0 });
  assert.deepEqual(rules.result(t).winners, ['b']);
  assert.equal(rules.removePlayer(t, 'b', { rng, now: 0 }), t);
});

test('bots answer within 100 ms and only when asked', () => {
  const rng = seeded(21);
  let s = start(4, {}, 21);
  const times = [];
  for (let i = 0; i < 60; i++) {
    if (isWait(s)) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const t0 = performance.now();
    const b = botMove(rules.view(s, id), id, 'hard', rng);
    times.push(performance.now() - t0);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
  }
  // The search stops on a time budget; the median keeps a busy test machine from failing this.
  times.sort((x, y) => x - y);
  const median = times[times.length >> 1];
  assert.ok(median < 100, `median hard move ${median.toFixed(0)} ms`);
  assert.equal(botMove(rules.view(s, null), 'nobody', 'hard', rng), null);
});

test('hard beats random play', () => {
  const rng = seeded(4);
  let hard = 0;
  let rest = 0;
  for (let g = 0; g < 8; g++) {
    let s = start(4, {}, 100 + g);
    const me = P[g % 4];
    while (s.phase !== 'roundEnd') {
      if (s.phase === 'trick') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
      const id = rules.actors(s)[0];
      const v = rules.view(s, id);
      let move;
      if (id === me) move = botMove(v, id, 'hard', rng, { mc: { samples: 12, budgetMs: Infinity } }).move;
      else if (v.phase === 'pass') move = { type: 'pass', cards: [...v.hand].sort(() => rng() - 0.5).slice(0, 3) };
      else move = { type: 'play', card: v.legal[Math.floor(rng() * v.legal.length)] };
      s = rules.apply(s, id, move, { rng, now: 0 });
    }
    hard += s.history[0].points[me];
    rest += P.slice(0, 4).filter(x => x !== me).reduce((a, x) => a + s.history[0].points[x], 0) / 3;
  }
  assert.ok(hard < rest, `${hard} vs ${rest}`);
});

test('moon rule can take 26 off the shooter instead', () => {
  assert.deepEqual(handScores(['a', 'b', 'c'], { a: 0, b: 26, c: 0 }, 'subtract'), { points: { a: 0, b: -26, c: 0 }, moon: 'b' });
  assert.equal(start(4, { moon: 'subtract' }).moon, 'subtract');
  assert.equal(start(4, { moon: 'nope' }).moon, 'add');
  assert.equal(rules.view(start(4), 'a').moon, 'add');
});
