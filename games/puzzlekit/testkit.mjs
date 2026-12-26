// Contract tests every race puzzle runs: determinism, hostile moves, solo tools, race results,
// deadlines, leaving, and no hidden data in views.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRng } from './race.js';

const P = ['a', 'b', 'c', 'd'];

export function contract({ id, rules, botMove, options = {}, scoring = false, hidden = [], shown = (board) => board }) {
  const start = (n = 1, seed = 5, opts = options) => rules.setup({ players: P.slice(0, n), options: opts, rng: seededRng(seed), now: 1000 });
  const botStep = (s, who, now = 2000, seed = 9) => {
    const { move } = botMove(rules.view(s, who), who, 'hard', seededRng(seed));
    assert.ok(move, 'bot has a move');
    assert.equal(rules.validate(s, who, move), null, JSON.stringify(move));
    return rules.apply(s, who, move, { now });
  };

  test(`${id}: same seed, same puzzle; state is plain JSON; 1 to 4 players`, () => {
    for (let n = 1; n <= 4; n += 1) {
      const s = start(n);
      assert.deepEqual(s, start(n));
      assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
      assert.deepEqual(rules.actors(s), P.slice(0, n));
      const [a] = [rules.view(s, 'a').mine.board];
      for (const p of P.slice(0, n)) assert.deepEqual(rules.view(s, p).mine.board, a, 'everyone gets the same puzzle');
    }
    if (id !== 'hanoi') assert.notDeepEqual([start(1, 5).puzzle, start(1, 5).boards.a.board], [start(1, 6).puzzle, start(1, 6).boards.a.board]);
  });

  test(`${id}: unknown option values fall back to defaults`, () => {
    const s = start(2, 5, { time: 999, size: 'x', discs: 99, difficulty: {} });
    for (const [k, o] of Object.entries(rules.options)) assert.ok(o.values.includes(s.options[k]), k);
  });

  test(`${id}: apply never mutates and hostile moves are refused`, () => {
    const s = start(2);
    const copy = JSON.stringify(s);
    for (const bad of [null, 1, 'x', [], {}, { type: 5 }, { type: 'nope' }, { type: 'resign', x: 1 }, { type: '__proto__' }]) {
      assert.ok(rules.validate(s, 'a', bad), JSON.stringify(bad));
      assert.equal(rules.apply(s, 'a', bad, { now: 2000 }), s);
    }
    assert.equal(rules.validate(s, 'zed', { type: 'resign' }), 'not-in-game');
    assert.equal(rules.validate(s, 'a', { type: 'hint' }), 'solo-only');
    assert.equal(rules.validate(s, 'a', { type: 'undo' }), 'solo-only');
    botStep(s, 'a');
    assert.equal(JSON.stringify(s), copy);
  });

  test(`${id}: views hide the other boards and anything secret`, () => {
    let s = start(2);
    s = botStep(s, 'b');
    for (const who of ['a', null, 'zed']) {
      const v = rules.view(s, who);
      const text = JSON.stringify(v);
      for (const word of ['secret', 'solution', 'seed', 'history', 'boards', ...hidden]) assert.ok(!text.includes(`"${word}"`), word);
      if (who === 'a') assert.deepEqual(v.mine.board, shown(s.boards.a.board, s));
      else assert.equal(v.mine, null);
      assert.equal(typeof v.progress.b, 'number');
    }
  });

  test(`${id}: solo has no clock, hint is legal to play, undo restores`, () => {
    let s = start(1);
    assert.equal(rules.deadline(s), null);
    assert.equal(rules.validate(s, 'a', { type: 'undo' }), 'nothing-to-undo');
    const before = s.boards.a.board;
    s = rules.apply(s, 'a', { type: 'hint' }, { now: 1500 });
    const { hint } = rules.view(s, 'a').mine;
    assert.equal(rules.validate(s, 'a', hint), null, JSON.stringify(hint));
    s = rules.apply(s, 'a', hint, { now: 1600 });
    assert.equal(rules.view(s, 'a').mine.hint, null);
    s = rules.apply(s, 'a', { type: 'undo' }, { now: 1700 });
    assert.deepEqual(s.boards.a.board, before);
  });

  test(`${id}: hard bot plays a race through; the result follows`, () => {
    let s = start(2);
    for (let i = 0; i < 2000 && !rules.result(s); i += 1) {
      if (scoring && i >= 20) break;
      s = botStep(s, 'a', 2000 + i, i + 1);
    }
    if (scoring) s = rules.onDeadline(s, { now: rules.deadline(s) });
    const r = rules.result(s);
    assert.deepEqual(r.winners, ['a']);
    assert.equal(r.draw, false);
    assert.equal(rules.validate(s, 'b', { type: 'resign' }), 'game-over');
    assert.deepEqual(rules.actors(s), []);
    assert.equal(rules.deadline(s), null);
  });

  test(`${id}: time limit, giving up and leaving`, () => {
    let s = start(2);
    const end = rules.deadline(s);
    assert.equal(end, 1000 + s.options.time * 60000);
    assert.equal(rules.onDeadline(s, { now: end - 1 }), s);
    const over = rules.onDeadline(s, { now: end });
    assert.equal(rules.result(over).draw, true);
    s = start(3);
    s = rules.removePlayer(s, 'b');
    assert.equal(rules.result(s), null);
    assert.equal(rules.validate(s, 'b', { type: 'resign' }), 'finished');
    s = rules.removePlayer(s, 'c');
    assert.deepEqual(rules.result(s).winners, ['a']);
    let t = start(2);
    t = rules.apply(t, 'a', { type: 'resign' }, { now: 2000 });
    assert.equal(rules.result(t), null);
    t = rules.apply(t, 'b', { type: 'resign' }, { now: 2000 });
    assert.ok(rules.result(t));
  });

  test(`${id}: bot moves are quick at every level`, () => {
    const s = start(1);
    for (const level of ['easy', 'medium', 'hard']) {
      const t0 = performance.now();
      const out = botMove(rules.view(s, 'a'), 'a', level, seededRng(1));
      assert.ok(performance.now() - t0 < 500);
      assert.ok(out.thinkMs >= 150 && out.thinkMs <= 6000);
    }
  });
}
