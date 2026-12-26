// Undo against the computer (games/undoable.js, g:undo in gameRooms.js): offered only when every
// other seat is a bot; takes back the player's move and the bot's reply; refused with two people.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, waitFor } from './helpers.mjs';
import { soloWithBots, gameAllowsUndo } from '../../games/undoable.js';

const FAKE_GAME = `
export default {
  id: 'fake',
  minPlayers: 2,
  maxPlayers: 2,
  undo: true,
  setup({ players }) { return { players, total: 0, turn: 0, winner: null }; },
  view(s) { return { total: s.total, turn: s.players[s.turn], winner: s.winner }; },
  actors(s) { return s.winner ? [] : [s.players[s.turn]]; },
  validate(s, p, move) {
    if (s.players[s.turn] !== p) return 'not-your-turn';
    if (!move || ![1, 2, 3].includes(move.n)) return 'bad-move';
    return null;
  },
  apply(s, p, move) {
    const total = s.total + move.n;
    return { ...s, total, turn: (s.turn + 1) % s.players.length, winner: total >= 50 ? p : null };
  },
  result(s) { return s.winner ? { winners: [s.winner] } : null; },
  removePlayer(s, p) { return { ...s, winner: s.players.find(x => x !== p) || null }; }
};
export function botMove() { return { move: { n: 1 }, thinkMs: 60 }; }
`;

let server;
let dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-undo-'));
  const file = path.join(dir, 'fake.mjs');
  fs.writeFileSync(file, FAKE_GAME);
  server = await startServer({ KHELO_TEST_GAME: file });
});
after(async () => {
  await server?.stop();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

const frame = (s) => s.received('g:room').at(-1);

test('soloWithBots and gameAllowsUndo rules', () => {
  assert.equal(soloWithBots([{ id: 'a' }, { id: 'b', isBot: true }], 'a'), true);
  assert.equal(soloWithBots([{ id: 'a' }, { id: 'c' }, { id: 'b', isBot: true }], 'a'), false);
  assert.equal(soloWithBots([{ id: 'a' }, { id: 'b', isBot: true, disguised: true }], 'a'), false);
  assert.equal(soloWithBots([{ id: 'a' }], 'a'), false);
  assert.equal(gameAllowsUndo('chess', {}), true);
  assert.equal(gameAllowsUndo('chess', { undo: false }), false);
  assert.equal(gameAllowsUndo('hearts', {}), false);
  assert.equal(gameAllowsUndo('hearts', { undo: true }), true);
});

test('undo in a room with only a bot takes back my move and its reply', async () => {
  const a = server.client();
  await a.ready;
  const c = await a.call('g:create', { gameId: 'fake', name: 'Asha' });
  assert.equal(c.success, true, JSON.stringify(c));
  assert.equal((await a.call('g:addBot', { difficulty: 'easy' })).success, true);
  await a.call('g:start', {});
  await waitFor(() => frame(a)?.status === 'playing', { label: 'start' });
  assert.equal(frame(a).canUndo, false);
  // Whoever starts, play until it is my turn with an empty undo list, then move.
  await waitFor(() => frame(a)?.view?.turn === c.playerId, { label: 'my turn' });
  const before = frame(a).view.total;
  assert.equal((await a.call('g:move', { move: { n: 3 } })).success, true);
  await waitFor(() => frame(a)?.view?.turn === c.playerId && frame(a).view.total === before + 4, { label: 'bot reply' });
  assert.equal(frame(a).canUndo, true);
  assert.equal((await a.call('g:undo')).success, true);
  await waitFor(() => frame(a)?.view?.total === before && frame(a).view.turn === c.playerId, { label: 'undone' });
  assert.equal(frame(a).canUndo, false);
  assert.equal((await a.call('g:undo')).code, 'no-undo');
});

test('undo is refused when another person is in the room', async () => {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  const ca = await a.call('g:create', { gameId: 'fake', name: 'Asha' });
  await b.call('g:join', { code: ca.code, name: 'Ravi' });
  await waitFor(() => frame(a)?.status === 'playing', { label: 'start' });
  const mover = frame(a).view.turn === ca.playerId ? a : b;
  assert.equal((await mover.call('g:move', { move: { n: 1 } })).success, true);
  assert.equal((await mover.call('g:undo')).code, 'no-undo');
  await waitFor(() => frame(a)?.view?.total === 1, { label: 'frame' });
  assert.equal(frame(a).canUndo, false);
});
