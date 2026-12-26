// node --test games/chaupar/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, {
  BASE, HOME, LAST, PATHS, CYCLE, CASTLES, THROWS, throwOdds, cellOf, isCastle, legalPieces, landing, AWAY_AFTER, AWAY_MS,
} from './index.js';
import { botMove } from './bot.js';
import { playGame, greedyPick, randomPick, heuristicPick, mulberry32 } from '../../tools/train-chaupar.mjs';
import policy from './policy.json' with { type: 'json' };

// rng that makes `up` shells (of n) land mouth up, then all down.
const shellsUp = (up, n = 6) => { const q = []; for (let k = 0; k < n; k++) q.push(k < up ? 0.1 : 0.9); return () => (q.length ? q.shift() : 0.9); };
// rng for a given value with six shells.
const valueRng = (v, n = 6) => shellsUp(THROWS[n].values.indexOf(v), n);
const setup = (players = ['a', 'b'], options = {}) => game.setup({ players, options, rng: () => 0, now: 0 });
function withPieces(s, map, turn = s.turn) {
  const t = JSON.parse(JSON.stringify(s));
  Object.assign(t.pieces, map);
  t.turn = turn; t.phase = 'throw'; t.legal = []; t.throw = null;
  return t;
}
const thr = (s, pid, v, now = 1000) => game.apply(s, pid, { type: 'throw' }, { rng: valueRng(v, s.options.shells), now });
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

test('cloth geometry: 83-square paths inside the cross, shared outer loop, 12 castles', () => {
  assert.equal(CYCLE.length, 68);
  assert.equal(new Set(CYCLE.map(([x, y]) => x * 19 + y)).size, 68);
  for (let arm = 0; arm < 4; arm++) {
    const p = PATHS[arm];
    assert.equal(p.length, 83);
    for (const [x, y] of p) assert.ok((x >= 8 && x <= 10) || (y >= 8 && y <= 10));
    assert.deepEqual(p[7], p[75]); // the end of the middle column is visited going out and coming back
    // every step is to a neighbour (orthogonal, or diagonal round a charkoni corner)
    for (let i = 1; i < p.length; i++) assert.ok(Math.max(Math.abs(p[i][0] - p[i - 1][0]), Math.abs(p[i][1] - p[i - 1][1])) === 1 || i === 75);
  }
  assert.equal(CASTLES.length, 12);
  for (const c of CASTLES) assert.ok(isCastle(c[0] * 19 + c[1]));
});

test('throw tables add up and grace throws are 6/10/25 and 10/25/30', () => {
  for (const n of [6, 7]) {
    let sum = 0;
    for (const [, p] of throwOdds(n)) sum += p;
    assert.ok(Math.abs(sum - 1) < 1e-12);
  }
  assert.deepEqual(THROWS[6].grace, [6, 10, 25]);
  assert.equal(throwOdds(6).get(25), 1 / 64);
  assert.equal(throwOdds(7).get(30), 7 / 128);
});

test('a waiting piece enters only on a grace throw, and grace throws again', () => {
  let s = setup();
  s = thr(s, 'a', 3);
  assert.equal(s.turn, 'b');
  assert.equal(s.lastThrow.pass, true);
  s = setup();
  s = thr(s, 'a', 10); // all waiting: one distinct move, played for the player
  assert.equal(s.pieces.a[0], 0);
  assert.equal(s.lastMove.enter, true);
  assert.equal(s.turn, 'a');
  assert.equal(s.phase, 'throw');
  // a grace throw with a piece out: choose between entering and moving 25
  s = thr(s, 'a', 25);
  assert.equal(s.phase, 'move');
  assert.deepEqual(s.legal, [0, 1]);
  s = game.apply(s, 'a', { type: 'move', piece: 0 }, { now: 1 });
  assert.equal(s.pieces.a[0], 25);
  assert.equal(s.turn, 'a'); // grace: throws again
  s = thr(s, 'a', 3);
  assert.equal(s.pieces.a[0], 28);
  assert.equal(s.turn, 'b');
});

test('capture sends pieces home and earns a throw; castles are safe and cannot be landed on', () => {
  const s0 = setup();
  // a on its outer square 20, b (arm 2) placed on the same physical square as a's 23
  const target = cellOf(0, 23);
  const bPos = PATHS[2].findIndex(([x, y]) => x * 19 + y === target);
  assert.ok(bPos > 0 && !isCastle(target));
  let s = withPieces(s0, { a: [20, BASE, BASE, BASE], b: [bPos, BASE, BASE, BASE] }, 'a');
  s = thr(s, 'a', 3);
  assert.equal(s.pieces.a[0], 23);
  assert.equal(s.pieces.b[0], BASE);
  assert.equal(s.lastMove.captured.length, 1);
  assert.equal(s.turn, 'a');
  // castle held by b: a may not land there
  const castlePos = PATHS[0].findIndex(([x, y], i) => i > 8 && i < 75 && isCastle(x * 19 + y));
  const ck = cellOf(0, castlePos);
  const bOn = PATHS[2].findIndex(([x, y], i) => i > 7 && x * 19 + y === ck);
  s = withPieces(s0, { a: [castlePos - 3, castlePos - 4, BASE, BASE], b: [bOn, BASE, BASE, BASE] }, 'a');
  assert.equal(landing(s, 'a', 0, 3, false), null);
  s = thr(s, 'a', 3); // only piece 1 can move
  assert.equal(s.pieces.a[1], castlePos - 1);
  assert.equal(s.pieces.b[0], bOn);
});

test('teams: partners never capture each other and win together', () => {
  const P = ['a', 'b', 'c', 'd'];
  const s0 = setup(P, { teams: 'on' });
  assert.deepEqual(s0.team, { a: 0, b: 1, c: 0, d: 1 });
  const key = cellOf(0, 23);
  const cPos = PATHS[2].findIndex(([x, y]) => x * 19 + y === key);
  let s = withPieces(s0, { a: [20, BASE, BASE, BASE], c: [cPos, BASE, BASE, BASE] }, 'a');
  s = thr(s, 'a', 3);
  assert.equal(s.pieces.c[0], cPos);
  assert.equal(s.lastMove.captured.length, 0);
  // a finishes but c has not: the game goes on and a is skipped
  s = withPieces(s0, { a: [HOME, HOME, HOME, 80], c: [BASE, BASE, BASE, BASE] }, 'a');
  s = thr(s, 'a', 3);
  assert.equal(s.phase, 'throw');
  assert.equal(s.turn, 'b');
  s = withPieces(s0, { a: [HOME, HOME, HOME, 80], c: [HOME, HOME, HOME, HOME] }, 'a');
  s = thr(s, 'a', 3);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['a', 'c']);
  // teams are only for four players
  assert.equal(setup(['a', 'b'], { teams: 'on' }).team, null);
});

test('exact finish; no stopping next to home', () => {
  const s0 = setup();
  let s = withPieces(s0, { a: [78, BASE, BASE, BASE] }, 'a');
  assert.equal(landing(s, 'a', 0, 4, false), null); // 82 is the last square: never stop there
  assert.equal(landing(s, 'a', 0, 6, false), null); // overshoot
  assert.equal(landing(s, 'a', 0, 5, false), HOME);
  s = thr(s, 'a', 5);
  assert.equal(s.pieces.a[0], HOME);
  assert.equal(LAST, 82);
  s = withPieces(s0, { a: [HOME, HOME, HOME, 79] }, 'a');
  s = thr(s, 'a', 4);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['a']);
  assert.equal(game.result(s).scores.a, 4);
});

test('two pieces and seven shells options', () => {
  const s = setup(['a', 'b', 'c'], { pieces: 2, shells: 7 });
  assert.equal(s.pieces.a.length, 2);
  assert.deepEqual(Object.values(s.arms), [0, 1, 2]);
  const t = game.apply(s, 'a', { type: 'throw' }, { rng: shellsUp(6, 7), now: 1 });
  assert.equal(t.lastThrow.value, 30);
  assert.equal(t.lastThrow.shells.length, 7);
  assert.throws(() => setup(['a', 'b'], { pieces: 3 }), /bad-option-pieces/);
  assert.throws(() => setup(['a', 'b'], { shells: 5 }), /bad-option-shells/);
  assert.throws(() => setup(['a', 'b'], { teams: 'yes' }), /bad-option-teams/);
  assert.throws(() => setup(['a', 'b'], { turnTime: 999 }), /bad-option-turnTime/);
  assert.throws(() => setup(['a']), /bad-players/);
  assert.throws(() => setup(['a', 'a']), /bad-players/);
  assert.throws(() => setup(['a', 'b', 'c', 'd', 'e']), /bad-players/);
});

test('timeouts: auto throw and move; three in a row mark away with a short clock', () => {
  let s = setup();
  assert.equal(game.deadline(s), 15000);
  s = withPieces(s, { a: [5, 10, BASE, BASE] }, 'a');
  s.deadline = 15000;
  s = game.onDeadline(s, { rng: valueRng(3), now: 15000 });
  assert.equal(s.lastThrow.auto, true);
  assert.equal(s.turn, 'b');
  assert.equal(s.pieces.a[1], 13); // simple choice moves the leader
  let t = setup();
  for (let k = 0; k < AWAY_AFTER; k++) {
    t = withPieces(t, {}, 'a');
    t = game.onDeadline(t, { rng: valueRng(3), now: 1000 });
  }
  assert.equal(t.away.a, true);
  t = withPieces(t, {}, 'a');
  t = game.onDeadline(t, { rng: valueRng(10), now: 5000 }); // grace: enters and keeps the turn
  assert.equal(t.turn, 'a');
  assert.equal(t.deadline, 5000 + AWAY_MS);
  // acting clears it
  t = game.apply(t, 'a', { type: 'throw' }, { rng: valueRng(3), now: 6000 });
  assert.equal(t.away.a, false);
});

test('a player leaving: pieces leave, turn moves on, last side wins', () => {
  let s = setup(['a', 'b', 'c']);
  s = game.removePlayer(s, 'a', { now: 10 });
  assert.equal(s.pieces.a, null);
  assert.equal(s.turn, 'b');
  assert.equal(s.phase, 'throw');
  s = game.removePlayer(s, 'c', { now: 20 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['b']);
  // teams: one partner leaving keeps the team in
  let t = setup(['a', 'b', 'c', 'd'], { teams: 'on' });
  t = game.removePlayer(t, 'a');
  assert.equal(t.phase, 'throw');
  t = game.removePlayer(t, 'c');
  assert.equal(t.phase, 'over');
  assert.deepEqual(game.result(t).winners, ['b', 'd']);
  assert.equal(game.removePlayer(t, 'b'), t);
});

test('hostile input is rejected', () => {
  const s = setup();
  for (const m of [null, 5, 'throw', [], {}, { type: 'x' }, { type: 'throw', extra: 1 }, { type: 'move' }]) {
    assert.ok(game.validate(s, 'a', m));
  }
  assert.equal(game.validate(s, 'b', { type: 'throw' }), 'not-your-turn');
  assert.equal(game.validate(s, 'z', { type: 'throw' }), 'not-a-player');
  assert.equal(game.validate(s, 'a', { type: 'move', piece: 0 }), 'throw-first');
  let t = withPieces(s, { a: [5, 10, BASE, BASE] }, 'a');
  t = thr(t, 'a', 3);
  for (const piece of [-1, 4, 1.5, '0', null, NaN]) assert.ok(game.validate(t, 'a', { type: 'move', piece }));
  assert.equal(game.validate(t, 'a', { type: 'move', piece: 2 }), 'piece-cannot-move');
  assert.equal(game.validate(t, 'a', { type: 'throw' }), 'not-throw-phase');
  assert.throws(() => game.apply(t, 'b', { type: 'throw' }), /not-your-turn/);
});

test('purity, determinism and JSON state', () => {
  const run = (seed) => {
    const rng = mulberry32(seed);
    let s = setup(['a', 'b', 'c', 'd'], { pieces: 2 });
    for (let k = 0; k < 400 && s.phase !== 'over'; k++) {
      deepFreeze(s);
      const before = JSON.stringify(s);
      const pid = game.actors(s)[0];
      const mv = s.phase === 'throw' ? { type: 'throw' } : { type: 'move', piece: s.legal[0] };
      const n = game.apply(s, pid, mv, { rng, now: k });
      assert.equal(JSON.stringify(s), before);
      s = JSON.parse(JSON.stringify(n));
    }
    return JSON.stringify(s);
  };
  assert.equal(run(3), run(3));
});

test('view shape: public, copies, no state leak', () => {
  const s = setup(['a', 'b', 'c', 'd'], { teams: 'on' });
  const v = game.view(s, 'a');
  for (const k of ['phase', 'players', 'arms', 'team', 'pieces', 'turn', 'legal', 'lastThrow', 'shells', 'pieceCount', 'deadline']) assert.ok(k in v, k);
  assert.ok(!('timeouts' in v) && !('options' in v));
  v.pieces.a[0] = 50;
  assert.equal(s.pieces.a[0], BASE);
  assert.deepEqual(game.view(s, null), game.view(s, 'b'));
  assert.deepEqual(game.actors(s), ['a']);
});

test('bots: always legal, fast, think time in range', () => {
  const rng = mulberry32(9);
  for (const diff of ['easy', 'medium', 'hard']) {
    let s = setup(['a', 'b', 'c'], { pieces: 2, shells: 7 });
    let worst = 0;
    for (let k = 0; k < 3000 && s.phase !== 'over'; k++) {
      const pid = s.turn;
      const t0 = performance.now();
      const { move, thinkMs } = botMove(game.view(s, pid), pid, diff, rng);
      worst = Math.max(worst, performance.now() - t0);
      assert.equal(game.validate(s, pid, move), null);
      assert.ok(thinkMs >= 400 && thinkMs <= 2500);
      s = game.apply(s, pid, move, { rng, now: k });
    }
    assert.ok(worst < 100, `${diff} ${worst} ms`);
  }
  assert.equal(botMove(game.view(setup(), 'b'), 'b', 'hard').move, null);
});

test('hard bot win rates over 200 heads-up games (four pieces: vs random > 72%, vs medium > 52%; two pieces vs random > 52%)', () => {
  const rate = (opp, seed, options = {}) => {
    const rng = mulberry32(seed);
    let wins = 0;
    for (let g = 0; g < 200; g++) {
      const seat = g % 2;
      const pickers = [0, 1].map((i) => (i === seat ? greedyPick(policy.weights) : opp(rng)));
      const s = playGame(pickers, rng, options);
      if (s.winners.includes('p' + seat)) wins++;
    }
    return wins / 200;
  };
  // Cowrie throws decide a lot: the margins are what a better player gets, not a sure win.
  const vsRandom = rate((r) => randomPick(r), 11, { pieces: 4 });
  const vsMedium = rate(() => heuristicPick, 13, { pieces: 4 });
  const vsRandom2 = rate((r) => randomPick(r), 12, { pieces: 2 });
  console.log('chaupar hard win rate', { vsRandom, vsMedium, vsRandom2 });
  assert.ok(vsRandom > 0.72, `vs random ${vsRandom}`);
  assert.ok(vsMedium > 0.52, `vs medium ${vsMedium}`);
  assert.ok(vsRandom2 > 0.52, `two pieces vs random ${vsRandom2}`);
});

test('policy.json is small and complete', () => {
  const size = fs.statSync(new URL('./policy.json', import.meta.url)).size;
  assert.ok(size < 60000);
  assert.equal(policy.weights.length, policy.features.length);
});
