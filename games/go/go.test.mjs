import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { tryPlay, scoreArea, hashBoard, KOMI, SCORE_MS, FORFEIT_TIMEOUTS } from './index.js';
import { estimateDead, FastBoard, mulberry32 } from './engine.js';
import { botMove, randomMove } from './bot.js';

const A = 'alice', B = 'bob';
const start = (o = {}) => game.setup({ players: [A, B], options: o, now: 1000 });

// Board from rows of '.', 'X' (black) and 'O' (white).
function fromRows(rows) {
  return rows.join('').split('').map((ch) => (ch === 'X' ? 1 : ch === 'O' ? 2 : 0));
}
function withBoard(rows, turn = A, o = {}) {
  const s = start({ size: rows.length, ...o });
  s.board = fromRows(rows);
  s.hash = hashBoard(s.board);
  s.history = [s.hash];
  s.turn = turn;
  return s;
}
const P = (n, r, c) => r * n + c;

test('setup, options and validation of options', () => {
  const s = start();
  assert.equal(s.options.size, 9);
  assert.equal(s.options.turnTime, 30);
  assert.equal(s.board.length, 81);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(game.deadline(s), 31000);
  assert.equal(start({ size: 13, turnTime: 60 }).board.length, 169);
  assert.equal(start({ size: '13' }).options.size, 13);
  assert.throws(() => start({ size: 19 }), /bad-option-size/);
  assert.throws(() => start({ size: 9.5 }), /bad-option-size/);
  assert.throws(() => start({ turnTime: 45 }), /bad-option-turnTime/);
  assert.throws(() => game.setup({ players: [A, A] }), /bad-players/);
  assert.throws(() => game.setup({ players: [A] }), /bad-players/);
});

test('hostile moves are rejected', () => {
  const s = start();
  const bad = [null, 5, 'pass', [], {}, { type: 'play' }, { type: 'play', at: 1, x: 1 }, { type: 'pass', at: 3 },
    { type: 'fly' }, { type: 'constructor' }, { type: '__proto__' }, { type: 'toString' }];
  for (const m of bad) assert.equal(game.validate(s, A, m), 'bad-move', JSON.stringify(m));
  for (const at of [-1, 81, 1.5, '4', NaN, Infinity, null]) assert.equal(game.validate(s, A, { type: 'play', at }), 'bad-point', String(at));
  assert.equal(game.validate(s, B, { type: 'play', at: 0 }), 'not-your-turn');
  assert.equal(game.validate(s, B, { type: 'pass' }), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', { type: 'pass' }), 'not-a-player');
  assert.equal(game.validate(s, A, { type: 'accept' }), 'wrong-phase');
  assert.equal(game.validate(s, A, { type: 'toggle', at: 0 }), 'wrong-phase');
  assert.equal(game.validate(s, A, { type: 'resume' }), 'wrong-phase');
  assert.throws(() => game.apply(s, B, { type: 'play', at: 0 }), /not-your-turn/);
  const t = game.apply(s, A, { type: 'play', at: 40 }, { now: 5 });
  assert.equal(game.validate(t, B, { type: 'play', at: 40 }), 'occupied');
  assert.equal(s.board[40], 0, 'apply does not mutate');
});

test('captures, capture counts and last move', () => {
  let s = withBoard([
    '.........',
    '....X....',
    '...XO....',
    '....X....',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  ]);
  s = game.apply(s, A, { type: 'play', at: P(9, 2, 5) }, { now: 2 });
  assert.equal(s.board[P(9, 2, 4)], 0);
  assert.equal(s.captures[A], 1);
  assert.deepEqual(s.lastMove, { by: A, type: 'play', at: P(9, 2, 5), caps: [P(9, 2, 4)], auto: false });
  assert.equal(s.turn, B);
  // a group of two in the corner
  const c = withBoard(['OOX......', 'XX.......', ...Array(7).fill('.........')]);
  assert.equal(game.validate(c, A, { type: 'play', at: 2 }), 'occupied');
  const two = withBoard(['OO.......', 'XX.......', ...Array(7).fill('.........')]);
  const after = game.apply(two, A, { type: 'play', at: 2 }, { now: 1 });
  assert.equal(after.board[0], 0); assert.equal(after.board[1], 0);
  assert.equal(after.captures[A], 2);
});

test('suicide is illegal, but taking the last liberty of the enemy is not suicide', () => {
  const s = withBoard([
    '.X.......',
    'X........',
    ...Array(7).fill('.........'),
  ], B);
  assert.equal(game.validate(s, B, { type: 'play', at: 0 }), 'suicide');
  assert.equal(tryPlay(s.board, 9, 0, 2).err, 'suicide');
  const t = withBoard([
    'OX.......',
    '.O.......',
    'O........',
    ...Array(6).fill('.........'),
  ], B);
  // joining a friendly group with liberties is fine
  assert.equal(game.validate(t, B, { type: 'play', at: P(9, 1, 0) }), null);
  const u = withBoard([
    '.XO......',
    'XO.......',
    ...Array(7).fill('.........'),
  ], B);
  // white at (0,0) has no liberty of its own but captures black at (0,1), so it is legal
  assert.equal(game.validate(u, B, { type: 'play', at: 0 }), null);
  const v = game.apply(u, B, { type: 'play', at: 0 }, { now: 1 });
  assert.equal(v.board[1], 0);
});

test('simple ko: the immediate recapture is forbidden, allowed after a move elsewhere', () => {
  let s = withBoard([
    '.........',
    '...XO....',
    '..X.XO...',
    '...XO....',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  ], B);
  s = game.apply(s, B, { type: 'play', at: P(9, 2, 3) }, { now: 1 }); // white takes the black stone at (2,4)
  assert.equal(s.board[P(9, 2, 4)], 0);
  assert.equal(game.validate(s, A, { type: 'play', at: P(9, 2, 4) }), 'ko');
  assert.deepEqual(game.view(s, A).forbidden, [P(9, 2, 4)]);
  s = game.apply(s, A, { type: 'play', at: P(9, 7, 7) }, { now: 2 });
  s = game.apply(s, B, { type: 'play', at: P(9, 7, 1) }, { now: 3 });
  assert.equal(game.validate(s, A, { type: 'play', at: P(9, 2, 4) }), null);
  s = game.apply(s, A, { type: 'play', at: P(9, 2, 4) }, { now: 4 });
  assert.equal(s.board[P(9, 2, 3)], 0);
});

test('positional superko: any move that recreates an earlier whole-board position is refused', () => {
  const s = withBoard(Array(9).fill('.........'));
  // Pretend the position after black at the centre already happened earlier in the game.
  const r = tryPlay(s.board, 9, 40, 1);
  s.history.push(hashBoard(r.board));
  assert.equal(game.validate(s, A, { type: 'play', at: 40 }), 'ko');
  assert.ok(game.view(s, A).forbidden.includes(40));
  assert.equal(game.validate(s, A, { type: 'play', at: 41 }), null);
  // Hashes match a full recompute after a sequence with captures.
  let t = withBoard(['.........', '....X....', '...XO....', '....X....', ...Array(5).fill('.........')]);
  t = game.apply(t, A, { type: 'play', at: P(9, 2, 5) }, { now: 1 });
  assert.equal(t.hash, hashBoard(t.board));
  assert.equal(t.history.length, 2);
});

test('two passes start scoring; toggle, accept, resume', () => {
  let s = withBoard([
    '..XO.....',
    '..XO.....',
    '..XO..X..',
    '..XO.....',
    '..XO.....',
    '..XO.....',
    '..XO.....',
    '..XO.....',
    '..XO.....',
  ]);
  s = game.apply(s, A, { type: 'pass' }, { now: 10 });
  assert.equal(s.phase, 'play'); assert.equal(s.passes, 1); assert.equal(s.turn, B);
  s = game.apply(s, B, { type: 'pass' }, { now: 20 });
  assert.equal(s.phase, 'score');
  assert.equal(game.deadline(s), 20 + SCORE_MS);
  assert.deepEqual(game.actors(s).sort(), [A, B].sort());
  // the black stone deep in white's area is estimated dead
  assert.deepEqual(s.dead, [P(9, 2, 6)]);
  let v = game.view(s, A);
  assert.equal(v.score[A], 27); assert.equal(v.score[B], 54 + KOMI);
  assert.equal(game.validate(s, A, { type: 'play', at: 4 }), 'wrong-phase');
  assert.equal(game.validate(s, A, { type: 'pass' }), 'wrong-phase');
  assert.equal(game.validate(s, A, { type: 'toggle', at: 4 }), 'not-a-stone');
  s = game.apply(s, A, { type: 'accept' }, { now: 21 });
  assert.deepEqual(game.actors(s), [B]);
  assert.equal(game.validate(s, A, { type: 'accept' }), 'already-accepted');
  // toggling the white wall marks the whole chain and clears both acceptances
  s = game.apply(s, B, { type: 'toggle', at: P(9, 0, 3) }, { now: 22 });
  assert.equal(s.dead.length, 10);
  assert.deepEqual(s.accepted, { [A]: false, [B]: false });
  s = game.apply(s, A, { type: 'toggle', at: P(9, 4, 3) }, { now: 23 });
  assert.deepEqual(s.dead, [P(9, 2, 6)]);
  // resume goes back to play with the player whose turn it was
  const r = game.apply(s, B, { type: 'resume' }, { now: 24 });
  assert.equal(r.phase, 'play'); assert.equal(r.turn, A); assert.equal(r.passes, 0); assert.deepEqual(r.dead, []);
  assert.equal(game.deadline(r), 24 + 30000);
  assert.equal(r.lastMove.type, 'resume');
  // both accept -> over
  s = game.apply(s, A, { type: 'accept' }, { now: 25 });
  s = game.apply(s, B, { type: 'accept' }, { now: 26 });
  assert.equal(s.phase, 'over'); assert.equal(s.reason, 'score');
  assert.equal(s.winner, B);
  assert.deepEqual(game.result(s), { winners: [B], draw: false, scores: { [A]: 27, [B]: 54 + KOMI }, reason: 'score' });
  assert.equal(game.validate(s, A, { type: 'pass' }), 'game-over');
  v = game.view(s, A);
  assert.ok(v.territory && v.final);
});

test('area scoring counts stones plus single-colour regions; komi decides close games', () => {
  const b = fromRows(Array(9).fill('....XO...'));
  const sc = scoreArea(b, 9);
  assert.equal(sc.black, 45); assert.equal(sc.white, 36);
  assert.ok(sc.black > sc.white + KOMI);
  const close = fromRows(Array(9).fill('...XO....'));
  const c2 = scoreArea(close, 9);
  assert.equal(c2.black, 36); assert.equal(c2.white, 45);
  // a region touching both colours is neutral
  const neutral = fromRows(['X.O......', ...Array(8).fill('.........')]);
  assert.equal(scoreArea(neutral, 9).black, 1);
  // dead stones are removed and their points go to the surrounding colour
  const d = fromRows(Array(9).fill('....XO.X.'));
  assert.equal(scoreArea(d, 9, Array.from({ length: 9 }, (_, r) => r * 9 + 7)).white, 36);
  // empty board: white wins by komi
  let s = start();
  s = game.apply(s, A, { type: 'pass' }, { now: 1 });
  s = game.apply(s, B, { type: 'pass' }, { now: 2 });
  assert.deepEqual(s.dead, []);
  s = game.apply(s, A, { type: 'accept' }, { now: 3 });
  s = game.apply(s, B, { type: 'accept' }, { now: 4 });
  assert.deepEqual(game.result(s), { winners: [B], draw: false, scores: { [A]: 0, [B]: KOMI }, reason: 'score' });
});

test('dead-stone estimate on simple positions', () => {
  // A lone white stone in black's area is dead; a white group with two eyes is alive.
  const rows = [
    '....XO.OO',
    '....XOO.O',
    '....XO.X.',
    '....XOOOO',
    '.O..XO...',
    '....XO...',
    '....XO...',
    '....XO...',
    '....XO...',
  ];
  const dead = estimateDead(fromRows(rows), 9, 12345);
  assert.deepEqual(dead, [P(9, 2, 7), P(9, 4, 1)]);
  // deterministic for the same seed
  assert.deepEqual(estimateDead(fromRows(rows), 9, 12345), dead);
  // nothing dead on an empty board or with two clear living groups
  assert.deepEqual(estimateDead(Array(81).fill(0), 9, 1), []);
  assert.deepEqual(estimateDead(fromRows(Array(9).fill('...XO....')), 9, 7), []);
});

test('view: nothing hidden, the same for everyone, and a copy', () => {
  let s = start();
  s = game.apply(s, A, { type: 'play', at: 40 }, { now: 1 });
  const v = game.view(s, A);
  assert.deepEqual(game.view(s, B), v);
  assert.deepEqual(game.view(s, null), v);
  assert.equal(v.size, 9); assert.equal(v.komi, KOMI);
  assert.deepEqual(v.colors, { [A]: 1, [B]: 2 });
  assert.deepEqual(v.captures, { [A]: 0, [B]: 0 });
  assert.equal(v.turn, B); assert.equal(v.passes, 0); assert.deepEqual(v.forbidden, []);
  v.board[0] = 2; v.captures[A] = 9; v.lastMove.caps.push(1); v.players.push('x'); v.dead.push(3);
  assert.equal(s.board[0], 0); assert.equal(s.captures[A], 0); assert.deepEqual(s.lastMove.caps, []);
  assert.equal(s.players.length, 2); assert.deepEqual(s.dead, []);
  assert.ok(!('history' in v) && !('hash' in v) && !('autoDead' in v));
});

test('determinism: the same moves give the same states', () => {
  const run = () => {
    let s = start({ size: 9 });
    const rng = mulberry32(9);
    let now = 1000;
    for (let i = 0; i < 60 && s.phase === 'play'; i++) {
      const id = s.turn;
      const r = randomMove(game.view(s, id), id, rng);
      s = game.apply(s, id, r.move, { now: (now += 500) });
    }
    s = game.apply(s, s.turn, { type: 'pass' }, { now: now + 1 });
    if (s.phase === 'play') s = game.apply(s, s.turn, { type: 'pass' }, { now: now + 2 });
    return s;
  };
  const a = run(), b = run();
  assert.equal(a.phase, 'score');
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(a))), JSON.stringify(a), 'plain JSON');
});

test('timeouts: auto pass, three missed turns in a row lose', () => {
  let s = start();
  s = game.onDeadline(s, { now: 31000 });
  assert.equal(s.lastMove.type, 'pass'); assert.equal(s.lastMove.auto, true);
  assert.equal(s.timeouts[A], 1); assert.equal(s.turn, B);
  s = game.apply(s, B, { type: 'play', at: 10 }, { now: 32000 });
  s = game.onDeadline(s, { now: 62000 });
  s = game.apply(s, B, { type: 'play', at: 11 }, { now: 63000 });
  assert.equal(s.timeouts[A], 2);
  s = game.onDeadline(s, { now: 93000 });
  assert.equal(s.phase, 'over'); assert.equal(s.reason, 'timeout'); assert.equal(s.winner, B);
  assert.equal(game.result(s).winners[0], B);
  assert.equal(FORFEIT_TIMEOUTS, 3);
  // a real move resets the count
  let t = start();
  t = game.onDeadline(t, { now: 31000 });
  t = game.apply(t, B, { type: 'play', at: 10 }, { now: 32000 });
  t = game.apply(t, A, { type: 'play', at: 20 }, { now: 33000 });
  assert.equal(t.timeouts[A], 0);
  // both time out once: two passes in a row start scoring
  let u = start();
  u = game.onDeadline(u, { now: 31000 });
  u = game.onDeadline(u, { now: 61000 });
  assert.equal(u.phase, 'score');
  // the scoring deadline finishes with the automatic estimate, whatever the marks say
  u.dead = [5];
  u = game.onDeadline(u, { now: 61000 + SCORE_MS });
  assert.equal(u.phase, 'over'); assert.equal(u.reason, 'score'); assert.deepEqual(u.dead, []);
  assert.equal(game.deadline(u), null);
  assert.equal(game.onDeadline(u, { now: 1 }), u);
});

test('resign at any time, a player leaving, the move cap', () => {
  let s = start();
  assert.equal(game.validate(s, B, { type: 'resign' }), null, 'resign out of turn');
  const r = game.apply(s, B, { type: 'resign' }, { now: 2 });
  assert.equal(r.winner, A); assert.equal(r.reason, 'resign');
  assert.equal(game.result(r).reason, 'resign'); assert.equal(game.result(r).draw, false);
  s = game.apply(s, A, { type: 'pass' }, { now: 3 });
  s = game.apply(s, B, { type: 'pass' }, { now: 4 });
  const r2 = game.apply(s, A, { type: 'resign' }, { now: 5 });
  assert.equal(r2.winner, B); assert.equal(r2.phase, 'over');
  const l = game.removePlayer(start(), A);
  assert.equal(l.winner, B); assert.equal(l.reason, 'left'); assert.equal(l.left, A);
  assert.equal(game.removePlayer(l, B), l);
  assert.equal(game.removePlayer(start(), 'eve').phase, 'play');
  // cap: after 3 * N * N moves scoring starts and cannot be resumed
  let c = start();
  c.moves = 3 * 81 - 1;
  c = game.apply(c, A, { type: 'play', at: 0 }, { now: 6 });
  assert.equal(c.phase, 'score');
  assert.equal(game.validate(c, B, { type: 'resume' }), 'no-resume');
  assert.equal(game.view(c, A).canResume, false);
});

test('fast board agrees with the plain rules on random games', () => {
  const rng = mulberry32(4);
  for (let g = 0; g < 4; g++) {
    let s = start({ size: g % 2 ? 13 : 9 });
    for (let i = 0; i < 120 && s.phase === 'play'; i++) {
      const id = s.turn;
      const r = randomMove(game.view(s, id), id, rng);
      s = game.apply(s, id, r.move, { now: i });
      const fb = new FastBoard(s.options.size).load(s.board);
      for (let k = 0; k < s.board.length; k++) {
        const p = fb.pt(k);
        assert.equal(fb.color[p], s.board[k]);
        assert.equal(fb.idx(p), k);
      }
      // legality agrees for the side to move (ignoring superko, which the fast board leaves out)
      const col = s.turn === s.players[0] ? 1 : 2;
      for (let k = 0; k < s.board.length; k++) {
        const plain = !tryPlay(s.board, s.options.size, k, col).err;
        assert.equal(fb.isLegal(fb.pt(k), col), plain, `point ${k}`);
      }
    }
  }
});

test('bot: legal at every level on both sizes, and fast', () => {
  for (const size of [9, 13]) {
    for (const lvl of ['easy', 'medium', 'hard']) {
      let s = start({ size });
      const rng = mulberry32(size * 7 + lvl.length);
      let worst = 0;
      botMove(game.view(s, A), A, lvl, rng); // warm up
      for (let i = 0; i < 24 && s.phase === 'play'; i++) {
        const id = s.turn;
        const v = game.view(s, id);
        // Compute cost of the move: the faster of two runs, so a busy machine's scheduling hiccups do not count.
        let t0 = performance.now();
        const r = botMove(v, id, lvl, rng);
        const first = performance.now() - t0;
        t0 = performance.now();
        botMove(v, id, lvl, mulberry32(i));
        worst = Math.max(worst, Math.min(first, performance.now() - t0));
        assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
        assert.equal(game.validate(s, id, r.move), null, `${lvl} ${size} ${JSON.stringify(r.move)}`);
        s = game.apply(s, id, r.move, { now: i });
      }
      assert.ok(worst < 100, `${lvl} ${size}x${size} worst ${worst.toFixed(1)} ms`);
    }
  }
});

test('bot: respects superko-forbidden points, passes and accepts sensibly', () => {
  // only one empty point and it is forbidden: the bot must pass
  const rows = Array(9).fill('XXXXXXXXX');
  const s = withBoard(rows.map((r, i) => (i === 4 ? 'XXXX.XXXX' : r)));
  s.board[0] = 0; s.hash = hashBoard(s.board); s.history = [s.hash];
  const v = game.view(s, A);
  v.forbidden = [0, 40];
  assert.deepEqual(botMove(v, A, 'hard', mulberry32(1)).move, { type: 'pass' });
  // opponent passed and the bot is far ahead: pass
  let t = withBoard(Array(9).fill('......XO.'), B);
  t = game.apply(t, B, { type: 'pass' }, { now: 1 });
  assert.deepEqual(botMove(game.view(t, A), A, 'hard', mulberry32(2)).move, { type: 'pass' });
  // score phase: accept the automatic marks, flip a differing chain back
  let u = withBoard([
    '..XO.....', '..XO.....', '..XO..X..', '..XO.....', '..XO.....', '..XO.....', '..XO.....', '..XO.....', '..XO.....',
  ]);
  u = game.apply(u, A, { type: 'pass' }, { now: 1 });
  u = game.apply(u, B, { type: 'pass' }, { now: 2 });
  assert.deepEqual(botMove(game.view(u, B), B, 'hard', mulberry32(3)).move, { type: 'accept' });
  u = game.apply(u, A, { type: 'toggle', at: P(9, 0, 3) }, { now: 3 });
  const m = botMove(game.view(u, B), B, 'medium', mulberry32(3)).move;
  assert.equal(m.type, 'toggle');
  assert.equal(game.validate(u, B, m), null);
  u = game.apply(u, B, m, { now: 4 });
  assert.deepEqual(u.dead, [P(9, 2, 6)]);
  u = game.apply(u, B, { type: 'accept' }, { now: 5 });
  assert.equal(botMove(game.view(u, B), B, 'hard', mulberry32(3)), null);
});

test('bot: hard beats a random player', () => {
  const rng = mulberry32(11);
  let wins = 0;
  for (let g = 0; g < 2; g++) {
    const hardId = g % 2 ? B : A;
    let s = start({ size: 9 });
    let now = 0;
    while (s.phase !== 'over' && now < 900) {
      const id = game.actors(s)[0];
      const v = game.view(s, id);
      const r = id === hardId ? botMove(v, id, 'hard', rng) : randomMove(v, id, rng);
      s = game.apply(s, id, r.move, { now: ++now });
    }
    if (s.winner === hardId) wins++;
  }
  assert.equal(wins, 2);
});

test('policy.json is small and complete', () => {
  const raw = fs.readFileSync(new URL('./policy.json', import.meta.url), 'utf8');
  assert.ok(raw.length < 60000, `${raw.length} bytes`);
  const p = JSON.parse(raw).params;
  for (const k of ['pCapture', 'pPattern', 'pAvoidSA', 'prEven', 'prCap', 'prPat', 'prSA', 'prNear', 'prEmpty', 'raveEq', 'expand']) {
    assert.equal(typeof p[k], 'number', k);
  }
});
