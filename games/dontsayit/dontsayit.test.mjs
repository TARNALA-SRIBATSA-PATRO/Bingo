import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { usesBanned, isRight, bannedForms } from './index.js';
import { botMove } from './bot.js';
import { CARDS } from './cards.js';
import { start, play, tick, fullGames, teamMatch, ids } from '../partykit/testkit.mjs';

const running = (n = 4, seed = 3) => { const s = start(rules, n, {}, seed); return play(rules, s, s.describer, { type: 'start' }); };
const mate = (s) => s.players.find((p) => s.teams[p] === s.turn && p !== s.describer);
const rival = (s) => s.players.find((p) => s.teams[p] !== s.turn);

test('card bank is complete and no bot clue uses a listed word', () => {
  assert.ok(CARDS.length >= 90);
  assert.equal(new Set(CARDS.map((c) => c.en)).size, CARDS.length);
  for (const c of CARDS) {
    assert.ok(c.en && c.hi && c.noEn.length >= 4 && c.noHi.length >= 4, c.en);
    assert.ok(c.clueEn.length >= 2 && c.clueHi.length >= 2, c.en);
    for (const t of [...c.clueEn, ...c.clueHi]) assert.ok(!usesBanned(c, t), `${c.en}: ${t}`);
  }
});

test('listed words are caught in both languages and disguises', () => {
  const c = CARDS.find((x) => x.en === 'elephant');
  for (const t of ['an elephant', 'ELEPHANTS', 'e l e p h a n t', 'it has a trunk', 'हाथी जैसा', 'haathi', 'big ears']) assert.ok(usesBanned(c, t), t);
  assert.ok(!usesBanned(c, 'a heavy grey giant'));
  assert.ok(isRight(c, 'Elephant'));
  assert.ok(isRight(c, 'हाथी'));
  assert.ok(!isRight(c, 'lion'));
});

test('the card is hidden from the guessing team', () => {
  const s = running(6);
  const card = CARDS[s.card];
  for (const id of [...ids(6), null]) {
    const v = rules.view(s, id);
    const sees = id === s.describer || (id !== null && s.teams[id] !== s.turn);
    assert.equal(Boolean(v.card), sees, String(id));
    if (!sees) assert.ok(!JSON.stringify(v).includes(card.en), 'no leak');
  }
  assert.deepEqual(rules.chatSecrets(s, s.describer), bannedForms(card));
  assert.ok(rules.chatSecrets(s, mate(s)).includes(card.en));
});

test('clues, guesses, skips and buzzes', () => {
  let s = running();
  const card = CARDS[s.card];
  assert.equal(rules.validate(s, s.describer, { type: 'clue', text: card.en }), 'banned-word');
  assert.equal(rules.validate(s, s.describer, { type: 'clue', text: 'ok', card: 99 }), 'card-changed');
  assert.equal(rules.validate(s, mate(s), { type: 'clue', text: 'hello' }), 'not-your-turn');
  assert.equal(rules.validate(s, rival(s), { type: 'guess', text: 'x' }), 'not-your-turn');
  assert.equal(rules.validate(s, mate(s), { type: 'buzz', card: s.cardNo }), 'not-your-turn');
  const got = play(rules, s, mate(s), { type: 'guess', text: card.en });
  assert.equal(got.scores[s.turn], 1);
  assert.notEqual(got.card, s.card);
  const buzzed = play(rules, got, rival(got), { type: 'buzz', card: got.cardNo });
  assert.equal(buzzed.scores[s.turn], 0);
  const twice = play(rules, buzzed, rival(buzzed), { type: 'buzz', card: buzzed.cardNo });
  assert.equal(rules.validate(twice, rival(twice), { type: 'buzz', card: twice.cardNo }), 'no-buzzes');
  for (let i = 0; i < 3; i++) s = play(rules, s, s.describer, { type: 'skip' });
  assert.equal(rules.validate(s, s.describer, { type: 'skip' }), 'no-skips');
});

test('timers move the turns on and the game ends', () => {
  let s = start(rules, 4, { turns: 2 });
  for (let i = 0; i < 20 && s.phase !== 'over'; i++) s = tick(rules, s);
  assert.equal(s.phase, 'over');
  assert.equal(rules.result(s).draw, true);
});

test('a leaving describer hands on, a broken team ends it', () => {
  const s = running(6);
  const next = rules.removePlayer(s, s.describer, { now: 5 });
  assert.equal(next.phase, 'ready');
  assert.notEqual(next.describer, s.describer);
  const end = rules.removePlayer(rules.removePlayer(s, 'p0', { now: 5 }), 'p2', { now: 5 });
  assert.equal(end.phase, 'over');
  assert.equal(end.winner, 1);
});

test('bots finish every table size and hard beats easy', () => {
  fullGames(rules, botMove);
  const bot = (d) => (v, id, rng) => botMove(v, id, d, rng);
  assert.ok(teamMatch(rules, bot('hard'), bot('easy'), 40).score > 0.7);
});
