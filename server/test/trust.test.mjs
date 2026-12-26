// Recovery codes, block and report (server/trust.js) over real sockets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, waitFor, wait, makeRoom, ADMIN_PASSWORD } from './helpers.mjs';

let server;
before(async () => { server = await startServer({ RECOVERY_PEPPER: 'test-pepper' }); });
after(async () => { await server?.stop(); });

const device = (p) => `${p}_${crypto.randomBytes(12).toString('hex')}`;

async function hello(name, deviceId = device(name.toLowerCase())) {
  const s = server.client();
  await s.ready;
  const h = await s.call('presence:hello', { deviceId, name });
  assert.equal(h.success, true, h.error);
  return { s, deviceId, name };
}

function storeText() {
  const out = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else { try { out.push(fs.readFileSync(p, 'utf8')); } catch {} }
    }
  };
  walk(server.dataDir);
  return out.join('\n');
}

async function admin() {
  const res = await fetch(`${server.url}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: ADMIN_PASSWORD }) });
  const { token } = await res.json();
  return {
    get: async (p) => (await fetch(`${server.url}${p}`, { headers: { 'x-admin-token': token } })).json(),
    post: async (p, body) => (await fetch(`${server.url}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-token': token }, body: JSON.stringify(body) })).json()
  };
}

test('recovery code: stored as a hash, moves the identity, old device loses it, regenerate invalidates', async () => {
  const a = await hello('Asha');
  const b = await hello('Ravi');
  // Asha gets a friend so the move has something to carry.
  const la = await a.s.call('friends:list');
  const lb = await b.s.call('friends:list');
  assert.equal((await a.s.call('friends:requestByCode', { code: lb.code })).success, true);
  const inc = await b.s.call('friends:list');
  assert.equal((await b.s.call('friends:respond', { id: inc.incoming[0].id, accept: true })).success, true);

  const st0 = await a.s.call('recovery:status');
  assert.equal(st0.hasCode, false);
  const sync0 = await a.s.call('recovery:sync', { snapshot: { khelo_favs_v1: '["chess"]' } });
  assert.equal(sync0.success, false, 'no sync before a code exists');

  const made = await a.s.call('recovery:create', { snapshot: { khelo_favs_v1: '["chess"]', khelo_runner_wallet_v1: '{"coins":40}' } });
  assert.equal(made.success, true, made.error);
  assert.match(made.code, /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
  assert.equal((await a.s.call('recovery:sync', { snapshot: { khelo_favs_v1: '["chess","ludo"]' } })).success, true);

  // Only the hash is stored.
  await waitFor(() => storeText().includes('trust_data') || storeText().includes(crypto.createHmac('sha256', 'test-pepper').update(`recovery:${made.code}`).digest('hex')), { label: 'trust data written' });
  const raw = storeText();
  assert.ok(!raw.includes(made.code) && !raw.includes(made.code.replace(/-/g, '')), 'plain code never stored');
  assert.ok(raw.includes(crypto.createHmac('sha256', 'test-pepper').update(`recovery:${made.code}`).digest('hex')), 'hash stored');

  // A new device redeems the code (lower case, spaces instead of dashes).
  const n = await hello('Newphone');
  const red = await n.s.call('recovery:redeem', { code: made.code.toLowerCase().replace(/-/g, ' ') });
  assert.equal(red.success, true, red.error);
  assert.equal(red.snapshot.khelo_favs_v1, '["chess","ludo"]');
  assert.equal(red.name, 'Asha');
  // The old device is told and loses the identity.
  await waitFor(() => a.s.received('identity:moved').length > 0, { label: 'identity:moved' });
  assert.equal((await a.s.call('recovery:status')).moved, true);
  // Friend code and friends moved with it.
  const ln = await n.s.call('friends:list');
  assert.equal(ln.code, la.code);
  assert.equal(ln.friends.length, 1);
  assert.equal((await n.s.call('recovery:status')).hasCode, true);

  // Regenerate: the old code stops working, the new one works.
  const again = await n.s.call('recovery:create', {});
  assert.notEqual(again.code, made.code);
  const third = await hello('Tablet');
  assert.equal((await third.s.call('recovery:redeem', { code: made.code })).success, false);
  assert.equal((await third.s.call('recovery:redeem', { code: again.code })).success, true);
  assert.equal((await third.s.call('recovery:redeem', { code: 'ABCD' })).code, 'bad-code');
});

test('recovery redeem is rate limited per device', async () => {
  const d = await hello('Guesser');
  let limitedAt = 0;
  for (let i = 1; i <= 7; i++) {
    const r = await d.s.call('recovery:redeem', { code: 'AAAA-BBBB-CCCC-DDDD' });
    if (r.code === 'limit') { limitedAt = i; break; }
    assert.equal(r.success, false);
  }
  assert.equal(limitedAt, 6, 'the sixth try within an hour is refused');
});

test('block hides game chat, stops friend requests, and reports reach the admin', async () => {
  const a = await hello('Meera');
  const b = await hello('Kabir');
  const c = await hello('Zoya');
  const ca = await a.s.call('g:create', { gameId: 'tictactoe', name: 'Meera', deviceId: a.deviceId });
  assert.equal(ca.success, true, ca.error);
  const jb = await b.s.call('g:join', { code: ca.code, name: 'Kabir', deviceId: b.deviceId });
  assert.equal(jb.success, true, jb.error);

  // Zoya is not in the room: cannot block or report.
  assert.equal((await c.s.call('trust:report', { kind: 'game', room: ca.code, playerId: jb.playerId, reason: 'abusive-chat' })).success, false);

  assert.equal((await b.s.call('g:chat', { kind: 'text', text: 'first line' })).success, true);
  await waitFor(() => a.s.received('g:chat').length === 1, { label: 'chat before block' });

  const blk = await a.s.call('trust:block', { kind: 'game', room: ca.code, playerId: jb.playerId, block: true });
  assert.equal(blk.success, true, blk.error);
  assert.deepEqual((await a.s.call('trust:blockedHere', { kind: 'game', room: ca.code })).ids, [jb.playerId]);

  await b.s.call('g:chat', { kind: 'text', text: 'you are bad' });
  assert.equal((await b.s.call('g:chat', { kind: 'reaction', text: '👍' })).success, true);
  await wait(200);
  assert.equal(a.s.received('g:chat').length, 1, 'no chat or reactions from a blocked player');
  assert.ok(b.s.received('g:chat').length >= 2, 'the sender still sees their own lines');

  // Friend request from the blocked player looks sent but never arrives.
  const la = await a.s.call('friends:list');
  await b.s.call('friends:list');
  const req = await b.s.call('friends:requestByCode', { code: la.code });
  assert.equal(req.success, true);
  assert.equal((await a.s.call('friends:list')).incoming.length, 0);

  // Report with a note; a second one the same day is a duplicate.
  const rep = await a.s.call('trust:report', { kind: 'game', room: ca.code, playerId: jb.playerId, reason: 'abusive-chat', note: 'rude in chat' });
  assert.equal(rep.success, true, rep.error);
  assert.equal((await a.s.call('trust:report', { kind: 'game', room: ca.code, playerId: jb.playerId, reason: 'other' })).duplicate, true);
  assert.equal((await a.s.call('trust:report', { kind: 'game', room: ca.code, playerId: jb.playerId, reason: 'nope' })).success, false);

  const ad = await admin();
  const list = await ad.get('/api/admin/trust/reports');
  assert.equal(list.success, true);
  const row = list.players.find(p => p.name === 'Kabir');
  assert.ok(row, 'reported player listed');
  assert.equal(row.count, 1);
  assert.equal(row.reasons['abusive-chat'], 1);
  assert.ok(row.lines.some(l => l.text === 'you are bad'), 'recent chat kept as evidence');
  assert.ok(!JSON.stringify(list).includes(b.deviceId), 'device ids never leave the server');

  // Mute: Kabir's chat is refused everywhere.
  assert.equal((await ad.post('/api/admin/trust/action', { key: row.key, action: 'mute', hours: 1 })).success, true);
  assert.equal((await b.s.call('g:chat', { kind: 'text', text: 'hello' })).code, 'muted');
  assert.equal((await ad.post('/api/admin/trust/action', { key: row.key, action: 'unmute' })).success, true);
  // Rename: the device is told its new name.
  const rn = await ad.post('/api/admin/trust/action', { key: row.key, action: 'rename' });
  assert.match(rn.renamed, /^Player \d{4}$/);
  await waitFor(() => b.s.received('identity:renamed').length > 0, { label: 'renamed' });
  // Dismiss empties the list for that player.
  assert.equal((await ad.post('/api/admin/trust/action', { key: row.key, action: 'dismiss' })).success, true);
  assert.ok(!(await ad.get('/api/admin/trust/reports')).players.some(p => p.key === row.key));

  // Block list and unblock.
  const bl = await a.s.call('trust:blockList');
  assert.equal(bl.list.length, 1);
  assert.equal(bl.list[0].name, 'Kabir');
  await a.s.call('trust:unblock', { id: bl.list[0].id });
  assert.equal((await a.s.call('trust:blockList')).list.length, 0);
  await b.s.call('g:chat', { kind: 'text', text: 'sorry' }).catch(() => {});
  await waitFor(() => a.s.received('g:chat').length === 2, { label: 'chat after unblock' });
});

test('block works in Bingo rooms too', async () => {
  const { socks, ids, roomId } = await makeRoom(server, ['Host', 'Guest']);
  const devs = [device('host'), device('guest')];
  for (let i = 0; i < 2; i++) assert.equal((await socks[i].call('presence:hello', { deviceId: devs[i], name: i ? 'Guest' : 'Host' })).success, true);
  await wait(50);
  const r = await socks[0].call('trust:block', { kind: 'bingo', room: roomId, playerId: ids[1], block: true });
  assert.equal(r.success, true, r.error);
  const before = socks[0].received('chat:message').length;
  assert.equal((await socks[1].call('chat:send', { kind: 'text', text: 'hi there' })).success, true);
  await wait(200);
  assert.equal(socks[0].received('chat:message').length, before, 'host does not see blocked guest');
  const rep = await socks[0].call('trust:report', { kind: 'bingo', room: roomId, playerId: ids[1], reason: 'bad-name' });
  assert.equal(rep.success, true, rep.error);
});

test('family-safe prompts: teen-rated prompts are left out unless the host turns it off', async () => {
  const { drawRated, allowedIndexes } = await import('../../games/partykit/rating.js');
  const { PROMPTS: WYR } = await import('../../games/wouldyourather/prompts.js');
  const { PROMPTS: TD } = await import('../../games/truthdare/prompts.js');
  const wyr = (await import('../../games/wouldyourather/index.js')).default;
  const teen = WYR.map((p, i) => (p.rating === 'teen' ? i : -1)).filter(i => i >= 0);
  assert.ok(teen.length > 0 && TD.friends.truth.some(p => p.rating === 'teen'), 'some prompts are rated');
  assert.equal(wyr.options.familySafe.default, true, 'on by default');
  let rnd = 1;
  const rng = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
  const safe = new Set();
  let used = [];
  for (let i = 0; i < 400; i++) { const q = drawRated(WYR, used, rng, true); safe.add(q); used = [...used, q].slice(-(WYR.length - 1)); }
  assert.ok(teen.every(i => !safe.has(i)), 'never drawn while family-safe');
  assert.equal(safe.size, allowedIndexes(WYR, true).length, 'every safe prompt still comes up');
  const all = new Set();
  for (let i = 0; i < 2000; i++) all.add(drawRated(WYR, [], rng, false));
  assert.ok(teen.some(i => all.has(i)), 'drawn when the host turns it off');
  const s = wyr.setup({ players: ['a', 'b'], options: {}, rng, now: 0 });
  assert.equal(s.familySafe, true);
});
