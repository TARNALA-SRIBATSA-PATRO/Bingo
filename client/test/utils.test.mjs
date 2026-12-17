// Unit tests for pure client utils: round result wording, chat limits, the call suggestion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describeRound, historyLine, joinNames, isDrawResult } from '../src/utils/roundResult.js';
import { charCount, clampChars, CHAT_MAX_LENGTH, REACTIONS } from '../src/utils/chat.js';
import { suggestCall, checkBingoLines } from '../src/utils/botEngine.js';

const asha = { id: 'p1', name: 'Asha' };
const ravi = { id: 'p2', name: 'Ravi' };
const meera = { id: 'p3', name: 'Meera' };

test('joinNames', () => {
  assert.equal(joinNames([]), '');
  assert.equal(joinNames(['Asha']), 'Asha');
  assert.equal(joinNames(['Asha', 'Ravi']), 'Asha and Ravi');
  assert.equal(joinNames(['Asha', 'Ravi', 'Meera']), 'Asha, Ravi and Meera');
});

test('describeRound: win and loss', () => {
  const r = { winners: [asha], reason: 'bingo' };
  assert.deepEqual(describeRound(r, { playerId: 'p1' }), { kind: 'win', title: 'You won', subtitle: 'You reached five lines first.', short: 'You won' });
  const loss = describeRound(r, { playerId: 'p2', round: 3 });
  assert.equal(loss.kind, 'loss');
  assert.equal(loss.title, 'Asha won');
  assert.equal(loss.subtitle, 'Asha reached five lines first in round 3.');
});

test('describeRound: bot wording', () => {
  const r = { winners: [{ id: 'bot-opponent', name: 'Bot' }], reason: 'bingo' };
  assert.equal(describeRound(r, { playerId: 'p1', isBot: true }).title, 'The bot won');
});

test('describeRound: draw never names a winner', () => {
  const two = describeRound({ winners: [], draw: true, tied: [asha, ravi], reason: 'draw' }, { playerId: 'p1' });
  assert.equal(two.kind, 'draw');
  assert.equal(two.title, "It's a draw");
  assert.equal(two.subtitle, 'You and Ravi both reached five lines on the same call. No wins awarded.');
  const three = describeRound({ draw: true, tied: [asha, ravi, meera], reason: 'draw' }, { playerId: 'x' });
  assert.equal(three.subtitle, 'Asha, Ravi and Meera all reached five lines on the same call. No wins awarded.');
  assert.equal(isDrawResult({ winners: [asha, ravi] }), true, 'legacy entries with two winners are draws');
});

test('describeRound: opponent left and abandoned', () => {
  const left = describeRound({ winners: [asha], reason: 'opponent-left', leftNames: ['Ravi'] }, { playerId: 'p1' });
  assert.equal(left.kind, 'win');
  assert.equal(left.subtitle, 'You won. Ravi left the round.');
  const other = describeRound({ winners: [asha], reason: 'opponent-left', leftNames: [] }, { playerId: 'p2' });
  assert.equal(other.subtitle, 'Asha won. The other player left.');
  const gone = describeRound({ winners: [], reason: 'abandoned' }, { playerId: 'p1' });
  assert.equal(gone.kind, 'ended');
});

test('describeRound: mode goals', () => {
  assert.equal(describeRound({ winners: [asha], goal: 'three lines' }, { playerId: 'p1' }).subtitle, 'You reached three lines first.');
  assert.equal(describeRound({ winners: [asha], goal: 'the four corners' }, { playerId: 'p1' }).subtitle, 'You completed the four corners first.');
});

test('historyLine', () => {
  assert.deepEqual(historyLine({ draw: true, tied: [asha, ravi] }), { draw: true, text: 'Draw' });
  assert.equal(historyLine({ winners: [asha], reason: 'bingo' }).text, 'Asha won');
  assert.equal(historyLine({ winners: [asha], reason: 'opponent-left', leftNames: ['Ravi', 'Meera'] }).text, 'Asha won. Ravi and Meera left');
  assert.equal(historyLine({ winners: [{ id: 'bot-opponent', name: 'Bot' }] }, { isBot: true }).text, 'The bot won');
  assert.equal(historyLine({ winners: [], reason: 'abandoned' }).ended, true);
});

test('chat: characters are counted as code points, emoji are not split', () => {
  assert.equal(charCount('hello'), 5);
  assert.equal(charCount('\u{1F44D}'), 1);
  assert.equal(charCount('\u{1F44D}\u{1F525}a'), 3);
  assert.equal(charCount(null), 0);
  const long = '\u{1F525}'.repeat(CHAT_MAX_LENGTH + 5);
  const cut = clampChars(long);
  assert.equal(charCount(cut), CHAT_MAX_LENGTH);
  assert.ok(!/[\uD800-\uDBFF]$/.test(cut), 'no lone surrogate at the end');
  assert.equal(clampChars('short'), 'short');
});

test('chat: the reaction list and length limit match the server', () => {
  const server = fs.readFileSync(new URL('../../server/index.js', import.meta.url), 'utf8');
  const len = server.match(/const CHAT_MAX_LENGTH = (\d+)/);
  assert.ok(len, 'server CHAT_MAX_LENGTH found');
  assert.equal(Number(len[1]), CHAT_MAX_LENGTH);
  const set = server.match(/const CHAT_REACTIONS = new Set\(\[([^\]]*)\]\)/);
  assert.ok(set, 'server CHAT_REACTIONS found');
  const serverList = [...set[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.deepEqual([...serverList].sort(), REACTIONS.map(r => r.emoji).sort());
});

const ORDERED = [0, 1, 2, 3, 4].map(r => [1, 2, 3, 4, 5].map(c => r * 5 + c));

test('suggestCall: completes a line that is one short', () => {
  const s = suggestCall(ORDERED, [1, 2, 3, 4]);
  assert.equal(s.number, 5);
  assert.equal(s.row, 0);
  assert.equal(s.col, 4);
  assert.ok(s.completes >= 1);
  assert.match(s.reason, /^Completes/);
});

test('suggestCall: finishes the fifth line when four are done', () => {
  // Rows 1-4 complete (1..20), row 5 has four marked: calling 25 is the fifth line.
  const called = [...Array.from({ length: 20 }, (_, i) => i + 1), 21, 22, 23, 24];
  const s = suggestCall(ORDERED, called);
  assert.equal(s.number, 25);
  assert.equal(s.reason, 'Finishes your fifth line');
});

test('suggestCall: always an uncalled number on the card, null when none are left', () => {
  const called = [7, 13, 19];
  const s = suggestCall(ORDERED, called);
  assert.ok(s.number >= 1 && s.number <= 25 && !called.includes(s.number));
  assert.equal(ORDERED[s.row][s.col], s.number);
  assert.equal(typeof s.reason, 'string');
  assert.equal(suggestCall(ORDERED, Array.from({ length: 25 }, (_, i) => i + 1)), null);
  assert.equal(suggestCall(null, []), null);
});

test('checkBingoLines counts rows, columns and diagonals', () => {
  const marked = new Set([1, 2, 3, 4, 5, 7, 13, 19, 25]);
  assert.deepEqual(checkBingoLines(ORDERED, marked).sort(), ['diag-main', 'row-0']);
  assert.deepEqual(checkBingoLines(null, marked), []);
});
