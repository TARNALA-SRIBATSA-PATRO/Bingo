// Friends in game rooms (server/social.js, friends.js, gameRooms.js) over real sockets: where a friend
// is, joining them, watching them (read only), the host removing a player, "appear offline",
// recent players, head-to-head records and blocks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, waitFor, wait } from './helpers.mjs';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server?.stop(); });

const device = (p) => `${p}_${crypto.randomBytes(12).toString('hex')}`;

async function hello(name) {
  const s = server.client();
  await s.ready;
  const deviceId = device(name.toLowerCase());
  const h = await s.call('presence:hello', { deviceId, name });
  assert.equal(h.success, true, h.error);
  const l = await s.call('friends:list');
  return { s, code: l.code, deviceId, name };
}

async function befriend(a, b) {
  const r = await a.s.call('friends:requestByCode', { code: b.code });
  assert.equal(r.success, true, r.error);
  const lb = await b.s.call('friends:list');
  const req = lb.incoming.find(x => x.name === a.name);
  const acc = await b.s.call('friends:respond', { id: req.id, accept: true });
  assert.equal(acc.success, true, acc.error);
}

const friendIn = async (who, name) => (await who.s.call('friends:list')).friends.find(f => f.name === name);
// waitFor for an async check.
async function eventually(fn, label) {
  const end = Date.now() + 4000;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await wait(50);
  }
}

const lastFrame = (p, code) => p.s.received('g:room').filter(f => f.code === code).at(-1);

// Plays a one-round Tic-Tac-Toe to the end: whoever must move takes the first free cell.
async function playOut(players, code) {
  for (let i = 0; i < 12; i++) {
    const f = await waitFor(() => {
      const x = lastFrame(players[0], code);
      return x && (x.status === 'finished' || (x.status === 'playing' && x.actors.length)) ? x : null;
    }, { label: 'a frame' });
    if (f.status === 'finished') return f;
    const mover = players.find(p => lastFrame(p, code).you === f.actors[0]);
    const view = lastFrame(mover, code).view;
    const cell = view.board.findIndex(c => !c);
    const seq = lastFrame(mover, code).seq;
    const r = await mover.s.call('g:move', { move: { cell }, seq });
    assert.equal(r.success, true, r.code);
    await waitFor(() => lastFrame(players[0], code).seq > seq, { label: 'next frame' });
  }
  throw new Error('game did not end');
}

test('join, watch, kick, appear offline, recent players, head-to-head and blocks', async () => {
  const asha = await hello('Asha');
  const ravi = await hello('Ravi');
  const esha = await hello('Esha');   // a friend who watches
  const kiran = await hello('Kiran'); // not a friend
  await befriend(asha, ravi);
  await befriend(esha, asha);

  // Asha opens a room: friends see which game and room, and that they can join.
  const made = await asha.s.call('g:create', { gameId: 'snakes', name: 'Asha', deviceId: asha.deviceId });
  assert.equal(made.success, true, made.error);
  const code = made.code;
  let f = await friendIn(ravi, 'Asha');
  assert.equal(f.status, 'in-room');
  assert.deepEqual(f.room, { gameId: 'snakes', code, joinable: true, watchable: false });
  assert.ok(!JSON.stringify(f).includes(asha.deviceId), 'device ids never leave the server');

  // Kiran joins by code; only the host can remove; once removed Kiran cannot come back.
  const kj = await kiran.s.call('g:join', { code, name: 'Kiran', deviceId: kiran.deviceId });
  assert.equal(kj.success, true, kj.error);
  assert.equal((await kiran.s.call('g:kick', { playerId: made.playerId })).code, 'not-host');
  assert.equal((await asha.s.call('g:kick', { playerId: made.playerId })).code, 'no-seat', 'not yourself');
  const kicked = await asha.s.call('g:kick', { playerId: kj.playerId });
  assert.equal(kicked.success, true, kicked.error);
  await waitFor(() => kiran.s.received('g:kicked')[0], { label: 'g:kicked' });
  assert.equal((await kiran.s.call('g:join', { code, name: 'Kiran', deviceId: kiran.deviceId })).code, 'kicked');
  await waitFor(() => lastFrame(asha, code)?.players.filter(p => !p.left).length === 1, { label: 'seat gone' });

  // Ravi joins from the friends list; the host starts.
  const rj = await ravi.s.call('g:join', { code, name: 'Ravi', deviceId: ravi.deviceId });
  assert.equal(rj.success, true, rj.error);
  assert.equal((await asha.s.call('g:start', { fillBots: false })).success, true);
  await waitFor(() => lastFrame(asha, code)?.status === 'playing', { label: 'game started' });
  f = await friendIn(esha, 'Asha');
  assert.equal(f.status, 'in-game');
  assert.equal(f.room.watchable, true);
  assert.equal((await asha.s.call('g:kick', { playerId: rj.playerId })).code, 'in-progress', 'no kicks mid-game');

  // Watching: friends only, never a seat's view, no moves, players see the count.
  assert.equal((await kiran.s.call('g:watch', { code })).code, 'not-friend');
  assert.equal((await ravi.s.call('g:watch', { code })).code, 'seated');
  const w = await esha.s.call('g:watch', { code });
  assert.equal(w.success, true, w.error);
  const wf = await waitFor(() => esha.s.received('g:watchFrame').at(-1), { label: 'watch frame' });
  assert.equal(wf.you, null);
  assert.equal(wf.code, code);
  assert.ok(wf.view && typeof wf.view === 'object');
  assert.ok(!JSON.stringify(wf).includes('token'), 'no seat tokens');
  await waitFor(() => lastFrame(asha, code)?.watchers === 1, { label: 'watcher count' });
  const seqBefore = lastFrame(asha, code).seq;
  const bad = await esha.s.call('g:move', { move: { cell: 0 }, seq: seqBefore });
  assert.equal(bad.success, false, 'a watcher cannot move');
  assert.equal(esha.s.received('g:room').length, 0, 'a watcher never gets a seat frame');

  // "Appear offline": friends see offline and no room.
  const inv = await asha.s.call('presence:invisible', { invisible: true });
  assert.equal(inv.success, true, inv.error);
  f = await friendIn(ravi, 'Asha');
  assert.equal(f.status, 'offline');
  assert.equal(f.room, undefined);
  assert.equal((await asha.s.call('friends:list')).invisible, true);
  assert.equal((await kiran.s.call('g:watch', { code })).code, 'not-friend');
  await asha.s.call('presence:invisible', { invisible: false });

  // Ravi leaves: the game ends, the watcher sees it.
  await ravi.s.call('g:leave');
  const wfEnd = await waitFor(() => esha.s.received('g:watchFrame').find(x => x.status === 'finished'), { label: 'watcher sees the end' });
  assert.equal(wfEnd.you, null);
  await asha.s.call('g:leave');
  await waitFor(() => esha.s.received('g:watchClosed')[0], { label: 'watcher told the room closed' });

  // A played-out game: both see each other in recent players, with a head-to-head record.
  const t1 = await asha.s.call('g:create', { gameId: 'tictactoe', name: 'Asha', deviceId: asha.deviceId, options: { rounds: 1 } });
  const rj1 = await ravi.s.call('g:join', { code: t1.code, name: 'Ravi', deviceId: ravi.deviceId });
  assert.equal(rj1.success, true, rj1.error);
  const end = await playOut([asha, ravi], t1.code);
  const winner = end.result.winners[0];
  const rec = await eventually(async () => {
    const r = await ravi.s.call('social:recent');
    return r.recent?.some(x => x.gameId === 'tictactoe') ? r : null;
  }, 'recent');
  assert.equal(rec.recent[0].name, 'Asha');
  assert.equal(rec.recent[0].gameId, 'tictactoe');
  assert.equal(rec.recent[0].friend, true);
  assert.match(rec.recent[0].id, /^r_/);
  assert.ok(!JSON.stringify(rec).includes(asha.deviceId));
  const ashaFid = (await friendIn(ravi, 'Asha')).id;
  const h = await ravi.s.call('social:h2h', { friendId: ashaFid });
  assert.equal(h.success, true, h.error);
  const row = h.games.find(g => g.gameId === 'tictactoe');
  const raviWon = winner === rj1.playerId;
  assert.deepEqual([row.wins, row.losses, row.draws], end.result.draw ? [0, 0, 1] : raviWon ? [1, 0, 0] : [0, 1, 0]);
  assert.equal((await kiran.s.call('social:h2h', { friendId: ashaFid })).success, false, 'records only with your friends');

  // A recent player who is not a friend yet can be asked from the list; the id only works for
  // the device it was given to.
  await asha.s.call('g:leave');
  await ravi.s.call('g:leave');
  const room2 = await asha.s.call('g:create', { gameId: 'tictactoe', name: 'Asha', deviceId: asha.deviceId, options: { rounds: 1 } });
  const kj2 = await kiran.s.call('g:join', { code: room2.code, name: 'Kiran', deviceId: kiran.deviceId });
  assert.equal(kj2.success, true, kj2.error);
  await playOut([asha, kiran], room2.code);
  const kr = await eventually(async () => {
    const r = await kiran.s.call('social:recent');
    return r.recent?.find(x => x.name === 'Asha') ? r : null;
  }, 'kiran recent');
  const entry = kr.recent.find(x => x.name === 'Asha');
  assert.equal(entry.friend, false);
  assert.equal((await ravi.s.call('social:addRecent', { id: entry.id })).success, false, 'not your list');
  const ask = await kiran.s.call('social:addRecent', { id: entry.id });
  assert.equal(ask.success, true, ask.error);
  assert.ok((await asha.s.call('friends:list')).incoming.some(r => r.name === 'Kiran'));

  // Blocks: a blocked player disappears from recent players both ways.
  const blocked = await asha.s.call('trust:block', { kind: 'game', room: room2.code, playerId: kj2.playerId });
  assert.equal(blocked.success, true, blocked.error);
  assert.ok(!(await kiran.s.call('social:recent')).recent.some(x => x.name === 'Asha'));
  assert.ok(!(await asha.s.call('social:recent')).recent.some(x => x.name === 'Kiran'));
  await wait(10);
});
