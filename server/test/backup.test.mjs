import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FIELD_TO_KEY, decodeBackup } from '../backupStore.js';
import { startServer, ADMIN_PASSWORD, ROOT_DIR, SERVER_DIR, waitFor } from './helpers.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-backup-'));
const run = (script, ...args) => execFileSync(process.execPath, [path.join(ROOT_DIR, 'tools', script), ...args],
  { encoding: 'utf8', env: { ...process.env, DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
const read = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'analytics.json'), 'utf8'));

test('every key the server persists is in the backup key map', () => {
  const source = fs.readFileSync(path.join(SERVER_DIR, 'analyticsStore.js'), 'utf8');
  const used = new Set([...source.matchAll(/saveKeyToDatabase\('(\w+)'/g)].map((m) => m[1]));
  const extra = source.slice(source.indexOf('const EXTRA_DB_KEYS'), source.indexOf('let memoryStore'));
  for (const m of extra.matchAll(/^\s+(\w+): '/gm)) used.add(m[1]);
  const known = new Set(Object.values(FIELD_TO_KEY));
  assert.deepEqual([...used].filter((k) => !known.has(k)), []);
  for (const [, key, field] of extra.matchAll(/^\s+(\w+): '(\w+)'/gm)) assert.equal(FIELD_TO_KEY[field], key, `field name of ${key}`);
});

test('export, dry-run restore, restore', () => {
  const data = tmp();
  const out = tmp();
  const state = { users: { a: { lastSeen: 1 } }, friendsData: { profiles: {} }, adminSecurity: { passwordHash: 'not-a-real-hash' } };
  fs.writeFileSync(path.join(data, 'analytics.json'), JSON.stringify(state));
  const log = run('backup/export.mjs', out, `--data-dir=${data}`);
  assert.doesNotMatch(log, /not-a-real-hash/);
  const file = path.join(out, fs.readdirSync(out)[0]);
  assert.deepEqual(decodeBackup(fs.readFileSync(file)).keys.users, state.users);

  fs.writeFileSync(path.join(data, 'analytics.json'), JSON.stringify({ users: {}, rooms: { keep: 1 } }));
  assert.match(run('backup/restore.mjs', file, `--data-dir=${data}`), /Dry run/);
  assert.deepEqual(read(data).users, {});

  run('backup/restore.mjs', file, `--data-dir=${data}`, '--yes');
  assert.deepEqual(read(data).users, state.users);
  assert.deepEqual(read(data).friendsData, state.friendsData);
  assert.deepEqual(read(data).rooms, { keep: 1 }, 'keys not in the backup stay');
  assert.ok(fs.readdirSync(out).some((f) => f.startsWith('khelo-pre-restore-')));
  assert.throws(() => run('backup/restore.mjs', path.join(data, 'analytics.json'), `--data-dir=${data}`));
  for (const d of [data, out]) fs.rmSync(d, { recursive: true, force: true });
});

test('admin backup download, player deletion and push unsubscribe', async () => {
  const server = await startServer();
  try {
    const post = (url, body, headers = {}) => fetch(server.url + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const userId = 'usr_0123456789abcdef';
    const endpoint = 'https://push.example.test/abc';
    await post('/api/analytics/heartbeat', { userId });
    await post('/api/push/subscribe', { userId, subscription: { endpoint, keys: { p256dh: 'p', auth: 'a' } } });

    assert.equal((await fetch(`${server.url}/api/admin/backup/full`)).status, 401);
    assert.equal((await post('/api/admin/privacy/erase', { id: userId })).status, 401);
    const login = await (await post('/api/admin/login', { password: ADMIN_PASSWORD })).json();
    const auth = { 'x-admin-token': login.token };
    const download = async () => fetch(`${server.url}/api/admin/backup/full`, { headers: auth });
    const keys = decodeBackup(Buffer.from(await (await download()).arrayBuffer())).keys;
    assert.ok(keys.users[userId]);
    assert.ok(keys.push_subscriptions[endpoint]);
    assert.equal(keys.admin_security, undefined);

    const count = await (await post('/api/admin/privacy/erase', { id: userId }, auth)).json();
    assert.equal(count.deleted, false);
    assert.equal(count.removed.userRecords, 1);
    const done = await (await post('/api/admin/privacy/erase', { id: userId, confirm: true }, auth)).json();
    assert.equal(done.deleted, true);
    const stored = () => JSON.parse(fs.readFileSync(path.join(server.dataDir, 'analytics.json'), 'utf8'));
    await waitFor(() => !stored().users[userId] && !stored().pushSubscriptions[endpoint], { label: 'deletion on disk' });

    await post('/api/push/subscribe', { userId, subscription: { endpoint, keys: { p256dh: 'p', auth: 'a' } } });
    assert.equal((await post('/api/push/unsubscribe', { endpoint })).status, 200);
    assert.equal((await post('/api/push/unsubscribe', {})).status, 400);
    const after = decodeBackup(Buffer.from(await (await download()).arrayBuffer())).keys;
    assert.equal(after.push_subscriptions[endpoint], undefined);
    await download();
    assert.equal((await download()).status, 429);
  } finally {
    await server.stop();
  }
});
