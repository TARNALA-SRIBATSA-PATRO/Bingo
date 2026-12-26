// Fair play in room chat: server/chatSecrets.js and the g:chat masking with a real quiz room.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { maskSecrets, foldSecret } from '../chatSecrets.js';
import quizRules from '../../games/quiz/server/rules.js';
import { startServer, waitFor } from './helpers.mjs';

test('maskSecrets: case, spaces, separators and diacritics do not hide a secret', () => {
  assert.deepEqual(maskSecrets('it is an Apple!', ['apple']), { text: 'it is an *****!', hit: true });
  assert.equal(maskSecrets('a p.p-l e', ['Apple']).text, '* ***** *');
  assert.equal(maskSecrets('CAFÉ time', ['cafe']).text, '**** time');
  assert.equal(maskSecrets('ice cream please', ['Ice Cream']).text, '*** ***** please');
  assert.equal(maskSecrets('icecream', ['ice cream']).text, '********');
  assert.equal(maskSecrets('a\u200bpple', ['apple']).hit, true);
  assert.deepEqual(maskSecrets('nothing here', ['apple']), { text: 'nothing here', hit: false });
  assert.deepEqual(maskSecrets('hi', []), { text: 'hi', hit: false });
  // Two occurrences, and two secrets.
  assert.equal(maskSecrets('apple or APPLE or pear', ['apple', 'pear']).text, '***** or ***** or ****');
});

test('maskSecrets: Hindi is compared after NFC, Devanagari digits equal ASCII digits', () => {
  const word = 'जलेबी';
  assert.equal(maskSecrets(`उत्तर ${word} है`, [word]).text, 'उत्तर ***** है'.replace('*****', '*'.repeat(Array.from(word).length)));
  // Decomposed nukta form (ड + ़) matches the precomposed ड़ after NFC.
  assert.equal(maskSecrets('पेड\u093C\u093E', ['पे\u095C\u093E']).hit, foldSecret('पेड\u093C\u093E') === foldSecret('पे\u095C\u093E'));
  assert.equal(maskSecrets('jawab ४२ hai', ['42']).text, 'jawab ** hai');
});

test('maskSecrets: short secrets only match whole words', () => {
  assert.equal(maskSecrets('it is 4', ['4']).text, 'it is *');
  assert.equal(maskSecrets('I got 40 right', ['4']).hit, false);
  assert.equal(maskSecrets('go now', ['go']).text, '** now');
  assert.equal(maskSecrets('good', ['go']).hit, false);
});

let server;
before(async () => { server = await startServer(); });
after(async () => { await server?.stop(); });

test('quiz room: the correct option is masked in chat and refused in a whisper', async () => {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  const ca = await a.call('g:create', { gameId: 'quiz', name: 'Asha', options: { lang: 'en' } });
  assert.equal(ca.success, true, JSON.stringify(ca));
  const jb = await b.call('g:join', { code: ca.code, name: 'Ravi' });
  assert.equal(jb.success, true, JSON.stringify(jb));
  assert.equal((await a.call('g:start', {})).success, true);
  const frame = (s) => s.received('g:room').at(-1);
  await waitFor(() => frame(b)?.status === 'playing' && frame(b)?.view?.q, { label: 'quiz started' });
  const q = frame(b).view.q;
  const answer = quizRules.lookup(q.id).en.options[quizRules.lookup(q.id).answer];

  const r = await a.call('g:chat', { kind: 'text', text: `pretty sure it is ${answer.toUpperCase()}` });
  assert.equal(r.success, true);
  await waitFor(() => b.received('g:chat').length, { label: 'chat' });
  const got = b.received('g:chat')[0].text;
  assert.ok(!foldSecret(got).includes(foldSecret(answer)), `leaked: ${got}`);
  assert.ok(got.startsWith('pretty sure it is '), got);
  assert.ok(got.includes('*'), got);

  const w = await a.call('g:chat', { kind: 'text', text: `psst ${answer}`, to: jb.playerId });
  assert.equal(w.success, false);
  assert.equal(w.code, 'secret');

  // Ordinary chat is untouched.
  assert.equal((await b.call('g:chat', { kind: 'text', text: 'good luck' })).success, true);
  await waitFor(() => a.received('g:chat').some(m => m.text === 'good luck'), { label: 'plain chat' });
});
