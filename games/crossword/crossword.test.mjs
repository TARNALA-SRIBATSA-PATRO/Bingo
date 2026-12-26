import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import { bank, generate } from './grid.js';
import { botMove } from './bot.js';
import { split, isLetter } from '../wordkit/akshar.js';
import { seeded, contract, BANNED } from '../wordkit/testkit.js';

const setup = (players = ['a', 'b'], options = {}) => rules.setup({ players, options, rng: seeded(4), now: 0 });
const openCells = (s) => s.solution.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
const fill = (s, id, cells = openCells(s)) => cells.reduce((st, i) => rules.apply(st, id, { type: 'set', cell: i, ch: st.solution[i] }, { now: 1 }), s);

test('clue banks are valid and family safe', () => {
  for (const lang of ['en', 'hi']) {
    const list = bank(lang);
    assert.ok(list.length >= 150, `${lang} ${list.length}`);
    for (const e of list) {
      assert.ok(e.clue.length > 3, e.word);
      assert.ok(e.letters.every((c) => isLetter(c, lang)), e.word);
      assert.ok(e.letters.length >= 2 && e.letters.length <= 9, e.word);
      assert.ok(!e.clue.includes(e.word) || e.word.length < 3, `clue gives away ${e.word}`);
      assert.ok(!BANNED.includes(e.word), e.word);
    }
    assert.equal(new Set(list.map((e) => e.clue)).size, list.length, 'clues are unique');
  }
});

test('generated grids are consistent: crossings agree and every run is an entry', () => {
  for (const lang of ['en', 'hi']) {
    for (const size of [7, 9]) {
      for (let seed = 1; seed <= 25; seed++) {
        const { solution, entries } = generate(lang, size, seeded(seed));
        assert.ok(entries.length >= 5, `${lang} ${size} ${seed}: ${entries.length}`);
        const words = new Set(bank(lang).map((e) => e.word));
        for (const e of entries) assert.ok(words.has(e.cells.map((i) => solution[i]).join('')));
        const runs = [];
        for (const down of [false, true]) {
          for (let a = 0; a < size; a++) {
            let run = [];
            for (let b = 0; b <= size; b++) {
              const i = down ? b * size + a : a * size + b;
              if (b < size && solution[i]) run.push(i);
              else { if (run.length > 1) runs.push(`${down}:${run}`); run = []; }
            }
          }
        }
        assert.deepEqual(runs.sort(), entries.map((e) => `${e.down}:${e.cells}`).sort());
      }
    }
  }
});

test('contract', () => contract(rules));

test('hidden information', () => {
  const s = setup();
  const v = rules.view(s, 'a');
  assert.equal(v.solution, null);
  const text = JSON.stringify(v);
  for (const secret of rules.chatSecrets(s, 'a')) if (secret.length > 3) assert.ok(!text.includes(`"${secret}"`));
  assert.ok(v.cells.every((c) => c === ''));
  const one = fill(s, 'b', [openCells(s)[0]]);
  assert.equal(rules.view(one, 'a').cells[openCells(s)[0]], '');
  assert.equal(rules.view(one, 'a').progress.b, 1);
  assert.equal(rules.view(one, null).cells, null);
});

test('moves, helps and locks', () => {
  let s = setup();
  const i = openCells(s)[0];
  const block = s.solution.indexOf(null);
  assert.equal(rules.validate(s, 'a', { type: 'set', cell: block, ch: 'a' }), 'bad-move');
  assert.equal(rules.validate(s, 'a', { type: 'set', cell: i, ch: 'ab' }), 'bad-chars');
  assert.equal(rules.validate(s, 'a', { type: 'set', cell: i, ch: '' }), 'no-change');
  assert.equal(rules.validate(s, 'a', { type: 'check', entry: 0 }), 'nothing-to-check');
  const bad = s.solution[i] === 'z' ? 'q' : 'z';
  s = rules.apply(s, 'a', { type: 'set', cell: i, ch: bad });
  const entry = s.entries.findIndex((e) => e.cells.includes(i));
  s = rules.apply(s, 'a', { type: 'check', entry });
  assert.deepEqual(rules.view(s, 'a').wrong, [i]);
  s = rules.apply(s, 'a', { type: 'reveal', cell: i });
  assert.equal(rules.view(s, 'a').cells[i], s.solution[i]);
  assert.equal(rules.validate(s, 'a', { type: 'set', cell: i, ch: 'a' }), 'cell-locked');
  s = rules.apply(s, 'a', { type: 'reveal', cell: openCells(s)[1] });
  assert.equal(rules.validate(s, 'a', { type: 'reveal', cell: openCells(s)[2] }), 'no-helps');
});

test('race: first correct grid wins; time: most correct', () => {
  let s = fill(setup(), 'b');
  assert.deepEqual(rules.result(s).winners, ['b']);
  assert.ok(rules.view(s, 'a').solution);
  s = fill(setup(), 'a', openCells(setup()).slice(0, 3));
  s = rules.onDeadline(s);
  assert.deepEqual(rules.result(s).winners, ['a']);
  assert.equal(rules.result(rules.onDeadline(setup())).draw, true);
});

test('together: a shared grid, everyone wins', () => {
  let s = setup(['a', 'b'], { mode: 'together' });
  const cells = openCells(s);
  s = fill(s, 'a', cells.slice(0, 4));
  assert.equal(rules.view(s, 'b').cells[cells[0]], s.solution[cells[0]]);
  s = fill(s, 'b', cells.slice(4));
  assert.deepEqual(rules.result(s).winners, ['a', 'b']);
});

test('leaving and solo', () => {
  assert.deepEqual(rules.result(rules.removePlayer(setup(), 'a')).winners, ['b']);
  const s = fill(setup(['a']), 'a');
  assert.deepEqual(rules.result(s).winners, ['a']);
});

test('bot writes only legal letters; hard finishes', () => {
  for (const lang of ['en', 'hi']) {
    for (const d of ['easy', 'medium', 'hard']) {
      const rng = seeded(8);
      let s = rules.setup({ players: ['bot'], options: { lang }, rng, now: 0 });
      for (let k = 0; k < 200 && !s.over; k++) {
        const { move } = botMove(rules.view(s, 'bot'), 'bot', d, rng);
        if (!move) break;
        assert.equal(rules.validate(s, 'bot', move), null);
        s = rules.apply(s, 'bot', move, { now: k });
      }
      if (d === 'hard') assert.equal(s.over, true, `${lang} hard finishes`);
    }
  }
  assert.ok(split('कमल', 'hi').length === 3);
});
