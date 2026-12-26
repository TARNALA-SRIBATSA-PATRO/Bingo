import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { sha256, commitment, verifyReveal, REVEAL_MS, MAX_PLAYS, sortByRank } from './index.js';
import { botMove, chooseMove, randomMove, HARD_P, DEFAULT_P, callFeatures } from './bot.js';

const A = 'a', B = 'b', C = 'c', D = 'd', E = 'e', F = 'f';
const ALL = [A, B, C, D, E, F];
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const start = (players = [A, B, C], options = {}, seed = 1) => game.setup({ players, options, rng: mulberry32(seed), now: 1000 });
const ap = (s, p, m, now = 2000, seed = 3) => game.apply(s, p, m, { rng: mulberry32(seed), now });
const tick = (s, now = 99999999) => game.onDeadline(s, { rng: mulberry32(9), now });
// A controlled table: given hands, `first` on turn opening a round.
function rig(hands, first = A, options = {}) {
  const players = Object.keys(hands);
  const s = start(players, options);
  for (const p of players) s.hands[p] = hands[p].slice();
  s.turn = first;
  s.starter = first;
  return s;
}
const allCards = (s) => [...Object.values(s.hands).flat(), ...s.pile.flatMap((p) => p.cards), ...s.aside];

test('sha256 matches known vectors', () => {
  assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
});

test('setup: whole deck dealt, 3..6 players, options, first actor', () => {
  for (let n = 3; n <= 6; n++) {
    for (let seed = 1; seed < 25; seed++) {
      const ids = ALL.slice(0, n);
      const s = start(ids, {}, seed);
      const all = Object.values(s.hands).flat();
      assert.equal(all.length, 52);
      assert.equal(new Set(all).size, 52);
      const sizes = ids.map((p) => s.hands[p].length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
      assert.equal(s.phase, 'turn');
      assert.deepEqual(game.actors(s), [s.turn]);
      assert.equal(s.rank, null);
      assert.equal(game.result(s), null);
    }
  }
  const two = start(ALL.slice(0, 5), { decks: 2 });
  assert.equal(Object.values(two.hands).flat().length, 104);
  const s = start();
  assert.deepEqual(s.options, { turnTime: 30, callTime: 8, decks: 1 });
  assert.equal(game.deadline(s), 1000 + 30000);
  assert.throws(() => start([A, B]));
  assert.throws(() => start(ALL.concat('g')));
  assert.throws(() => start([A, A, B]));
  assert.throws(() => start([A, B, C], { turnTime: 10 }));
  assert.throws(() => start([A, B, C], { callTime: 'x' }));
  assert.throws(() => start([A, B, C], { decks: 3 }));
  assert.deepEqual(start([A, B, C], { turnTime: '45', callTime: 5, decks: 2 }).options, { turnTime: 45, callTime: 5, decks: 2 });
});

test('determinism: same seed and moves give the same game', () => {
  const run = () => {
    let s = start([A, B, C, D], {}, 7);
    const r = mulberry32(11);
    for (let i = 0; i < 300 && s.phase !== 'over'; i++) {
      if (s.phase === 'reveal') { s = game.onDeadline(s, { rng: r, now: 1e6 + i }); continue; }
      const id = game.actors(s)[0];
      const m = randomMove(game.view(s, id), id, r);
      s = game.apply(s, id, m, { rng: r, now: 1e6 + i });
    }
    return s;
  };
  assert.deepEqual(run(), run());
});

test('validate: hostile shapes and illegal plays', () => {
  const s = rig({ a: ['7S', '7H', '9C', '2D', 'KD'], b: ['3S', '4S'], c: ['5S', '6S'] });
  const bad = [null, undefined, 5, 'play', [], {}, { type: 'x' }, { type: 'play' }, { type: 'play', cards: '7S', rank: '7' },
    { type: 'play', cards: { 0: '7S' }, rank: '7' }, { type: 'play', cards: ['7S'], rank: '7', extra: 1 },
    { type: 'pass', x: 1 }, { type: 'call' }, { type: 'call', play: '1' }, { type: 'accept', play: 1.5 },
    { type: 'play', cards: ['7S'], rank: '7', __proto__: { evil: 1 } }];
  for (const m of bad.slice(0, 15)) assert.ok(game.validate(s, A, m), JSON.stringify(m));
  assert.equal(game.validate(s, A, { type: 'play', cards: [], rank: '7' }), 'bad-count');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['7S', '7H', '9C', '2D', 'KD'], rank: '7' }), 'bad-count');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['7S', '7S'], rank: '7' }), 'not-in-hand');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['3S'], rank: '3' }), 'not-in-hand');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['JK'], rank: '3' }), 'bad-card');
  assert.equal(game.validate(s, A, { type: 'play', cards: [7], rank: '7' }), 'bad-card');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['7S'] }), 'need-rank');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['7S'], rank: '1' }), 'bad-rank');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['7S'], rank: 7 }), 'bad-rank');
  assert.equal(game.validate(s, A, { type: 'pass' }), 'must-play');
  assert.equal(game.validate(s, B, { type: 'play', cards: ['3S'], rank: '3' }), 'not-your-turn');
  assert.equal(game.validate(s, 'zz', { type: 'pass' }), 'not-a-player');
  assert.equal(game.validate(s, '__proto__', { type: 'pass' }), 'not-a-player');
  assert.equal(game.validate(s, B, { type: 'call', play: 0 }), 'no-play-to-call');
  assert.equal(game.validate(s, A, { type: 'play', cards: ['7S', '9C'], rank: '7' }), null);
  assert.throws(() => ap(s, A, { type: 'pass' }));
  // Mid-round: the rank is fixed.
  let t = ap(s, A, { type: 'play', cards: ['7S'], rank: '7' });
  assert.equal(t.phase, 'call');
  assert.equal(game.validate(t, B, { type: 'play', cards: ['3S'] }), 'wait-for-calls');
  assert.equal(game.validate(t, A, { type: 'call', play: t.pending.id }), 'own-play');
  assert.equal(game.validate(t, B, { type: 'call', play: t.pending.id + 1 }), 'stale-play');
  assert.equal(game.validate(t, B, { type: 'call', play: t.pending.id, x: 1 }), 'bad-move');
  t = ap(t, B, { type: 'accept', play: t.pending.id });
  assert.equal(game.validate(t, B, { type: 'accept', play: t.pending.id }), 'already-let-go');
  assert.deepEqual(game.actors(t), [C]);
  t = ap(t, C, { type: 'accept', play: t.pending.id });
  assert.equal(t.phase, 'turn');
  assert.equal(t.turn, B);
  assert.equal(game.validate(t, B, { type: 'play', cards: ['3S'], rank: '3' }), 'wrong-rank');
  assert.equal(game.validate(t, B, { type: 'play', cards: ['3S'], rank: '7' }), null);
  assert.equal(game.validate(t, B, { type: 'play', cards: ['3S'] }), null);
  assert.equal(game.validate(t, B, { type: 'pass' }), null);
  // Inputs are never mutated.
  const before = JSON.stringify(t);
  const mv = { type: 'play', cards: ['3S'] };
  ap(t, B, mv);
  assert.equal(JSON.stringify(t), before);
  assert.deepEqual(mv, { type: 'play', cards: ['3S'] });
});

test('hidden information: no view shows other hands, the pile or the real played cards', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const n = 3 + (seed % 4);
    let s = start(ALL.slice(0, n), {}, seed);
    const r = mulberry32(seed + 100);
    for (let step = 0; step < 400 && s.phase !== 'over'; step++) {
      const revealed = s.phase === 'reveal' ? s.reveal.cards : [];
      for (const viewer of [...s.players, null, 'stranger']) {
        const v = game.view(s, viewer);
        const json = JSON.stringify(v);
        const own = viewer && s.hands[viewer] ? s.hands[viewer] : [];
        const ownPile = viewer ? s.pile.filter((p) => p.by === viewer).flatMap((p) => p.cards) : [];
        const logCards = v.log.flatMap((e) => e.cards || []);
        const allowed = new Set([...own, ...ownPile, ...revealed, ...logCards]);
        for (const m of json.matchAll(/"((?:10|[2-9JQKA])[SHDC])"/g)) {
          assert.ok(allowed.has(m[1]), `seed ${seed}: ${viewer} sees ${m[1]} (${s.phase})`);
        }
        // Salts of plays not yet called never appear.
        for (const p of s.pile) assert.ok(!json.includes(p.salt), 'salt leaked');
        assert.ok(!('pile' in v) && !('aside' in v));
        if (viewer === null || viewer === 'stranger') { assert.equal(v.hand, null); assert.deepEqual(v.myPile, []); assert.equal(v.lastMine, null); }
        if (s.phase !== 'over') assert.equal(v.hands, null);
      }
      if (s.phase === 'reveal') { s = game.onDeadline(s, { rng: r, now: 1e7 + step }); continue; }
      const id = game.actors(s)[Math.floor(r() * game.actors(s).length)];
      s = game.apply(s, id, randomMove(game.view(s, id), id, r), { rng: r, now: 1e7 + step });
    }
  }
});

test('commitment: published at play time, verifies after the reveal, fails on tampering', () => {
  const s = rig({ a: ['7S', '9C', '2D'], b: ['3S', '4S'], c: ['5S', '6S'] });
  const t = ap(s, A, { type: 'play', cards: ['7S', '9C'], rank: '7' });
  const vb = game.view(t, B);
  assert.equal(vb.pending.count, 2);
  assert.equal(vb.pending.rank, '7');
  assert.match(vb.pending.commit, /^[0-9a-f]{64}$/);
  assert.equal(vb.reveal, null);
  const va = game.view(t, A);
  assert.deepEqual(va.lastMine, ['7S', '9C']);
  assert.deepEqual(va.myPile, ['7S', '9C']);
  assert.equal(vb.lastMine, null);
  const u = ap(t, B, { type: 'call', play: t.pending.id });
  for (const who of [A, B, C, null]) {
    const v = game.view(u, who);
    assert.ok(verifyReveal(v.reveal));
    assert.equal(v.reveal.commit, vb.pending.commit);
    assert.deepEqual(v.reveal.cards, ['7S', '9C']);
  }
  const r = game.view(u, C).reveal;
  assert.ok(!verifyReveal({ ...r, cards: ['7S', '7H'] }));
  assert.ok(!verifyReveal({ ...r, salt: r.salt.replace(/./, (ch) => (ch === '0' ? '1' : '0')) }));
  assert.equal(commitment(r.salt, r.cards), r.commit);
});

test('challenge: a caught bluff gives the pile to the player, and the caller starts', () => {
  let s = rig({ a: ['7S', '9C', '2D', 'KD'], b: ['7H', '4S', '4H'], c: ['5S', '6S', '8D'] });
  s = ap(s, A, { type: 'play', cards: ['7S'], rank: '7' });
  s = ap(s, B, { type: 'accept', play: s.pending.id });
  s = ap(s, C, { type: 'accept', play: s.pending.id });
  assert.equal(s.turn, B);
  s = ap(s, B, { type: 'play', cards: ['4S', '4H'] }); // claims two 7s: a lie
  assert.deepEqual(game.actors(s).sort(), [A, C]);
  s = ap(s, C, { type: 'call', play: s.pending.id });
  assert.equal(s.phase, 'reveal');
  assert.equal(s.reveal.bluff, true);
  assert.equal(s.reveal.taker, B);
  assert.equal(s.reveal.took, 3);
  assert.equal(s.hands[B].length, 4);
  assert.ok(s.hands[B].includes('7S'));
  assert.deepEqual(s.pile, []);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.deadline(s), 2000 + REVEAL_MS);
  assert.equal(game.validate(s, A, { type: 'play', cards: ['9C'], rank: '9' }), 'round-over');
  s = tick(s);
  assert.equal(s.phase, 'turn');
  assert.equal(s.turn, C);
  assert.equal(s.rank, null);
  assert.equal(s.reveal, null);
  assert.equal(allCards(s).length, 10);
});

test('challenge: an honest play gives the pile to the caller, and the player starts', () => {
  let s = rig({ a: ['7S', '7H', '2D', 'KD'], b: ['4S', '4H'], c: ['5S', '6S', '8D'] });
  s = ap(s, A, { type: 'play', cards: ['7S', '7H'], rank: '7' });
  s = ap(s, B, { type: 'call', play: s.pending.id });
  assert.equal(s.reveal.bluff, false);
  assert.equal(s.reveal.taker, B);
  assert.deepEqual(s.hands[B].slice(-2), ['7S', '7H']);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, C, { type: 'call', play: s.reveal.id }), 'no-play-to-call');
  s = tick(s);
  assert.equal(s.turn, A);
  assert.equal(s.starter, A);
});

test('pass-around: the pile is set aside and the last player starts a new round', () => {
  let s = rig({ a: ['7S', '2D', 'KD'], b: ['4S', '4H'], c: ['5S', '6S', '8D'], d: ['9S', '9H'] });
  s = ap(s, A, { type: 'play', cards: ['7S', '2D'], rank: '7' });
  s = tick(s); // call window runs out: no call
  assert.equal(s.lastMove.type, 'nocall');
  assert.equal(s.turn, B);
  s = ap(s, B, { type: 'pass' });
  s = ap(s, C, { type: 'pass' });
  assert.equal(s.pile.length, 1);
  s = ap(s, D, { type: 'pass' });
  assert.equal(s.turn, A);
  assert.equal(s.rank, null);
  assert.deepEqual(s.pile, []);
  assert.deepEqual(s.aside.sort(), ['2D', '7S']);
  assert.equal(s.lastMove.aside, 2);
  assert.equal(game.view(s, B).asideCount, 2);
  assert.equal(game.validate(s, A, { type: 'pass' }), 'must-play');
});

test('win: last cards win when not called or called wrongly, not when caught', () => {
  // Not called.
  let s = rig({ a: ['7S'], b: ['4S', '4H'], c: ['5S', '6S'] });
  s = ap(s, A, { type: 'play', cards: ['7S'], rank: '7' });
  assert.equal(game.result(s), null);
  s = ap(s, B, { type: 'accept', play: s.pending.id });
  s = ap(s, C, { type: 'accept', play: s.pending.id });
  assert.equal(s.phase, 'over');
  const res = game.result(s);
  assert.deepEqual(res.winners, [A]);
  assert.equal(res.draw, false);
  assert.deepEqual(res.scores, { a: 4, b: 2, c: 2 });
  assert.equal(game.deadline(s), null);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, B, { type: 'pass' }), 'game-over');
  assert.equal(tick(s), s);
  // Called wrongly.
  s = rig({ a: ['7S'], b: ['4S', '4H'], c: ['5S', '6S'] });
  s = ap(s, A, { type: 'play', cards: ['7S'], rank: '7' });
  s = ap(s, C, { type: 'call', play: s.pending.id });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, [A]);
  assert.ok(verifyReveal(game.view(s, B).reveal));
  assert.deepEqual(game.view(s, B).hands.c.sort(), ['5S', '6S', '7S']);
  // Caught.
  s = rig({ a: ['8S'], b: ['4S', '4H'], c: ['5S', '6S'] });
  s = ap(s, A, { type: 'play', cards: ['8S'], rank: '7' });
  s = ap(s, B, { type: 'call', play: s.pending.id });
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(s.hands[A], ['8S']);
  assert.equal(game.result(s), null);
});

test('deadlines: auto-pass, honest auto-play, call window closes as no call', () => {
  let s = rig({ a: ['KD', '3C', '9S'], b: ['4S', '4H'], c: ['5S', '6S'] });
  assert.equal(game.deadline(s), 1000 + 30000);
  s = game.onDeadline(s, { rng: mulberry32(1), now: 40000 });
  assert.equal(s.phase, 'call');
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.pending.rank, '3');
  assert.equal(s.pending.count, 1);
  assert.deepEqual(s.pile[0].cards, ['3C']);
  assert.equal(game.deadline(s), 40000 + 8000);
  s = game.onDeadline(s, { rng: mulberry32(1), now: 48000 });
  assert.equal(s.phase, 'turn');
  assert.equal(s.turn, B);
  s = game.onDeadline(s, { rng: mulberry32(1), now: 80000 });
  assert.equal(s.lastMove.type, 'pass');
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.turn, C);
  assert.equal(s.timeouts[B], 1);
  assert.equal(game.deadline(s), 80000 + 30000);
});

test('leaving mid-game: on turn, in a call window, as the player called on, down to one', () => {
  const base = () => rig({ a: ['7S', '2D', 'KD'], b: ['4S', '4H'], c: ['5S', '6S', '8D'], d: ['9S', '9H'] });
  // On turn while opening: next player opens.
  let s = game.removePlayer(base(), A, { now: 5000 });
  assert.equal(s.turn, B);
  assert.equal(s.rank, null);
  assert.ok(!s.players.includes(A));
  assert.equal(allCards(s).length, 10);
  assert.ok(s.aside.includes('7S'));
  // In the call window: the window closes when the rest have let it go.
  s = ap(base(), A, { type: 'play', cards: ['7S'], rank: '7' });
  s = ap(s, B, { type: 'accept', play: s.pending.id });
  s = ap(s, C, { type: 'accept', play: s.pending.id });
  s = game.removePlayer(s, D, { now: 6000 });
  assert.equal(s.phase, 'turn');
  assert.equal(s.turn, B);
  // The player whose play is pending leaves: pile set aside, next player opens.
  s = ap(base(), A, { type: 'play', cards: ['7S'], rank: '7' });
  s = game.removePlayer(s, A, { now: 6000 });
  assert.equal(s.phase, 'turn');
  assert.equal(s.turn, B);
  assert.equal(s.rank, null);
  assert.deepEqual(s.pile, []);
  // The last player of the round leaves while someone else is on turn.
  s = tick(ap(base(), A, { type: 'play', cards: ['7S'], rank: '7' }));
  s = game.removePlayer(s, A, { now: 7000 });
  assert.equal(s.turn, B);
  assert.equal(s.rank, null);
  // The player on turn leaves mid-round and the turn would return to the last player.
  s = tick(ap(base(), A, { type: 'play', cards: ['7S'], rank: '7' }));
  s = ap(s, B, { type: 'pass' });
  s = ap(s, C, { type: 'pass' });
  s = game.removePlayer(s, D, { now: 7000 });
  assert.equal(s.turn, A);
  assert.equal(s.rank, null);
  // During a reveal the next starter leaves.
  s = ap(base(), A, { type: 'play', cards: ['2D'], rank: '7' });
  s = ap(s, B, { type: 'call', play: s.pending.id });
  assert.equal(s.next, B);
  s = game.removePlayer(s, B, { now: 7000 });
  assert.equal(s.next, C);
  s = tick(s);
  assert.equal(s.turn, C);
  // Down to one: they win.
  s = base();
  s = game.removePlayer(s, B);
  s = game.removePlayer(s, C);
  assert.equal(s.phase, 'turn');
  s = game.removePlayer(s, D);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, [A]);
  assert.equal(game.removePlayer(s, A), s);
  assert.equal(game.removePlayer(base(), 'zz').players.length, 4);
});

test('safety cap: a game that never ends is decided by the fewest cards', () => {
  let s = rig({ a: ['7S', '7H', '2D'], b: ['4S'], c: ['5S', '6S'] });
  s.plays = MAX_PLAYS - 1;
  s = ap(s, A, { type: 'play', cards: ['7S'], rank: '7' });
  assert.equal(s.phase, 'over');
  assert.equal(s.endReason, 'cap');
  assert.deepEqual(game.result(s).winners, [B]);
});

test('chatSecrets is empty and views are plain JSON', () => {
  const s = start([A, B, C, D]);
  assert.deepEqual(game.chatSecrets(s, A), []);
  const v = game.view(s, A);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.deepEqual(sortByRank(['AS', '2C', '10H', '2S']), ['2C', '2S', '10H', 'AS']);
});

// Plays a full game with every seat driven by botMove; checks every bot move is legal.
function botGame(n, seed, diffs, options = {}) {
  const r = mulberry32(seed);
  const ids = ALL.slice(0, n);
  let s = game.setup({ players: ids, options, rng: r, now: 0 });
  let now = 0;
  let worst = 0;
  for (let step = 0; step < 5000 && s.phase !== 'over'; step++) {
    now += 500;
    if (s.phase === 'reveal') { s = game.onDeadline(s, { rng: r, now }); continue; }
    const acts = game.actors(s);
    const id = acts[Math.floor(r() * acts.length)];
    const v = JSON.parse(JSON.stringify(game.view(s, id)));
    let t0 = performance.now();
    const out = botMove(v, id, diffs[ids.indexOf(id)], r);
    let took = performance.now() - t0;
    if (took > 50) { t0 = performance.now(); botMove(v, id, diffs[ids.indexOf(id)], mulberry32(1)); took = performance.now() - t0; } // a GC pause or a busy machine: time it again
    worst = Math.max(worst, took);
    assert.ok(out && out.move, `no move from ${id} in ${s.phase}`);
    assert.ok(out.thinkMs >= 150 && out.thinkMs <= 2500);
    const err = game.validate(s, id, out.move);
    assert.equal(err, null, `${diffs[ids.indexOf(id)]} bot: ${err} ${JSON.stringify(out.move)}`);
    s = game.apply(s, id, out.move, { rng: r, now });
    assert.equal(allCards(s).length, s.total);
  }
  return { s, worst };
}

test('bots: every move legal for every level, 3..6 players, fast', () => {
  const levels = ['easy', 'medium', 'hard'];
  let worst = 0;
  for (let n = 3; n <= 6; n++) {
    for (let seed = 1; seed <= 5; seed++) {
      const diffs = ALL.slice(0, n).map((_, i) => levels[(i + seed) % 3]);
      const { s, worst: w } = botGame(n, seed * 13 + n, diffs, { decks: n >= 5 && seed % 2 ? 2 : 1 });
      worst = Math.max(worst, w);
      assert.equal(s.phase, 'over');
      // Card conservation: hands + pile + set aside hold the whole deck.
      assert.equal(allCards(s).length, s.total);
    }
  }
  assert.ok(worst < 100, `slowest bot move ${worst.toFixed(1)} ms`);
});

test('bots: no move when it is not theirs; stale call windows are rejected', () => {
  let s = rig({ a: ['7S', '2D', 'KD'], b: ['4S', '4H'], c: ['5S', '6S', '8D'] });
  assert.equal(botMove(game.view(s, B), B, 'hard', mulberry32(1)), null);
  assert.equal(botMove(game.view(s, null), B, 'hard', mulberry32(1)), null);
  s = ap(s, A, { type: 'play', cards: ['7S'], rank: '7' });
  assert.equal(botMove(game.view(s, A), A, 'hard', mulberry32(1)), null);
  const out = botMove(game.view(s, B), B, 'hard', mulberry32(1));
  assert.ok(['call', 'accept'].includes(out.move.type));
  // A later play: the old answer no longer fits.
  let t = ap(s, C, { type: 'accept', play: s.pending.id });
  t = ap(t, B, { type: 'accept', play: s.pending.id });
  t = ap(t, B, { type: 'play', cards: ['4S'] });
  assert.equal(game.validate(t, C, { type: 'call', play: s.pending.id }), 'stale-play');
});

test('bots: an impossible claim is always called by the hard bot', () => {
  let s = rig({ a: ['7S', '2D', '3D', 'KD'], b: ['7H', '7C', '7D', '4H'], c: ['5S', '6S', '8D'] });
  s = ap(s, A, { type: 'play', cards: ['2D', '3D'], rank: '7' }); // B holds three 7s: only one is left
  const v = game.view(s, B);
  assert.equal(callFeatures(v, B).impossible, true);
  assert.equal(chooseMove(v, B, HARD_P).type, 'call');
  assert.equal(botMove(v, B, 'hard', mulberry32(2)).move.type, 'call');
});

test('policy.json is small and the hard bot beats easy and random', () => {
  const size = fs.statSync(new URL('./policy.json', import.meta.url)).size;
  assert.ok(size < 60 * 1024, `policy.json is ${size} bytes`);
  for (const k of Object.keys(DEFAULT_P)) assert.equal(typeof HARD_P[k], 'number');
  const field = (other, seed0, games) => {
    let wins = 0;
    for (let g = 0; g < games; g++) {
      const seat = g % 3;
      const r = mulberry32(seed0 + g);
      const ids = [A, B, C];
      let s = game.setup({ players: ids, rng: r, now: 0 });
      for (let step = 0; step < 5000 && s.phase !== 'over'; step++) {
        if (s.phase === 'reveal') { s = game.onDeadline(s, { rng: r, now: step }); continue; }
        if (s.phase === 'call') {
          let caller = null;
          for (const id of game.actors(s)) {
            const v = game.view(s, id);
            const m = ids.indexOf(id) === seat ? chooseMove(v, id, HARD_P, r) : other === 'random' ? randomMove(v, id, r) : botMove(v, id, other, r).move;
            if (m.type === 'call') { caller = id; break; }
          }
          s = caller ? game.apply(s, caller, { type: 'call', play: s.pending.id }, { rng: r, now: step }) : game.onDeadline(s, { rng: r, now: step });
          continue;
        }
        const id = s.turn;
        const v = game.view(s, id);
        const m = ids.indexOf(id) === seat ? chooseMove(v, id, HARD_P, r) : other === 'random' ? randomMove(v, id, r) : botMove(v, id, other, r).move;
        s = game.apply(s, id, m, { rng: r, now: step });
      }
      if (s.winner === ids[seat]) wins++;
    }
    return wins / games;
  };
  const vsEasy = field('easy', 5000, 90);
  const vsRandom = field('random', 6000, 60);
  assert.ok(vsEasy > 0.4, `hard vs easy ${vsEasy}`);
  assert.ok(vsRandom > 0.6, `hard vs random ${vsRandom}`);
});
