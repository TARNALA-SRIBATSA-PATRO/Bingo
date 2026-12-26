import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { LINES, boardOutcome, emptyCells, ROUND_PAUSE_MS } from './index.js';
import { botMove, bestMoves } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const start = (options = {}) => game.setup({ players: [A, B], options, rng: mulberry32(1), now: 1000 });
const play = (s, cells, now = 2000) => {
  for (const c of cells) s = game.apply(s, s.turn, { cell: c }, { rng: mulberry32(2), now });
  return s;
};

test('setup defaults and options', () => {
  const s = start();
  assert.equal(s.options.rounds, 3);
  assert.equal(s.options.turnTime, 30);
  assert.equal(s.turn, A);
  assert.deepEqual(s.marks, { [A]: 'X', [B]: 'O' });
  assert.equal(game.deadline(s), 1000 + 30000);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(game.result(s), null);
  assert.throws(() => start({ rounds: 2 }));
  assert.throws(() => start({ turnTime: 10 }));
  assert.throws(() => game.setup({ players: [A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, A], options: {}, now: 0 }));
  assert.equal(start({ rounds: 5, turnTime: 15 }).options.rounds, 5);
});

test('every one of the 8 lines wins the round', () => {
  for (const line of LINES) {
    const other = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => !line.includes(c));
    // X plays the line; O plays cells that never complete a line before X does.
    let s = start({ rounds: 1 });
    const oCells = other.filter((c) => true);
    let done = false;
    for (let i = 0; i < 3 && !done; i++) {
      s = game.apply(s, A, { cell: line[i] }, { now: 2000 });
      if (s.phase !== 'play') { done = true; break; }
      // pick an O cell that does not make O win
      const oc = oCells.find((c) => !s.board[c] && (() => { const b = s.board.slice(); b[c] = 'O'; const o = boardOutcome(b); return !o || o === 'draw'; })());
      s = game.apply(s, B, { cell: oc }, { now: 2000 });
    }
    assert.equal(s.phase, 'over', `line ${line}`);
    assert.deepEqual(s.winLine, line);
    assert.equal(s.winner, A);
    assert.deepEqual(game.result(s), { winners: [A], draw: false, scores: { [A]: 1, [B]: 0 } });
  }
});

test('a full board without a line is a drawn round and a drawn match when rounds = 1', () => {
  let s = start({ rounds: 1 });
  s = play(s, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.equal(s.phase, 'over');
  assert.equal(s.winLine, null);
  assert.deepEqual(game.result(s), { winners: [], draw: true, scores: { [A]: 0, [B]: 0 } });
});

test('illegal and hostile moves are rejected', () => {
  const s = start();
  assert.equal(game.validate(s, B, { cell: 0 }), 'not-your-turn');
  assert.equal(game.validate(s, 'mallory', { cell: 0 }), 'not-a-player');
  assert.equal(game.validate(s, '__proto__', { cell: 0 }), 'not-a-player');
  const bad = [null, undefined, 3, 'x', [], [0], {}, { cell: -1 }, { cell: 9 }, { cell: 1.5 }, { cell: '4' },
    { cell: NaN }, { cell: Infinity }, { cell: null }, { cell: 4, extra: 1 }, { __proto__: { cell: 4 } },
    JSON.parse('{"__proto__": {"cell": 4}}'), { cell: { valueOf: () => 4 } }, { cell: 2 ** 53 }];
  for (const m of bad) assert.ok(game.validate(s, A, m), `accepted ${JSON.stringify(m)}`);
  const s2 = game.apply(s, A, { cell: 4 }, { now: 2000 });
  assert.equal(game.validate(s2, B, { cell: 4 }), 'cell-taken');
  assert.throws(() => game.apply(s2, B, { cell: 4 }, { now: 2000 }), /cell-taken/);
  assert.throws(() => game.apply(s2, A, { cell: 0 }, { now: 2000 }), /not-your-turn/);
});

test('rounds: first player alternates, pause between rounds, match ends when clinched', () => {
  let s = start({ rounds: 3 });
  s = play(s, [0, 3, 1, 4, 2]); // A (X) wins round 1
  assert.equal(s.phase, 'between');
  assert.deepEqual(s.scores, { [A]: 1, [B]: 0 });
  assert.deepEqual(s.winLine, [0, 1, 2]);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, B, { cell: 5 }), 'round-over');
  assert.equal(game.deadline(s), 2000 + ROUND_PAUSE_MS);
  s = game.onDeadline(s, { rng: mulberry32(3), now: 5000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.round, 2);
  assert.equal(s.turn, B);
  assert.deepEqual(s.marks, { [B]: 'X', [A]: 'O' });
  assert.ok(s.board.every((c) => c === null));
  s = play(s, [0, 1, 2, 4, 3, 5, 7, 6, 8]); // drawn round counts for nobody
  assert.equal(s.phase, 'between');
  assert.deepEqual(s.scores, { [A]: 1, [B]: 0 });
  s = game.onDeadline(s, { now: 9000 });
  assert.equal(s.round, 3);
  assert.equal(s.turn, A);
  s = play(s, [0, 3, 1, 4, 2]);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s), { winners: [A], draw: false, scores: { [A]: 2, [B]: 0 } });
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, B, { cell: 5 }), 'game-over');
});

test('match tied after all rounds is a draw; best of 3 ends early at 2-0', () => {
  let s = start({ rounds: 3 });
  s = play(s, [0, 3, 1, 4, 2]); // A wins
  s = game.onDeadline(s, { now: 5000 });
  s = play(s, [0, 3, 1, 4, 2]); // B (X now) wins
  assert.deepEqual(s.scores, { [A]: 1, [B]: 1 });
  s = game.onDeadline(s, { now: 9000 });
  s = play(s, [0, 1, 2, 4, 3, 5, 7, 6, 8]); // draw
  assert.deepEqual(game.result(s), { winners: [], draw: true, scores: { [A]: 1, [B]: 1 } });
  let t = start({ rounds: 3 });
  t = play(t, [0, 3, 1, 4, 2]);
  t = game.onDeadline(t, { now: 5000 });
  t = play(t, [3, 0, 4, 1, 8, 2]); // A (O) wins with 0,1,2
  assert.equal(t.phase, 'over');
  assert.equal(t.winner, A);
});

test('turn timeout plays a random legal move for the player who ran out of time', () => {
  let s = start();
  s = game.apply(s, A, { cell: 4 }, { now: 2000 });
  assert.equal(game.deadline(s), 32000);
  const t = game.onDeadline(s, { rng: () => 0.99, now: 32000 });
  assert.equal(t.lastMove.by, B);
  assert.equal(t.lastMove.auto, true);
  assert.equal(t.board[8], 'O');
  assert.equal(t.timeouts[B], 1);
  assert.equal(t.turn, A);
  assert.equal(game.deadline(t), 62000);
  // A hostile rng never produces an illegal cell
  for (const r of [() => 1, () => -5, () => NaN, () => 0.5]) {
    const u = game.onDeadline(s, { rng: r, now: 32000 });
    assert.equal(u.board.filter(Boolean).length, 2);
  }
});

test('removePlayer: the remaining player wins', () => {
  let s = start();
  s = game.apply(s, A, { cell: 4 }, { now: 2000 });
  const r = game.removePlayer(s, A, { now: 3000 });
  assert.deepEqual(game.result(r), { winners: [B], draw: false, scores: { [A]: 0, [B]: 0 } });
  assert.equal(r.left, A);
  assert.deepEqual(game.actors(r), []);
  assert.equal(game.removePlayer(s, 'nobody', { now: 3000 }), s);
});

test('purity: state is never mutated and survives a JSON round-trip', () => {
  const rng = mulberry32(9);
  let s = start({ rounds: 5, turnTime: 15 });
  let now = 1000;
  for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
    const frozen = JSON.stringify(s);
    now += 500;
    let next;
    if (s.phase === 'between' || rng() < 0.2) next = game.onDeadline(s, { rng, now });
    else next = game.apply(s, s.turn, { cell: emptyCells(s.board)[Math.floor(rng() * emptyCells(s.board).length)] }, { rng, now });
    game.view(s, A); game.view(s, null); game.validate(s, A, { cell: 0 }); game.result(s); game.actors(s);
    assert.equal(JSON.stringify(s), frozen);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    s = JSON.parse(JSON.stringify(next));
  }
  assert.equal(s.phase, 'over');
  const v = game.view(s, null);
  for (const k of ['board', 'turn', 'round', 'rounds', 'scores', 'winLine', 'lastMove', 'deadline', 'marks', 'phase'])
    assert.ok(k in v, k);
});

// ---- bot ----
const toMove = (b) => (b.filter(Boolean).length % 2 === 0 ? 'X' : 'O');
const memo = new Map();
function minimax(b) {
  const k = b.map((x) => x || '-').join('');
  if (memo.has(k)) return memo.get(k);
  const m = toMove(b);
  let best = -2;
  for (const c of emptyCells(b)) {
    b[c] = m;
    const o = boardOutcome(b);
    const s = o === 'draw' ? 0 : o ? 1 : -minimax(b);
    b[c] = null;
    best = Math.max(best, s);
  }
  memo.set(k, best);
  return best;
}
function perfectMoves(b) {
  const m = toMove(b);
  const sc = emptyCells(b).map((c) => { b[c] = m; const o = boardOutcome(b); const s = o === 'draw' ? 0 : o ? 1 : -minimax(b); b[c] = null; return [c, s]; });
  const top = Math.max(...sc.map((x) => x[1]));
  return sc.filter((x) => x[1] === top).map((x) => x[0]);
}

test('policy.json is small', () => {
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60 * 1024);
});

test('hard bot never loses to a full minimax opponent, from every opening, either side', () => {
  let lines = 0, losses = 0;
  const walk = (b, botMark, oppAny) => {
    const o = boardOutcome(b);
    if (o) { lines++; if (o !== 'draw' && o.mark !== botMark) losses++; return; }
    const m = toMove(b);
    // Bot: every move it might pick. Opponent: every perfect reply, plus every move at all for its
    // first move (every opening).
    const moves = m === botMark ? bestMoves(b, m) : oppAny ? emptyCells(b) : perfectMoves(b);
    for (const c of moves) { b[c] = m; walk(b, botMark, false); b[c] = null; }
  };
  walk(Array(9).fill(null), 'X', false);
  walk(Array(9).fill(null), 'O', true);
  assert.ok(lines > 0);
  assert.equal(losses, 0);
});

test('hard bot never loses to any opponent at all (exhaustive tree)', () => {
  let losses = 0;
  const walk = (b, botMark) => {
    const o = boardOutcome(b);
    if (o) { if (o !== 'draw' && o.mark !== botMark) losses++; return; }
    const m = toMove(b);
    for (const c of m === botMark ? bestMoves(b, m) : emptyCells(b)) { b[c] = m; walk(b, botMark); b[c] = null; }
  };
  walk(Array(9).fill(null), 'X');
  walk(Array(9).fill(null), 'O');
  assert.equal(losses, 0);
});

function botMatch(diff, games, seed) {
  const rng = mulberry32(seed);
  let w = 0, l = 0;
  for (let g = 0; g < games; g++) {
    let s = game.setup({ players: ['bot', 'rnd'], options: { rounds: 1 }, now: 0 });
    if (g % 2) s = game.setup({ players: ['rnd', 'bot'], options: { rounds: 1 }, now: 0 });
    while (s.phase === 'play') {
      let move;
      if (s.turn === 'bot') {
        const r = botMove(game.view(s, 'bot'), 'bot', diff, rng);
        assert.ok(r.thinkMs >= 400 && r.thinkMs <= 1400);
        move = r.move;
      } else { const f = emptyCells(s.board); move = { cell: f[Math.floor(rng() * f.length)] }; }
      assert.equal(game.validate(s, s.turn, move), null);
      s = game.apply(s, s.turn, move, { now: 0 });
    }
    if (s.winner === 'bot') w++; else if (s.winner === 'rnd') l++;
  }
  return { win: w / games, loss: l / games };
}

test('hard bot beats a random player more than 90% of games, never loses', () => {
  const r = botMatch('hard', 2000, 11);
  assert.ok(r.win > 0.9, JSON.stringify(r));
  assert.equal(r.loss, 0);
});

test('difficulty ladder: easy < medium < hard against a random player', () => {
  const e = botMatch('easy', 1500, 21), m = botMatch('medium', 1500, 22), h = botMatch('hard', 1500, 23);
  assert.ok(e.win < m.win && m.win < h.win, JSON.stringify({ e, m, h }));
});

test('easy bot takes a win in one about half the time', () => {
  const view = { phase: 'play', turn: 'b', marks: { b: 'X', a: 'O' }, board: ['X', 'X', null, 'O', 'O', null, null, null, null] };
  const rng = mulberry32(5);
  let took = 0;
  for (let i = 0; i < 2000; i++) if (botMove(view, 'b', 'easy', rng).move.cell === 2) took++;
  // 50% deliberate + 50% * 1/5 by chance = 60%
  assert.ok(took / 2000 > 0.5 && took / 2000 < 0.7, String(took));
  assert.equal(botMove(view, 'b', 'hard', rng).move.cell, 2);
});

test('bot returns null when it is not its turn or the round is over', () => {
  const s = start();
  assert.equal(botMove(game.view(s, B), B, 'hard', mulberry32(1)), null);
  assert.equal(botMove({ ...game.view(s, A), phase: 'between' }, A, 'hard', mulberry32(1)), null);
});

test('three missed turns in a row lose the match; a real move resets the count', async () => {
  const { default: g } = await import('./index.js');
  const P = ['ann', 'ben'];
  let s = g.setup({ players: P, options: { rounds: 5 }, now: 0 });
  s = g.onDeadline(s, { rng: () => 0, now: 40000 });           // ann auto (1)
  s = g.apply(s, 'ben', { cell: 8 }, { now: 41000 });
  s = g.onDeadline(s, { rng: () => 0, now: 80000 });           // ann auto (2)
  assert.equal(s.timeouts.ann, 2);
  s = g.apply(s, 'ben', { cell: s.board.indexOf(null) === 2 ? 6 : s.board.lastIndexOf(null) }, { now: 81000 });
  if (s.phase === 'play' && s.turn === 'ann') {
    s = g.onDeadline(s, { rng: () => 0, now: 120000 });        // ann third in a row
    assert.equal(s.phase, 'over'); assert.equal(s.winner, 'ben'); assert.equal(g.view(s).reason, 'timeout');
  }
  let r = g.setup({ players: P, options: {}, now: 0 });
  r = g.onDeadline(r, { rng: () => 0, now: 40000 });
  r = g.apply(r, 'ben', { cell: 8 }, { now: 41000 });
  r = g.apply(r, 'ann', { cell: 4 }, { now: 42000 });
  assert.equal(r.timeouts.ann, 0);
});
