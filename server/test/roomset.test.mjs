// Host room options (public/private, chat on/off), the open rooms list, kick before a round and
// rematch invites (roomExtras.js), over real sockets against a real server process.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, makeRoom, playOut, waitFor, wait } from './helpers.mjs';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server?.stop(); });

const deviceId = () => crypto.randomBytes(18).toString('base64url');

async function hello(sock, name) {
  const dev = deviceId();
  const r = await sock.call('presence:hello', { deviceId: dev, name });
  assert.equal(r.success, true);
  return dev;
}

test('rooms are private by default; the host can make one public and turn chat off', async () => {
  const { socks } = await makeRoom(server, ['Ana', 'Ben']);
  await waitFor(() => socks[1].room?.access, { label: 'access in room frame' });
  assert.deepEqual(socks[1].room.access, { visibility: 'private', chat: true });

  const notHost = await socks[1].call('room:access', { visibility: 'public' });
  assert.equal(notHost.success, false);

  const r = await socks[0].call('room:access', { visibility: 'public', chat: false });
  assert.equal(r.success, true);
  await waitFor(() => socks[1].room?.access?.chat === false, { label: 'chat off broadcast' });
  assert.equal(socks[1].room.access.visibility, 'public');

  const text = await socks[1].call('chat:send', { kind: 'text', text: 'hi' });
  assert.equal(text.success, false);
  assert.match(text.error, /chat off/i);
  const reaction = await socks[0].call('chat:send', { kind: 'reaction', text: '👍' });
  assert.equal(reaction.success, false, 'reactions follow the chat switch');

  await socks[0].call('room:access', { chat: true });
  await waitFor(() => socks[1].room?.access?.chat === true, { label: 'chat on' });
  const ok = await socks[1].call('chat:send', { kind: 'text', text: 'hi again' });
  assert.equal(ok.success, true);
});

test('open rooms list: only public rooms in setup with a free seat', async () => {
  const pub = await makeRoom(server, ['Pubhost']);
  await pub.socks[0].call('room:access', { visibility: 'public' });
  const priv = await makeRoom(server, ['Privhost']);
  const full = await makeRoom(server, ['F1', 'F2', 'F3', 'F4']);
  await full.socks[0].call('room:access', { visibility: 'public' });
  const playing = await makeRoom(server, ['P1', 'P2'], { boards: 'random' });
  await playing.socks[0].call('room:access', { visibility: 'public' });
  const started = await playing.socks[0].call('game:start');
  assert.equal(started.success, true, JSON.stringify(started));

  await wait(1600); // past the per-connection list throttle of earlier callers
  const viewer = server.client();
  await viewer.ready;
  const list = await viewer.call('rooms:public');
  assert.equal(list.success, true);
  const ids = list.rooms.map(r => r.id);
  assert.ok(ids.includes(pub.roomId), 'public room listed');
  assert.ok(!ids.includes(priv.roomId), 'private room not listed');
  assert.ok(!ids.includes(full.roomId), 'full room not listed');
  assert.ok(!ids.includes(playing.roomId), 'running room not listed');
  const entry = list.rooms.find(r => r.id === pub.roomId);
  assert.equal(entry.hostName, 'Pubhost');
  assert.equal(entry.players, 1);
  assert.ok(list.rooms.length <= 20);
  assert.equal(JSON.stringify(list).includes('token'), false, 'no seat tokens');
});

test('kick: host only, before the round; the player is told and cannot rejoin for a while', async () => {
  const devK = deviceId();
  const socks = [server.client(), server.client(), server.client()];
  await Promise.all(socks.map(s => s.ready));
  const host = await socks[0].call('room:create', { name: 'Kara', deviceId: deviceId() });
  const roomId = host.roomId;
  const kid = await socks[1].call('room:join', { name: 'Kid', roomId, deviceId: devK });
  const third = await socks[2].call('room:join', { name: 'Third', roomId, deviceId: deviceId() });

  const byGuest = await socks[2].call('room:kick', { playerId: kid.playerId });
  assert.equal(byGuest.success, false, 'only the host');
  const self = await socks[0].call('room:kick', { playerId: host.playerId });
  assert.equal(self.success, false, 'not yourself');

  const r = await socks[0].call('room:kick', { playerId: kid.playerId });
  assert.equal(r.success, true, JSON.stringify(r));
  const told = await waitFor(() => socks[1].received('room:destroyed')[0], { label: 'kicked notice' });
  assert.equal(told.kicked, true);
  await waitFor(() => socks[0].room?.players.length === 2, { label: 'seat gone' });
  const leftNote = socks[2].received('player:left').find(e => e.name === 'Kid');
  assert.equal(leftNote?.reason, 'kicked');

  const again = await socks[1].call('room:join', { name: 'Kid', roomId, deviceId: devK });
  assert.equal(again.success, false);
  assert.equal(again.kicked, true);
  assert.match(again.error, /host removed you/i);
  const otherName = await socks[1].call('room:join', { name: 'Kiddo', roomId, deviceId: devK });
  assert.equal(otherName.success, false, 'same install under another name');
  const fresh = server.client();
  await fresh.ready;
  const byToken = await fresh.call('room:rejoin', { roomId, playerId: kid.playerId, token: kid.token });
  assert.equal(byToken.success, false, 'old token refused');
  assert.ok(third.success);
});

test('kick is refused while a round is running', async () => {
  const { socks, ids } = await makeRoom(server, ['Rhea', 'Ravi'], { boards: 'random' });
  const started = await socks[0].call('game:start');
  assert.equal(started.success, true);
  const r = await socks[0].call('room:kick', { playerId: ids[1] });
  assert.equal(r.success, false);
});

test('rematch: a new room with the same mode, invites only the previous players', async () => {
  const socks = [server.client(), server.client(), server.client(), server.client()];
  await Promise.all(socks.map(s => s.ready));
  const devs = [];
  for (const [i, s] of socks.entries()) devs.push(await hello(s, ['Mia', 'Max', 'Moe', 'Outsider'][i]));
  const a = await socks[0].call('room:create', { name: 'Mia', deviceId: devs[0], settings: { mode: 'blitz' } });
  await socks[0].call('room:access', { chat: false });
  await socks[1].call('room:join', { name: 'Max', roomId: a.roomId, deviceId: devs[1] });
  await socks[2].call('room:join', { name: 'Moe', roomId: a.roomId, deviceId: devs[2] });
  // The outsider sits in another room.
  await socks[3].call('room:create', { name: 'Outsider', deviceId: devs[3] });

  // Max plays and leaves, then asks for a rematch from the lobby.
  const left = await socks[1].call('room:leave');
  assert.equal(left.success, true);
  const r = await socks[1].call('room:rematch', { roomId: a.roomId, name: 'Max' });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.notEqual(r.roomId, a.roomId);
  assert.deepEqual(new Set(r.invited), new Set(['Mia', 'Moe']));

  const inv0 = await waitFor(() => socks[0].received('friends:invite').find(e => e.roomId === r.roomId), { label: 'invite to Mia' });
  assert.equal(inv0.rematch, true);
  assert.equal(inv0.fromName, 'Max');
  await waitFor(() => socks[2].received('friends:invite').find(e => e.roomId === r.roomId), { label: 'invite to Moe' });
  await wait(150);
  assert.equal(socks[3].received('friends:invite').length, 0, 'outsider not invited');

  const room = await waitFor(() => socks[1].room?.id === r.roomId && socks[1].room, { label: 'new room frame' });
  assert.equal(room.settings.mode, 'blitz', 'same mode');
  assert.equal(room.access.chat, false, 'same options');
  assert.equal(room.creatorId, r.playerId, 'requester hosts');

  // The outsider was never in that room.
  const no = await socks[3].call('room:rematch', { roomId: a.roomId, name: 'Outsider' });
  assert.equal(no.success, false);

  // Invitees can take the seat.
  const joined = await socks[0].call('room:join', { name: 'Mia', roomId: r.roomId, deviceId: devs[0] });
  assert.equal(joined.success, true);
});

test('rematch from the result popup works while still seated, and needs someone to invite', async () => {
  const { socks, ids, roomId } = await makeRoom(server, ['Uno', 'Dos'], { boards: 'same' });
  for (const s of socks) await hello(s, 'x');
  const started = await socks[0].call('game:start');
  assert.equal(started.success, true);
  await waitFor(() => socks[0].room?.status === 'playing', { label: 'round running' });
  await playOut({ [ids[0]]: socks[0], [ids[1]]: socks[1] }, socks[0]);
  await waitFor(() => socks[0].room?.status === 'finished', { label: 'round over' });
  const r = await socks[1].call('room:rematch', { roomId });
  assert.equal(r.success, true, JSON.stringify(r));
  await waitFor(() => socks[0].received('friends:invite').find(e => e.roomId === r.roomId), { label: 'invite to the other player' });

  const solo = await makeRoom(server, ['Solo']);
  await hello(solo.socks[0], 'Solo');
  const none = await solo.socks[0].call('room:rematch', { roomId: solo.roomId });
  assert.equal(none.success, false);
  assert.match(none.error, /nobody else/i);
});
