// Room screens' strings (i18n/en.game.js, hi.game.js): English reads exactly as the code it
// replaced, and the Hindi file fits the same keys. Key parity itself is in i18n.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import enGame from '../src/i18n/en.game.js';
import hiGame from '../src/i18n/hi.game.js';
import { t } from '../src/i18n/index.js';
import { TUTORIAL_COPY, localizeCopy } from '../src/utils/tutorialCopy.js';
import { suggestCall } from '../src/utils/botEngine.js';
import { coachReason } from '../src/utils/coachReason.js';

const EMOJI = /\p{Extended_Pictographic}/u;
const strings = (v) => (typeof v === 'string' ? [v] : Object.values(v || {}));

test('i18n game: same keys in English and Hindi, Hindi plain', () => {
  assert.deepEqual(Object.keys(enGame).filter(k => !(k in hiGame)), []);
  assert.deepEqual(Object.keys(hiGame).filter(k => !(k in enGame)), []);
  for (const [k, v] of Object.entries(hiGame)) {
    for (const s of strings(v)) {
      assert.ok(!s.includes('!'), `${k} has an exclamation mark`);
      assert.ok(!EMOJI.test(s), `${k} has an emoji`);
    }
  }
});

test('i18n game: the tutorial in English is the copy file, line for line', () => {
  assert.deepEqual(localizeCopy(t), TUTORIAL_COPY);
});

test('i18n game: the guide words its reasons exactly as suggestCall does', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let checked = 0;
  for (let round = 0; round < 60; round++) {
    const nums = Array.from({ length: 25 }, (_, i) => i + 1).sort(() => rnd() - 0.5);
    const board = Array.from({ length: 5 }, (_, r) => nums.slice(r * 5, r * 5 + 5));
    const order = Array.from({ length: 25 }, (_, i) => i + 1).sort(() => rnd() - 0.5);
    for (let n = 0; n < 24; n += 3) {
      const pick = suggestCall(board, order.slice(0, n));
      if (!pick) continue;
      assert.ok(pick.why, 'suggestCall gives why');
      assert.equal(coachReason(t, pick), pick.reason);
      checked++;
    }
  }
  assert.ok(checked > 100);
});

test('i18n game: English wording of a few replaced lines', () => {
  assert.equal(t('game.theirTurn', { name: 'Asha' }), "Asha's turn");
  assert.equal(t('game.forfeitOne', { names: 'Ravi', winner: t('game.youWin'), secs: 23 }), 'If Ravi does not come back, you win in 23 s.');
  assert.equal(t('result.botLines', { count: 1 }), 'Completed 1 line');
  assert.equal(t('result.botLines', { count: 0 }), 'Completed 0 lines');
  assert.equal(t('award.lucky-caller.detail', { count: 2 }), 'Their calls completed 2 lines for others');
});
