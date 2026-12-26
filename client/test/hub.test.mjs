// Hub favourites, recently played, categories and search.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); }
};
const { FAV_KEY, getFavorites, toggleFavorite, moveFavorite } = await import('../src/play/favorites.js');
const { getRecent, markPlayed } = await import('../src/play/recent.js');
const { CATEGORIES, KNOWN_IDS, POPULAR_INDIA, MORE, categoriesOf, searchWords } = await import('../src/play/categories.js');
const { buildIndex, searchGames } = await import('../src/play/search.js');

beforeEach(() => store.clear());

test('favourites keep the order they were added and are versioned', () => {
  assert.equal(toggleFavorite('ludo'), true);
  toggleFavorite('chess');
  toggleFavorite('rummy');
  assert.deepEqual(getFavorites(), ['ludo', 'chess', 'rummy']);
  assert.deepEqual(JSON.parse(store.get(FAV_KEY)), { v: 1, ids: ['ludo', 'chess', 'rummy'] });
  assert.equal(toggleFavorite('chess'), false);
  assert.deepEqual(getFavorites(), ['ludo', 'rummy']);
  assert.equal(getFavorites(), getFavorites(), 'same array until it changes');
});

test('favourites move up and down, skipping ids that are not shown', () => {
  ['ludo', 'gone', 'chess'].forEach(toggleFavorite);
  assert.equal(moveFavorite('chess', -1, ['ludo', 'chess']), true);
  assert.deepEqual(getFavorites(), ['chess', 'gone', 'ludo']);
  assert.equal(moveFavorite('chess', -1), false);
  assert.equal(moveFavorite('nothere', 1), false);
});

test('bad stored favourites are ignored', () => {
  for (const raw of ['{', '[]', '{"v":2,"ids":["ludo"]}', 'null']) {
    store.set(FAV_KEY, raw);
    assert.deepEqual(getFavorites(), []);
  }
  store.set(FAV_KEY, '{"v":1,"ids":["ludo",5,"<x>","ludo"]}');
  assert.deepEqual(getFavorites(), ['ludo']);
  assert.equal(toggleFavorite('BAD ID'), false);
});

test('recently played: newest first, started and finished games merged, six at most', () => {
  store.set('khelo_stats_v1', JSON.stringify({ log: [{ g: 'rps', r: 'win', at: 50 }, { g: 'ludo', r: 'win', at: 500 }] }));
  ['chess', 'ludo', 'dots', 'go', 'hex', 'math', 'quiz'].forEach((id, i) => markPlayed(id, 100 + i));
  assert.deepEqual(getRecent(), ['ludo', 'quiz', 'math', 'hex', 'go', 'dots']);
  assert.deepEqual(getRecent(['chess', 'rps']), ['chess', 'rps']);
});

test('every game in the build and the catalog has categories and search words', () => {
  const dir = new URL('../src/games/', import.meta.url);
  const folders = fs.readdirSync(dir).filter(id => fs.existsSync(new URL(`${id}/meta.js`, dir)));
  const catalog = [...fs.readFileSync(new URL('../src/play/catalog.js', import.meta.url), 'utf8').matchAll(/\{ id: '([a-z0-9]+)', section/g)].map(m => m[1]);
  assert.ok(catalog.length > 20);
  for (const id of new Set([...folders, ...catalog, ...POPULAR_INDIA])) assert.ok(KNOWN_IDS.includes(id), `${id} is missing from play/categories.js`);
  for (const id of KNOWN_IDS) {
    assert.ok(searchWords(id), id);
    for (const c of categoriesOf(id)) assert.ok(CATEGORIES.includes(c), `${id}: ${c}`);
  }
});

test('meta.js category and tags win; unknown ids are More', () => {
  assert.deepEqual(categoriesOf('ludo', { category: 'party', tags: ['board', 'nonsense'] }), ['party', 'board']);
  assert.deepEqual(categoriesOf('ludo', {}), ['board', 'indian', 'party']);
  assert.deepEqual(categoriesOf('somethingnew'), [MORE]);
  assert.deepEqual(categoriesOf('constructor'), [MORE]);
});

test('search finds names in English, Hinglish and Hindi', () => {
  const game = (id, en, hi, tag = '') => ({ id, names: [en, hi], words: [tag, searchWords(id), ...categoriesOf(id)] });
  const index = buildIndex([
    game('chess', 'Chess', 'शतरंज'),
    game('tictactoe', 'Tic Tac Toe', 'टिक टैक टो'),
    game('snakes', 'Snakes and Ladders', 'साँप सीढ़ी'),
    game('ludo', 'Ludo', 'लूडो', 'Roll the dice'),
    game('rummy', 'Rummy', 'रमी')
  ]);
  for (const q of ['ludo', 'LUD', 'लूडो', 'लू', 'dice']) assert.deepEqual(searchGames(index, q), ['ludo'], q);
  assert.deepEqual(searchGames(index, 'tictac'), ['tictactoe']);
  assert.deepEqual(searchGames(index, 'shatranj'), ['chess']);
  assert.deepEqual(searchGames(index, 'सांप'), ['snakes']);
  assert.deepEqual(searchGames(index, 'saanp seedhi'), ['snakes']);
  assert.deepEqual(searchGames(index, 'cards'), ['rummy']);
  assert.deepEqual(searchGames(index, 'zzzz'), []);
  assert.equal(searchGames(index, '  ').length, 5);
});
