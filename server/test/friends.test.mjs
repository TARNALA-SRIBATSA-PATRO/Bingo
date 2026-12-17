// Friends and presence (server/friends.js) over real sockets. Push delivery is not exercised here:
// that needs a stubbed web-push sender and would otherwise reach the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, waitFor } from './helpers.mjs';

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
  return { s, code: l.code, deviceId };
}

test('friend request by code, accept, presence and invite', async () => {
  const a = await hello('Asha');
  const b = await hello('Ravi');
  assert.match(a.code, /^[A-Z0-9]{6}$/);

  const bad = await a.s.call('presence:hello', { deviceId: 'x' });
  assert.equal(bad.success, false, 'a short device id is refused');
  const own = await a.s.call('friends:requestByCode', { code: a.code });
  assert.equal(own.success, false, 'own code refused');

  const req = await a.s.call('friends:requestByCode', { code: b.code.toLowerCase() });
  assert.equal(req.success, true, req.error);
  let lb = await b.s.call('friends:list');
  assert.equal(lb.incoming.length, 1);
  assert.equal(lb.incoming[0].name, 'Asha');
  assert.ok(!JSON.stringify(lb).includes(a.deviceId), 'device ids never leave the server');

  const acc = await b.s.call('friends:respond', { id: lb.incoming[0].id, accept: true });
  assert.equal(acc.success, true, acc.error);
  let la = await a.s.call('friends:list');
  assert.equal(la.friends.length, 1);
  assert.equal(la.friends[0].name, 'Ravi');
  assert.equal(la.friends[0].status, 'online');

  const created = await a.s.call('room:create', { name: 'Asha' });
  assert.equal(created.success, true);
  lb = await b.s.call('friends:list');
  assert.equal(lb.friends[0].status, 'in-room');

  const inv = await a.s.call('friends:invite', { id: la.friends[0].id });
  assert.equal(inv.success, true, inv.error);
  const banner = await waitFor(() => b.s.received('friends:invite')[0], { label: 'invite event' });
  assert.equal(banner.roomId, created.roomId);
  assert.equal(banner.fromName, 'Asha');
  assert.ok(!JSON.stringify(banner).includes(a.deviceId));

  const c = await hello('Meera');
  const stranger = await c.s.call('friends:invite', { id: la.friends[0].id });
  assert.equal(stranger.success, false, 'only friends can invite');

  b.s.close();
  la = await (async () => {
    for (let i = 0; i < 40; i++) {
      const l = await a.s.call('friends:list');
      if (l.friends[0]?.status === 'offline') return l;
      await new Promise(r => setTimeout(r, 50));
    }
    return a.s.call('friends:list');
  })();
  assert.equal(la.friends[0].status, 'offline');

  const rm = await a.s.call('friends:remove', { id: la.friends[0].id });
  assert.equal(rm.success, true);
  la = await a.s.call('friends:list');
  assert.equal(la.friends.length, 0);
});
