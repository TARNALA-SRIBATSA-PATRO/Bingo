import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import { botMove } from './bot.js';
import { PROMPTS } from './prompts.js';
import { start, play, tick, fullGames, soloMatch } from '../partykit/testkit.mjs';

const vote = (pick, guess = pick) => ({ type: 'vote', pick, guess });

test('prompts are complete and unique', () => {
  assert.ok(PROMPTS.length >= 60);
  assert.equal(new Set(PROMPTS.map((p) => p.en.join('|'))).size, PROMPTS.length);
  for (const p of PROMPTS) assert.ok(p.en[0] && p.en[1] && p.hi[0] && p.hi[1] && p.lean >= 1 && p.lean <= 9, p.en[0]);
});

test('votes stay hidden until everyone has voted', () => {
  let s = start(rules, 3);
  s = play(rules, s, 'p0', vote(1));
  const other = rules.view(s, 'p1');
  assert.equal(other.votes, null);
  assert.equal(other.mine, null);
  assert.deepEqual(other.voted, ['p0']);
  assert.deepEqual(rules.view(s, 'p0').mine, { pick: 1, guess: 1 });
  assert.equal(rules.validate(s, 'p0', vote(0)), 'already-voted');
  assert.equal(rules.validate(s, 'p1', vote(2)), 'bad-move');
  s = play(rules, s, 'p1', vote(1, 0));
  s = play(rules, s, 'p2', vote(0, 1));
  assert.equal(s.phase, 'reveal');
  assert.equal(s.last.majority, 1);
  assert.deepEqual(s.scores, { p0: 1, p1: 0, p2: 1 });
});

test('a tie scores nothing; timeouts and leavers move on', () => {
  let s = start(rules, 2, { rounds: 5 });
  s = play(rules, s, 'p0', vote(0));
  s = play(rules, s, 'p1', vote(1));
  assert.equal(s.last.majority, null);
  for (let i = 0; i < 20 && s.phase !== 'over'; i++) s = tick(rules, s);
  assert.equal(s.round, 5);
  assert.equal(rules.result(s).draw, true);
  let t = play(rules, start(rules, 3), 'p0', vote(0));
  t = play(rules, t, 'p1', vote(0));
  assert.equal(rules.removePlayer(t, 'p2', { now: 1 }).phase, 'reveal');
});

test('bots finish every table size and hard reads the room better', () => {
  fullGames(rules, botMove);
  const bot = (d) => (v, id, rng) => botMove(v, id, d, rng);
  assert.ok(soloMatch(rules, bot('hard'), bot('easy'), 200).winRate > 0.45);
});
