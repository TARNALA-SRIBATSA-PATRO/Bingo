// Edge cases on the device: an offline bot game survives a reload (play/localEngine.js snapshot and
// resume, play/localSave.js), and a code file missing after a deploy is recognised for one reload
// (utils/chunkReload.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

// sessionStorage for node.
const store = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};

const { createLocalRoom } = await import('../src/play/localEngine.js');
const { loadLocalGame, saveLocalGame, dropLocalGame } = await import('../src/play/localSave.js');
const { isChunkLoadError } = await import('../src/utils/chunkReload.js');
const rules = (await import('../../games/tictactoe/index.js')).default;

const players = [{ id: 'me', name: 'Asha', color: 0, isBot: false }, { id: 'bot-x-1', name: 'Ravi', color: 1, isBot: true, difficulty: 'easy' }];
// No botMove: the bot never moves, so the test controls the board.
const make = (restore = null) => createLocalRoom({ gameId: 'tictactoe', rules, players, me: 'me', options: {}, restore });

test('an offline game snapshot resumes the same board, round and seq', () => {
  const a = make();
  let last = null;
  a.subscribe((f) => { last = f; });
  a.start();
  const first = last.actors[0];
  const r = a.move({ cell: 4 });
  // Whoever starts, the snapshot carries the board as it is.
  const snap = a.snapshot();
  assert.ok(snap && snap.v === 1);
  const json = JSON.parse(JSON.stringify(snap)); // what sessionStorage keeps
  a.destroy();

  const b = make(json);
  let got = null;
  b.subscribe((f) => { got = f; });
  assert.equal(b.resume(), true);
  assert.equal(got.status, 'playing');
  assert.equal(got.round, snap.round);
  assert.ok(got.seq > snap.seq - 1);
  assert.deepEqual(got.view.board, last.view.board);
  if (first === 'me') assert.equal(r.success, true);
  b.destroy();
});

test('a snapshot from another game or other players is not resumed', () => {
  const a = make();
  a.subscribe(() => {});
  a.start();
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  a.destroy();
  const other = createLocalRoom({ gameId: 'tictactoe', rules, players: [players[0], { ...players[1], id: 'bot-y-1' }], me: 'me', options: {}, restore: snap });
  assert.equal(other.resume(), false);
  const wrong = make({ ...snap, gameId: 'connect4' });
  assert.equal(wrong.resume(), false);
  const broken = make({ ...snap, state: { nonsense: true } });
  assert.equal(broken.resume(), false);
  assert.equal(make(null).resume(), false);
});

test('the saved game is only offered to the same game and link', () => {
  dropLocalGame();
  saveLocalGame({ gameId: 'tictactoe', search: '?d=easy', instance: 'abc', players, snap: { v: 1 } });
  assert.ok(loadLocalGame('tictactoe', '?d=easy'));
  assert.equal(loadLocalGame('tictactoe', '?d=hard'), null);
  assert.equal(loadLocalGame('chess', '?d=easy'), null);
  dropLocalGame();
  assert.equal(loadLocalGame('tictactoe', '?d=easy'), null);
});

test('chunk load errors after a deploy are recognised, other errors are not', () => {
  assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Board-abc.js')), true);
  assert.equal(isChunkLoadError(new TypeError('Importing a module script failed.')), true);
  assert.equal(isChunkLoadError(new Error('error loading dynamically imported module')), true);
  assert.equal(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'x')")), false);
  assert.equal(isChunkLoadError(null), false);
});
