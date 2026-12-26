import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTION_GAMES } from '../../games/progressSections.js';

test('daily goal sections match the hub catalog', () => {
  const source = readFileSync(new URL('../src/play/catalog.js', import.meta.url), 'utf8');
  const rows = [...source.matchAll(/\{ id: '(\w+)', section: '(\w+)'/g)];
  assert.equal(rows.length, Object.values(SECTION_GAMES).join(' ').split(' ').length);
  for (const [, id, section] of rows) assert.ok(SECTION_GAMES[section].split(' ').includes(id), id);
});

test('progress words exist in both languages', async () => {
  const { DICTS } = await import('../src/progress/text.js');
  assert.deepEqual(Object.keys(DICTS.hi).sort(), Object.keys(DICTS.en).sort());
  assert.deepEqual(Object.keys(DICTS.hi.frame), Object.keys(DICTS.en.frame));
});
