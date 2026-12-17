// Interface strings: every English key has a Hindi entry and the other way round, Hindi stays
// plain (no exclamation marks, no emoji), and Hindi only uses placeholders the English has.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import en from '../src/i18n/en.js';
import hi from '../src/i18n/hi.js';
import { t, tServer } from '../src/i18n/index.js';

const pairs = [['en.js / hi.js', en, hi]];
// Room screens' strings live in their own pair of files when present.
if (fs.existsSync(new URL('../src/i18n/en.game.js', import.meta.url))) {
  const enGame = (await import('../src/i18n/en.game.js')).default;
  const hiGame = (await import('../src/i18n/hi.game.js')).default;
  pairs.push(['en.game.js / hi.game.js', enGame, hiGame]);
}

// Hindi may use a number where the English spells it out (the server sends 'five lines').
const EXTRA_PLACEHOLDERS = { 'round.goal.lines': ['n'] };

const EMOJI = /\p{Extended_Pictographic}/u;
const strings = (v) => (typeof v === 'string' ? [v] : Object.values(v || {}));
const placeholders = (v) => new Set(strings(v).flatMap(s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1])));

for (const [name, a, b] of pairs) {
  test(`i18n ${name}: the same keys in both languages`, () => {
    const missingHi = Object.keys(a).filter(k => !(k in b));
    const extraHi = Object.keys(b).filter(k => !(k in a));
    assert.deepEqual(missingHi, [], 'keys missing from Hindi');
    assert.deepEqual(extraHi, [], 'Hindi keys with no English');
  });

  test(`i18n ${name}: Hindi is plain and uses known placeholders`, () => {
    for (const [k, v] of Object.entries(b)) {
      for (const s of strings(v)) {
        assert.equal(typeof s, 'string', k);
        assert.ok(!s.includes('!'), `${k} has an exclamation mark`);
        assert.ok(!EMOJI.test(s), `${k} has an emoji`);
      }
      assert.equal(typeof v, typeof a[k], `${k}: plural shape differs`);
      const allowed = new Set([...placeholders(a[k]), ...(EXTRA_PLACEHOLDERS[k] || [])]);
      for (const p of placeholders(v)) assert.ok(allowed.has(p), `${k}: {${p}} is not in the English`);
    }
  });
}

test('i18n: t falls back to English, interpolates and picks plurals', () => {
  assert.equal(t('lobby.title'), 'Lobby');
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(t('friends.nowFriends', { name: 'Asha' }), 'You and Asha are now friends.');
  assert.equal(t('daily.days', { count: 1 }), '1 day');
  assert.equal(t('daily.days', { count: 3 }), '3 days');
});

test('i18n: known server errors map to keys, others pass through', () => {
  assert.equal(tServer('Room not found'), 'Room not found');
  assert.equal(tServer('Room is full (max 4 players)'), 'The room is full.');
  assert.equal(tServer('Something new from the server.'), 'Something new from the server.');
});
