// Player names need at least one letter or digit (in any script); punctuation-only names are refused.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName } from '../names.js';

test('a name of only punctuation or symbols is no name', () => {
  for (const bad of ['.;,', '!!!', '---', ' . ', '***', '()']) assert.equal(normalizeName(bad), '', bad);
  assert.equal(normalizeName('Asha'), 'Asha');
  assert.equal(normalizeName('आशा'), 'आशा');
  assert.equal(normalizeName('7'), '7');
  assert.equal(normalizeName('.Asha.'), '.Asha.');
});

// names.js pulls in moderation and admin modules that keep timers alive; let this file finish.
after(() => { setTimeout(() => process.exit(process.exitCode || 0), 200); });
