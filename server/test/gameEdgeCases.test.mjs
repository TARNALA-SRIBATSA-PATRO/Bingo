// Edge cases of the Khelo room engine (server/gameRooms.js) over real sockets: a move resent after
// a lost ack, a dropped connection taking its seat back, a refresh resync, a restart that brings
// the room back (server/gameSnapshot.js), a rules update that drops it, and a player leaving a game
// whose module cannot drop a seat.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, waitFor, wait } from './helpers.mjs';

// "Count to N" as in gameRooms.test.mjs, smaller. Every move may be repeated (adding 1 is always
// legal on your turn), which is exactly what makes a duplicate dangerous.
const game = (extra = '', removePlayer = true) => `
export default {
  id: 'fake', minPlayers: 2, maxPlayers: 2,
  options: { target: { values: [50], default: 50 } },
  setup({ players, options, now }) { return { players, total: 0, turn: 0, target: options.target, winner: null, at: now }; },
  view(s) { return { players: s.players, total: s.total, turn: s.players[s.turn], winner: s.winner }; },
  actors(s) { return s.winner ? [] : [s.players[s.turn]]; },
  validate(s, p, m) {
    if (s.winner) return 'game-over';
    if (s.players[s.turn] !== p) return 'not-your-turn';
    if (!m || ![1, 2].includes(m.n)) return 'bad-move';
    return null;
  },
  apply(s, p, m) { const total = s.total + m.n; return { ...s, total, turn: (s.turn + 1) % 2, winner: total >= s.target ? p : null }; },
  result(s) { return s.winner ? { winners: [s.winner], draw: false, scores: {} } : null; },
  ${removePlayer ? 'removePlayer(s, p) { return { ...s, winner: s.players.find(x => x !== p) }; },' : ''}
  ${extra}
};
export function botMove() { return { move: { n: 1 }, thinkMs: 60 }; }
`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-edge-'));
const servers = [];
after(async () => {
  for (const s of servers) await s.stop().catch(() => {});
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

function writeGame(name, src) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, src);
  return file;
}

async function boot(file, env = {}) {
  const s = await startServer({ KHELO_TEST_GAME: file, KHELO_ROOM_SNAPSHOT_MS: '200', KHELO_RESUME_GRACE_MS: '1000', ...env });
  servers.push(s);
  return s;
}

const frame = (s) => s.received('g:room').at(-1);

async function pair(server) {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  const ca = await a.call('g:create', { gameId: 'fake', name: 'Asha' });
  assert.equal(ca.success, true, JSON.stringify(ca));
  const jb = await b.call('g:join', { code: ca.code, name: 'Ravi' });
  assert.equal(jb.success, true, JSON.stringify(jb));
  await waitFor(() => frame(a)?.status === 'playing' && frame(b)?.status === 'playing', { label: 'game start' });
  const byId = { [ca.playerId]: a, [jb.playerId]: b };
  const mover = () => byId[frame(a).view.turn];
  return { a, b, ca, jb, byId, mover, code: ca.code };
}

test('a move resent with the same id is answered once and applied once; a stale resend is refused', async () => {
  const server = await boot(writeGame('dup.mjs', game()));
  const { a, mover } = await pair(server);
  const s = mover();
  const seq = frame(a).seq;
  const first = await s.call('g:move', { move: { n: 1 }, seq, mid: 'move-aaaa-1' });
  assert.equal(first.success, true);
  const again = await s.call('g:move', { move: { n: 1 }, seq, mid: 'move-aaaa-1', retry: true });
  assert.equal(again.success, true);
  assert.equal(again.dup, true);
  await wait(250);
  assert.equal(frame(a).view.total, 1, 'the duplicate must not add again');
  // A resend the server never saw, after the game moved on, is not applied blindly.
  const next = mover();
  const stale = await next.call('g:move', { move: { n: 1 }, seq: seq - 5, mid: 'move-bbbb-2', retry: true });
  assert.equal(stale.success, false);
  assert.equal(stale.code, 'stale');
  assert.equal(frame(a).view.total, 1);
  // A malformed id is ignored (the move still works, without idempotency).
  const ok = await next.call('g:move', { move: { n: 1 }, mid: { evil: true } });
  assert.equal(ok.success, true);
});

test('a dropped connection takes the same seat back, and g:sync resends the frame to that seat only', async () => {
  const server = await boot(writeGame('drop.mjs', game()));
  const { a, b, ca, code } = await pair(server);
  a.close();
  await waitFor(() => frame(b).players.find(p => p.id === ca.playerId)?.connected === false, { label: 'seen as away' });
  const a2 = server.client();
  await a2.ready;
  const re = await a2.call('g:rejoin', { code, playerId: ca.playerId, token: ca.token });
  assert.equal(re.success, true, JSON.stringify(re));
  await waitFor(() => frame(a2)?.status === 'playing', { label: 'frame after rejoin' });
  const before = b.received('g:room').length;
  const n = a2.received('g:room').length;
  const sync = await a2.call('g:sync');
  assert.equal(sync.success, true);
  await waitFor(() => a2.received('g:room').length > n, { label: 'sync frame' });
  await wait(150);
  assert.equal(b.received('g:room').length, before, 'sync must not broadcast');
  // A wrong token never gets a seat.
  const c = server.client();
  await c.ready;
  assert.equal((await c.call('g:rejoin', { code, playerId: ca.playerId, token: 'x'.repeat(20) })).code, 'no-seat');
  assert.equal((await c.call('g:sync')).code, 'no-seat');
});

test('a restart brings the room back with the same seats and state; a rules change drops it', async () => {
  const dataDir = fs.mkdtempSync(path.join(dir, 'data-'));
  const file = writeGame('restart.mjs', game());
  let server = await boot(file, { BINGO_DATA_DIR: dataDir });
  const { a, ca, jb, mover, code } = await pair(server);
  await mover().call('g:move', { move: { n: 2 }, mid: 'restart-move-1' });
  await waitFor(() => frame(a).view.total === 2, { label: 'move applied' });
  const seqBefore = frame(a).seq;
  // The snapshot reaches the data file (snapshot every 200 ms, store flush every 3 s).
  const store = path.join(dataDir, 'analytics.json');
  await waitFor(() => {
    try { return JSON.parse(fs.readFileSync(store, 'utf8')).gameRooms?.rooms?.some(r => r.code === code && r.state?.total === 2); } catch { return false; }
  }, { timeout: 10000, label: 'snapshot on disk' });
  await server.stop();

  server = await boot(file, { BINGO_DATA_DIR: dataDir });
  const a2 = server.client();
  const b2 = server.client();
  await Promise.all([a2.ready, b2.ready]);
  assert.equal((await a2.call('g:rejoin', { code, playerId: ca.playerId, token: ca.token })).success, true);
  assert.equal((await b2.call('g:rejoin', { code, playerId: jb.playerId, token: jb.token })).success, true);
  await waitFor(() => frame(a2)?.status === 'playing', { label: 'restored frame' });
  const f = frame(a2);
  assert.equal(f.view.total, 2);
  assert.ok(f.seq > seqBefore, 'seq keeps going up across a restart');
  assert.equal(f.players.length, 2);
  // The game goes on.
  const byId = { [ca.playerId]: a2, [jb.playerId]: b2 };
  const r = await byId[f.view.turn].call('g:move', { move: { n: 1 } });
  assert.equal(r.success, true);
  await waitFor(() => frame(a2).view.total === 3, { label: 'move after restore' });
  await wait(400); // the snapshot with total 3 is taken
  await waitFor(() => {
    try { return JSON.parse(fs.readFileSync(store, 'utf8')).gameRooms?.rooms?.some(r => r.code === code && r.state?.total === 3); } catch { return false; }
  }, { timeout: 10000, label: 'second snapshot on disk' });
  await server.stop();

  // The same data, but the game's rules changed in the deploy: the room is dropped and says why.
  server = await boot(writeGame('restart.mjs', game('stateVersion: 2,')), { BINGO_DATA_DIR: dataDir });
  const a3 = server.client();
  await a3.ready;
  assert.equal((await a3.call('g:rejoin', { code, playerId: ca.playerId, token: ca.token })).code, 'room-updated');
});

test('leaving a game whose module cannot drop a seat: the player still there wins', async () => {
  const server = await boot(writeGame('noremove.mjs', game('', false)));
  const { a, b, jb } = await pair(server);
  assert.equal((await a.call('g:leave')).success, true);
  await waitFor(() => frame(b)?.status === 'finished', { label: 'finished' });
  const f = frame(b);
  assert.deepEqual(f.result.winners, [jb.playerId]);
  assert.equal(f.result.reason, 'left');
  assert.equal(f.errorCode, null);
});
