// Quick match, spectators, chat moderation, the announcement banner and admin removal, over real
// sockets and HTTP against a real server process.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, makeRoom, playOut, waitFor, wait, ADMIN_PASSWORD } from './helpers.mjs';

let server;
before(async () => { server = await startServer({ BINGO_MATCH_WAIT_MS: '300' }); });
after(async () => { await server?.stop(); });

const deviceId = () => crypto.randomBytes(18).toString('base64url');

let adminToken = null;
async function admin(method, path, body) {
  if (!adminToken) {
    const login = await fetch(server.url + '/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: ADMIN_PASSWORD })
    });
    assert.equal(login.status, 200, 'admin login');
    adminToken = (await login.json()).token;
  }
  const res = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, body: await res.json() };
}

test('quick match: two waiting players are seated together after the wait', async () => {
  const [a, b] = [server.client(), server.client()];
  await Promise.all([a.ready, b.ready]);
  const ra = await a.call('match:find', { name: 'Asha', deviceId: deviceId() });
  assert.equal(ra.success, true, ra.error);
  const rb = await b.call('match:find', { name: 'asha', deviceId: deviceId() });
  assert.equal(rb.success, true, rb.error);
  const fa = await waitFor(() => a.received('match:found')[0], { timeout: 3000, label: 'match for A' });
  const fb = await waitFor(() => b.received('match:found')[0], { timeout: 3000, label: 'match for B' });
  assert.equal(fa.roomId, fb.roomId, 'same room');
  assert.notEqual(fa.playerId, fb.playerId);
  assert.ok(fa.token && fb.token, 'each gets their own seat token');
  assert.equal(new Set(fa.players.map(n => n.toLowerCase())).size, 2, 'names are made distinct');
  await waitFor(() => a.room?.id === fa.roomId && a.room.players.length === 2, { label: 'room update' });
  assert.equal(a.room.status, 'filling');
});

test('quick match: one install is never matched with itself; cancel leaves the queue', async () => {
  const dev = deviceId();
  const [a, b] = [server.client(), server.client()];
  await Promise.all([a.ready, b.ready]);
  await a.call('match:find', { name: 'Solo', deviceId: dev });
  await b.call('match:find', { name: 'Solo', deviceId: dev });
  await waitFor(() => a.received('match:cancelled').length, { label: 'first tab cancelled' });
  await wait(600);
  assert.equal(b.received('match:found').length, 0, 'no match with itself');
  const c = await b.call('match:cancel');
  assert.equal(c.wasQueued, true);
  const empty = server.client();
  await empty.ready;
  const lone = await empty.call('match:find', { name: 'Lone', deviceId: deviceId() });
  assert.equal(lone.success, true);
  await wait(600);
  assert.equal(empty.received('match:found').length, 0, 'alone in the queue: nobody to play');
  await empty.call('match:cancel');
});

test('spectators: see the round but never cards, tokens or private chat; join after it ends', async () => {
  const { socks, ids, tokens, roomId } = await makeRoom(server, ['Kiran', 'Lata'], { boards: 'random' });
  const st = await socks[0].call('game:start');
  assert.equal(st.success, true, st.error);
  await waitFor(() => socks[0].room?.status === 'playing', { label: 'playing' });

  const w = server.client();
  await w.ready;
  const refused = await w.call('room:join', { name: 'Watcher', roomId });
  assert.equal(refused.success, false);
  assert.equal(refused.canWatch, true, 'a running round offers to watch');
  const watch = await w.call('room:watch', { roomId, name: 'Watcher' });
  assert.equal(watch.success, true, watch.error);
  await waitFor(() => socks[0].room?.watchers === 1, { label: 'players see the watcher count' });

  await socks[0].call('chat:send', { kind: 'text', text: 'private note', to: ids[1] });
  await socks[1].call('chat:send', { kind: 'text', text: 'public hello' });
  await socks[1].call('chat:send', { kind: 'reaction', text: '👍' });
  const byId = { [ids[0]]: socks[0], [ids[1]]: socks[1] };
  await playOut(byId, socks[0]);
  await waitFor(() => w.received('game:over').length, { label: 'watcher gets the result' });

  const everything = JSON.stringify([watch, w.events]);
  for (const t of tokens) assert.ok(!everything.includes(t), 'no seat token reaches a watcher');
  const views = [watch.view, ...w.received('watch:update')];
  assert.ok(views.length > 3, 'live updates arrive');
  for (const v of views) {
    for (const p of v.players) {
      assert.equal(p.board, undefined, 'no card');
      assert.equal(p.markedCells, undefined, 'no marked cells');
      assert.equal(p.token, undefined);
    }
  }
  const chat = w.received('chat:message');
  assert.ok(chat.some(m => m.text === 'public hello'), 'public chat reaches watchers');
  assert.ok(chat.some(m => m.kind === 'reaction'), 'reactions reach watchers');
  assert.ok(!chat.some(m => m.text === 'private note' || m.to), 'private chat never does');
  const over = w.received('game:over')[0];
  assert.ok(!JSON.stringify(over).includes('"board"'), 'result has no cards');

  // Between rounds the watcher can take a seat with the ordinary join.
  const seat = await w.call('room:join', { name: 'Watcher', roomId });
  assert.equal(seat.success, true, seat.error);
  await waitFor(() => socks[0].room?.players.length === 3 && socks[0].room.watchers === 0, { label: 'watcher seated, count back to 0' });
});

test('moderation: abusive words are masked in chat, clean text is untouched', async () => {
  const { socks } = await makeRoom(server, ['Uma', 'Vik']);
  const [U, V] = socks;
  const send = async (text) => {
    const before = V.received('chat:message').length;
    const r = await U.call('chat:send', { kind: 'text', text });
    assert.equal(r.success, true, r.error);
    return (await waitFor(() => V.received('chat:message')[before], { label: 'message' })).text;
  };
  assert.equal(await send('good game, well played'), 'good game, well played');
  assert.equal(await send('you f@ck up'), 'you **** up');
  assert.equal(await send('f u c k this'), '* * * * this');
  const masked = await send('what the FUUUCK');
  assert.ok(!/f\W*u\W*c\W*k/i.test(masked), masked);
});

test('announcements: admin posts, everyone sees it live, expiry is validated, then it comes down', async () => {
  const s = server.client();
  await s.ready;
  let pub = await (await fetch(server.url + '/api/announcement')).json();
  assert.equal(pub.announcement, null);
  const noAuth = await fetch(server.url + '/api/admin/announcement', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"text":"hello"}' });
  assert.equal(noAuth.status, 401);

  assert.equal((await admin('POST', '/api/admin/announcement', { text: 'x' })).status, 400, 'too short');
  assert.equal((await admin('POST', '/api/admin/announcement', { text: 'y'.repeat(201) })).status, 400, 'too long');
  assert.equal((await admin('POST', '/api/admin/announcement', { text: 'Maintenance tonight', expiresInMinutes: -5 })).status, 400, 'bad expiry');

  const posted = await admin('POST', '/api/admin/announcement', { text: 'Maintenance at 10 pm', level: 'warning', expiresInMinutes: 60 });
  assert.equal(posted.status, 200);
  const live = await waitFor(() => s.received('announcement:update').at(-1), { label: 'live update' });
  assert.equal(live.announcement.text, 'Maintenance at 10 pm');
  assert.equal(live.announcement.level, 'warning');
  pub = await (await fetch(server.url + '/api/announcement')).json();
  assert.equal(pub.announcement.text, 'Maintenance at 10 pm');
  assert.ok(pub.announcement.expiresAt > Date.now());

  const down = await admin('DELETE', '/api/admin/announcement');
  assert.equal(down.status, 200);
  await waitFor(() => s.received('announcement:update').at(-1)?.announcement === null, { label: 'taken down live' });
  pub = await (await fetch(server.url + '/api/announcement')).json();
  assert.equal(pub.announcement, null);
});

test('admin mute: the muted player cannot chat in that room', async () => {
  const { socks, roomId } = await makeRoom(server, ['Noor', 'Omar']);
  const r = await admin('POST', `/api/admin/rooms/${roomId}/mute`, { playerName: 'omar' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await waitFor(() => socks[1].received('room:notice').length, { label: 'mute notice' });
  const sent = await socks[1].call('chat:send', { kind: 'text', text: 'hello' });
  assert.equal(sent.success, false);
  assert.match(sent.error, /muted/i);
  const other = await socks[0].call('chat:send', { kind: 'text', text: 'still here' });
  assert.equal(other.success, true);
});

test('admin remove: the player cannot rejoin the same room by name, token or device', async () => {
  const devB = deviceId();
  const socks = [server.client(), server.client(), server.client()];
  await Promise.all(socks.map(s => s.ready));
  const host = await socks[0].call('room:create', { name: 'Hema', deviceId: deviceId() });
  const roomId = host.roomId;
  await socks[2].call('room:join', { name: 'Third', roomId, deviceId: deviceId() });
  const bad = await socks[1].call('room:join', { name: 'Troll', roomId, deviceId: devB });
  assert.equal(bad.success, true);

  const r = await admin('POST', `/api/admin/rooms/${roomId}/remove`, { playerId: bad.playerId });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const gone = await waitFor(() => socks[1].received('room:destroyed')[0], { label: 'removed notice' });
  assert.equal(gone.removed, true);
  await waitFor(() => socks[0].room?.players.length === 2, { label: 'seat gone' });

  const byName = await socks[1].call('room:join', { name: 'troll', roomId, deviceId: deviceId() });
  assert.equal(byName.success, false, 'same name refused');
  assert.equal(byName.removed, true);
  assert.match(byName.error, /admin removed you/i);
  const byDevice = await socks[1].call('room:join', { name: 'Nice Person', roomId, deviceId: devB });
  assert.equal(byDevice.success, false, 'same install refused under another name');
  const fresh = server.client();
  await fresh.ready;
  const byToken = await fresh.call('room:rejoin', { roomId, playerId: bad.playerId, token: bad.token });
  assert.equal(byToken.success, false, 'old token refused');

  const other = await fresh.call('room:join', { name: 'Someone Else', roomId, deviceId: deviceId() });
  assert.equal(other.success, true, 'other players can still join');
  const elsewhere = await socks[1].call('room:create', { name: 'Troll', deviceId: devB });
  assert.equal(elsewhere.success, true, 'the removed player can still play elsewhere');
});

test('the server is still up after all of the above', async () => {
  assert.equal(server.exitCode, null, server.log);
  assert.ok(!/\[(room|match)\] .* failed:/.test(server.log), 'no handler threw:\n' + server.log);
});
