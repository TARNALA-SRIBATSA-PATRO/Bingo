import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { TRAP, NEUTRAL } from './index.js';
import { botMove } from './bot.js';
import { WORDS, THEMES } from './words.js';
import { start, play, tick, fullGames, teamMatch, ids } from '../partykit/testkit.mjs';

const clue = (word = 'zebra', count = 2) => ({ type: 'clue', word, count });
const guideOf = (s) => s.guides[s.turn];
const guesserOf = (s) => s.players.find((p) => s.teams[p] === s.turn && p !== guideOf(s));
const cellOf = (s, kind) => s.key.findIndex((k, i) => k === kind && !s.open[i]);

test('word bank is paired, unique and every word has at least two links', () => {
  assert.ok(WORDS.length >= 140 && THEMES.length >= 60);
  assert.equal(new Set(WORDS.map((w) => w.en)).size, WORDS.length);
  WORDS.forEach((w, i) => {
    assert.ok(w.en && w.hi, w.en);
    assert.ok(THEMES.filter((t) => t.members.includes(i)).length >= 2, w.en);
  });
});

test('setup deals 25 words: 8, 7, 9 and one trap', () => {
  const s = start(rules, 4);
  const count = (k) => s.key.filter((x) => x === k).length;
  assert.deepEqual([count(s.first), count(1 - s.first), count(NEUTRAL), count(TRAP)], [8, 7, 9, 1]);
  assert.equal(new Set(s.cells).size, 25);
  assert.throws(() => start(rules, 3));
  assert.throws(() => start(rules, 9));
});

test('only guides see the key', () => {
  const s = start(rules, 6);
  for (const id of [...ids(6), null, 'stranger']) {
    const v = rules.view(s, id);
    if (s.guides.includes(id)) assert.deepEqual(v.key, s.key);
    else assert.ok(v.key.every((k) => k === null), String(id));
  }
  assert.ok(rules.chatSecrets(s, s.guides[0]).length >= 50);
  assert.deepEqual(rules.chatSecrets(s, ids(6).find((p) => !s.guides.includes(p))), []);
});

test('clue and tap rules', () => {
  let s = start(rules, 4);
  const word = WORDS[s.cells[0]];
  assert.equal(rules.validate(s, guideOf(s), clue(word.en)), 'clue-on-board');
  assert.equal(rules.validate(s, guideOf(s), clue(word.hi)), 'clue-on-board');
  assert.equal(rules.validate(s, guideOf(s), clue(`${word.en}s`)), 'clue-on-board');
  assert.equal(rules.validate(s, guideOf(s), clue('two words')), 'bad-clue');
  assert.equal(rules.validate(s, guideOf(s), clue('vodka')), 'unsafe-clue');
  assert.equal(rules.validate(s, guideOf(s), clue('zebra', 0)), 'bad-count');
  assert.equal(rules.validate(s, guesserOf(s), clue()), 'guide-only');
  assert.equal(rules.validate(s, s.guides[1 - s.turn], clue()), 'not-your-turn');
  assert.equal(rules.validate(s, guideOf(s), { type: 'tap', cell: 0 }), 'wrong-phase');
  assert.equal(rules.validate(s, guideOf(s), null), 'bad-move');
  s = play(rules, s, guideOf(s), clue('zebra', 1));
  assert.equal(rules.validate(s, guideOf(s), { type: 'tap', cell: 0 }), 'guide-cannot-guess');
  assert.equal(rules.validate(s, guesserOf(s), { type: 'tap', cell: 25 }), 'bad-cell');
  const team = s.turn;
  s = play(rules, s, guesserOf(s), { type: 'tap', cell: cellOf(s, team) });
  assert.equal(s.turn, team);
  s = play(rules, s, guesserOf(s), { type: 'tap', cell: cellOf(s, team) });
  assert.equal(s.turn, 1 - team, 'count + 1 guesses, then the turn passes');
});

test('the trap ends the game and a neutral word ends the turn', () => {
  let s = start(rules, 4);
  const team = s.turn;
  s = play(rules, s, guideOf(s), clue());
  const n = play(rules, s, guesserOf(s), { type: 'tap', cell: cellOf(s, NEUTRAL) });
  assert.equal(n.turn, 1 - team);
  const t = play(rules, s, guesserOf(s), { type: 'tap', cell: cellOf(s, TRAP) });
  assert.equal(t.phase, 'over');
  assert.equal(rules.result(t).winners.length, 2);
  assert.ok(rules.result(t).winners.every((p) => t.teams[p] === 1 - team));
  assert.ok(rules.view(t, null).key.every((k) => k !== null));
});

test('timeouts pass the turn and leavers are handled', () => {
  const s = start(rules, 6);
  assert.equal(tick(rules, s).turn, 1 - s.turn);
  const guide = s.guides[0];
  const promoted = rules.removePlayer(s, guide, {});
  assert.notEqual(promoted.guides[0], guide);
  assert.equal(promoted.phase, 'clue');
  const short = rules.removePlayer(rules.removePlayer(s, 'p0', {}), 'p2', {});
  assert.equal(short.phase, 'over');
  assert.equal(short.winner, 1);
});

test('bots finish every table size and hard beats easy', () => {
  fullGames(rules, botMove);
  const bot = (d) => (v, id, rng) => botMove(v, id, d, rng);
  assert.ok(teamMatch(rules, bot('hard'), bot('easy'), 60).score > 0.7);
});
