import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { isRight } from './index.js';
import { botMove } from './bot.js';
import { BANK } from './prompts.js';
import { start, play, tick, fullGames, ids } from '../partykit/testkit.mjs';

const acting = (n = 4) => { const s = start(rules, n); return play(rules, s, s.actor, { type: 'start' }); };
const mate = (s) => s.players.find((p) => s.teams[p] === s.turn && p !== s.actor);

test('prompt bank is complete and unique', () => {
  assert.ok(BANK.length >= 70);
  assert.equal(new Set(BANK.map((p) => p.en)).size, BANK.length);
  for (const p of BANK) assert.ok(p.en && p.hi && p.mimeEn && p.mimeHi && p.cat, p.en);
});

test('the guessing team never gets the prompt', () => {
  const s = acting(6);
  const p = BANK[s.prompt];
  for (const id of [...ids(6), null]) {
    const v = rules.view(s, id);
    const sees = id === s.actor || (id !== null && s.teams[id] !== s.turn);
    assert.equal(Boolean(v.prompt), sees, String(id));
    if (!sees) assert.ok(!JSON.stringify(v).includes(p.en));
  }
  assert.deepEqual(rules.chatSecrets(s, mate(s)), [p.en, p.hi]);
});

test('typed guesses score, close titles count', () => {
  const s = acting();
  const p = BANK[s.prompt];
  assert.ok(isRight(p, p.en.toUpperCase()));
  assert.ok(isRight(p, p.hi));
  assert.ok(!isRight(p, 'something else'));
  const miss = play(rules, s, mate(s), { type: 'guess', text: 'something else' });
  assert.equal(miss.phase, 'act');
  const hit = play(rules, s, mate(s), { type: 'guess', text: p.en });
  assert.equal(hit.phase, 'sum');
  assert.equal(hit.scores[s.turn], 2);
  assert.equal(rules.validate(s, s.actor, { type: 'guess', text: p.en }), 'not-your-turn');
});

test('spoken answers need the judge from the other team', () => {
  const s = acting();
  const claim = play(rules, s, s.actor, { type: 'got' }, 3000);
  assert.notEqual(claim.teams[claim.judge], claim.turn);
  assert.equal(rules.validate(claim, s.actor, { type: 'confirm', ok: true }), 'not-your-turn');
  assert.equal(rules.validate(claim, claim.judge, { type: 'confirm', ok: 'yes' }), 'bad-move');
  assert.equal(play(rules, claim, claim.judge, { type: 'confirm', ok: false }).phase, 'act');
  assert.equal(play(rules, claim, claim.judge, { type: 'confirm', ok: true }).scores[s.turn], 2);
  assert.equal(tick(rules, claim).scores[s.turn], 2, 'a silent judge lets the claim stand');
});

test('swaps, sign cards and the category option', () => {
  let s = start(rules, 4, { category: 'actions' });
  assert.equal(BANK[s.prompt].cat, 'actions');
  s = play(rules, s, s.actor, { type: 'swap' });
  s = play(rules, s, s.actor, { type: 'swap' });
  assert.equal(rules.validate(s, s.actor, { type: 'swap' }), 'no-swaps');
  s = play(rules, s, s.actor, { type: 'start' });
  assert.equal(rules.view(s, mate(s)).mime.length, 0);
  for (let i = 0; i < 3; i++) s = play(rules, s, s.actor, { type: 'mime' });
  assert.equal(rules.view(s, mate(s)).mime.length, 3);
  assert.equal(rules.validate(s, s.actor, { type: 'mime' }), 'no-more-cards');
});

test('timeouts end the game; leavers are handled', () => {
  let s = start(rules, 4, { turns: 2 });
  for (let i = 0; i < 30 && s.phase !== 'over'; i++) s = tick(rules, s);
  assert.equal(s.phase, 'over');
  const a = acting(6);
  assert.equal(rules.removePlayer(a, a.actor, { rng: () => 0.3, now: 1 }).phase, 'ready');
  const end = rules.removePlayer(rules.removePlayer(a, 'p1', { rng: () => 0.3, now: 1 }), 'p3', { rng: () => 0.3, now: 1 });
  assert.equal(end.winner, 0);
});

test('bots finish every table size', () => fullGames(rules, botMove));
