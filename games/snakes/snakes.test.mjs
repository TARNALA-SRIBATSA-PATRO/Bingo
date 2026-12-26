import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { LAYOUTS, FINISH, cellPos, jumpsOf } from './index.js';
import { botMove } from './bot.js';

// rng that returns die faces in order: face f -> (f - 1) / 6 + small epsilon.
const dice = (...faces) => { let i = 0; return () => { const f = faces[i++ % faces.length]; return (f - 1) / 6 + 0.01; }; };
const P = ['a', 'b'];
const start = (opts = {}, players = P) => game.setup({ players, options: opts, now: 1000 });
const rollAs = (s, pid, face, now = 2000) => game.apply(s, pid, { type: 'roll' }, { rng: dice(face), now });
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
const at = (s, pos) => { const c = JSON.parse(JSON.stringify(s)); Object.assign(c.positions, pos); return c; };

test('maps are valid', () => {
  for (const [name, L] of Object.entries(LAYOUTS)) {
    const all = [...L.ladders, ...L.snakes];
    const starts = all.map((x) => x[0]);
    const ends = all.map((x) => x[1]);
    assert.equal(new Set(starts).size, starts.length, `${name}: shared start`);
    for (const [f, t] of L.ladders) assert.ok(t > f, `${name}: ladder ${f}->${t} must go up`);
    for (const [f, t] of L.snakes) assert.ok(t < f, `${name}: snake ${f}->${t} must go down`);
    for (const c of [...starts, ...ends]) assert.ok(c > 1 && c < FINISH, `${name}: ${c} on 1 or 100 or off board`);
    for (const e of ends) assert.ok(!starts.includes(e), `${name}: chain at ${e}`);
  }
  assert.ok(LAYOUTS.wild.snakes.length > LAYOUTS.classic.snakes.length);
  const len = (L) => L.snakes.reduce((a, [f, t]) => a + f - t, 0) / L.snakes.length;
  assert.ok(len(LAYOUTS.wild) > len(LAYOUTS.classic), 'wild snakes are longer on average');
});

test('cell numbering is boustrophedon from the bottom-left', () => {
  assert.deepEqual(cellPos(1), { row: 9, col: 0 });
  assert.deepEqual(cellPos(10), { row: 9, col: 9 });
  assert.deepEqual(cellPos(11), { row: 8, col: 9 });
  assert.deepEqual(cellPos(20), { row: 8, col: 0 });
  assert.deepEqual(cellPos(100), { row: 0, col: 0 });
});

test('setup and options', () => {
  const s = start();
  assert.equal(s.turn, 'a');
  assert.deepEqual(s.positions, { a: 0, b: 0 });
  assert.deepEqual(s.options, { layout: 'classic', exactFinish: true, sixBonus: true, turnTime: 10 });
  assert.equal(game.deadline(s), 11000);
  assert.throws(() => start({ layout: 'branded' }), /bad-option-layout/);
  assert.throws(() => start({ turnTime: 15 }), /bad-option-turnTime/);
  assert.throws(() => start({ exactFinish: 'maybe' }), /bad-option-exactFinish/);
  assert.equal(start({ exactFinish: 'false' }).options.exactFinish, false);
  assert.throws(() => game.setup({ players: ['a'] }), /bad-players/);
  assert.throws(() => game.setup({ players: ['a', 'b', 'c', 'd', 'e'] }), /bad-players/);
  assert.throws(() => game.setup({ players: ['a', 'a'] }), /bad-players/);
  assert.equal(start({}, ['a', 'b', 'c', 'd']).players.length, 4);
});

test('movement, path, ladders and snakes', () => {
  let s = start();
  s = rollAs(s, 'a', 3);
  assert.equal(s.positions.a, 3);
  assert.deepEqual(s.lastMove.steps, [1, 2, 3]);
  assert.equal(s.lastMove.jump, null);
  assert.equal(s.turn, 'b');
  assert.equal(s.deadline, 2000 + 10000 + 1500);
  // b lands on 4: ladder to 25
  s = rollAs(s, 'b', 4);
  assert.equal(s.positions.b, 25);
  assert.deepEqual(s.lastMove.steps, [1, 2, 3, 4]);
  assert.deepEqual(s.lastMove.jump, { from: 4, to: 25, kind: 'ladder' });
  // a at 22 rolls 5: snake 27 -> 5
  s = at(s, { a: 22 });
  s = rollAs(s, 'a', 5);
  assert.equal(s.positions.a, 5);
  assert.deepEqual(s.lastMove.steps, [23, 24, 25, 26, 27]);
  assert.equal(s.lastMove.jump.kind, 'snake');
  const v = game.view(s, 'b');
  assert.deepEqual(v.lastMove.jump, { from: 27, to: 5, kind: 'snake' });
  assert.equal(v.lastRoll, 5);
  assert.deepEqual(v.snakes, LAYOUTS.classic.snakes);
  assert.deepEqual(v.ladders, LAYOUTS.classic.ladders);
});

test('wild layout uses its own map', () => {
  let s = start({ layout: 'wild' });
  s = at(s, { a: 93 });
  s = rollAs(s, 'a', 5);
  assert.equal(s.positions.a, 7); // snake 98 -> 7
  assert.deepEqual(jumpsOf('wild')[98], { to: 7, kind: 'snake' });
});

test('exact finish', () => {
  let s = at(start(), { a: 97 });
  s = rollAs(s, 'a', 5);
  assert.equal(s.positions.a, 97);
  assert.equal(s.lastMove.blocked, true);
  assert.deepEqual(s.lastMove.steps, []);
  assert.equal(s.turn, 'b');
  s = at(start(), { a: 97 });
  s = rollAs(s, 'a', 3);
  assert.equal(s.positions.a, 100);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: { a: 100, b: 0 } });
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, 'b', { type: 'roll' }), 'game-over');
  // exact finish off: overshoot stops on 100
  s = at(start({ exactFinish: false }), { a: 97 });
  s = rollAs(s, 'a', 5);
  assert.equal(s.positions.a, 100);
  assert.deepEqual(s.lastMove.steps, [98, 99, 100]);
  assert.equal(game.result(s).winners[0], 'a');
});

test('six gives an extra turn, three sixes lose the turn', () => {
  let s = start();
  s = rollAs(s, 'a', 6);
  assert.equal(s.turn, 'a');
  assert.equal(s.lastMove.extra, true);
  assert.equal(s.positions.a, 6);
  s = rollAs(s, 'a', 6);
  assert.equal(s.turn, 'a');
  assert.equal(s.positions.a, 12);
  s = rollAs(s, 'a', 6);
  assert.equal(s.lastMove.lostTurn, true);
  assert.equal(s.positions.a, 12);
  assert.equal(s.turn, 'b');
  assert.equal(s.sixes, 0);
  // a non-six resets the counter
  s = rollAs(start(), 'a', 6);
  s = rollAs(s, 'a', 2);
  assert.equal(s.turn, 'b');
  assert.equal(s.sixes, 0);
  // option off: a six passes the turn
  s = rollAs(start({ sixBonus: false }), 'a', 6);
  assert.equal(s.turn, 'b');
  assert.equal(s.lastMove.extra, false);
  // a six that wins ends the game
  s = rollAs(at(start(), { a: 94 }), 'a', 6);
  assert.equal(s.phase, 'over');
});

test('timeouts roll for the player', () => {
  let s = start();
  assert.equal(game.deadline(s), 11000);
  s = game.onDeadline(s, { rng: dice(2), now: 11000 });
  assert.equal(s.positions.a, 2);
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.timeouts.a, 1);
  assert.equal(s.turn, 'b');
  assert.equal(game.deadline(s), 11000 + 11500);
  s = game.onDeadline(start({ turnTime: 20 }), { rng: dice(1), now: 5 });
  assert.equal(s.deadline, 5 + 21500);
});

test('removePlayer skips them; last one standing wins', () => {
  let s = start({}, ['a', 'b', 'c']);
  s = game.removePlayer(s, 'a', { now: 50 });
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.left, ['a']);
  assert.equal(game.validate(s, 'a', { type: 'roll' }), 'not-a-player');
  s = rollAs(s, 'b', 2);
  assert.equal(s.turn, 'c');
  s = rollAs(s, 'c', 2);
  assert.equal(s.turn, 'b', 'skips the player who left');
  s = game.removePlayer(s, 'c');
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['b']);
  assert.equal(game.removePlayer(s, 'b'), s, 'no change once over');
  assert.equal(game.removePlayer(start(), 'zz').phase, 'play');
});

test('hostile input is rejected', () => {
  const s = start();
  const bad = [null, undefined, 5, 'roll', [], {}, { type: 'move' }, { type: 'roll', value: 6 }, { type: 'roll', die: 6 }, { type: ['roll'] }, { __proto__: { type: 'roll' } }];
  for (const m of bad) assert.equal(game.validate(s, 'a', m), 'bad-move', JSON.stringify(m));
  assert.equal(game.validate(s, 'b', { type: 'roll' }), 'not-your-turn');
  assert.equal(game.validate(s, 'x', { type: 'roll' }), 'not-a-player');
  assert.throws(() => game.apply(s, 'a', { type: 'roll', value: 6 }, { rng: dice(1) }), /bad-move/);
  assert.throws(() => game.apply(s, 'b', { type: 'roll' }, { rng: dice(1) }), /not-your-turn/);
  // garbage rng output is clamped to a legal die face
  for (const r of [NaN, -5, 1, 7, Infinity]) {
    const n = game.apply(s, 'a', { type: 'roll' }, { rng: () => r }).lastRoll;
    assert.ok(n >= 1 && n <= 6);
  }
});

test('die comes only from ctx.rng; no Math.random or Date.now in the module', () => {
  const s = start();
  assert.throws(() => game.apply(s, 'a', { type: 'roll' }, {}), /no-rng/);
  for (let f = 1; f <= 6; f++) assert.equal(rollAs(s, 'a', f).lastRoll, f);
  const src = fs.readFileSync(new URL('./index.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.now|new Date/.test(src));
  const orig = Math.random;
  Math.random = () => { throw new Error('Math.random used'); };
  try { rollAs(s, 'a', 4); } finally { Math.random = orig; }
});

test('purity: no mutation, JSON round-trip, deterministic', () => {
  const s = deepFreeze(start({}, ['a', 'b', 'c']));
  const snap = JSON.stringify(s);
  const n1 = rollAs(s, 'a', 4);
  const n2 = rollAs(s, 'a', 4);
  assert.deepEqual(n1, n2);
  game.onDeadline(s, { rng: dice(3), now: 1 });
  game.removePlayer(s, 'a');
  game.view(s, 'a');
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(JSON.stringify(n1)), n1);
  const v = game.view(n1, null);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  v.positions.a = 99; v.lastMove.steps.push(1);
  assert.equal(n1.positions.a, 25);
  assert.equal(n1.lastMove.steps.length, 4);
});

test('full random games always end with a winner', () => {
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (const layout of ['classic', 'wild']) for (let g = 0; g < 200; g++) {
    let s = game.setup({ players: ['a', 'b', 'c', 'd'], options: { layout }, now: 0 });
    let k = 0;
    while (s.phase !== 'over' && k++ < 5000) {
      const pid = game.actors(s)[0];
      const { move } = botMove(game.view(s, pid), pid, 'hard', rng);
      assert.equal(game.validate(s, pid, move), null);
      s = game.apply(s, pid, move, { rng, now: k });
      for (const p of s.players) assert.ok(s.positions[p] >= 0 && s.positions[p] <= 100);
    }
    assert.equal(s.phase, 'over');
    assert.equal(s.positions[s.winner], 100);
  }
});

test('bot rolls with a human-like pause', () => {
  for (const r of [0, 0.5, 0.999]) {
    const { move, thinkMs } = botMove(game.view(start(), 'a'), 'a', 'easy', () => r);
    assert.deepEqual(move, { type: 'roll' });
    assert.ok(thinkMs >= 500 && thinkMs <= 1100);
  }
});
