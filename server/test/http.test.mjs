// Boot smoke test and HTTP endpoints: health, version, API 404s, the SEO pages, support inbox
// validation and the admin client-error report.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, ADMIN_PASSWORD, ROOT_DIR } from './helpers.mjs';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server?.stop(); });

const post = (p, body, headers = {}) => fetch(server.url + p, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body)
});

test('boots with every module loaded and answers /health', async () => {
  const res = await fetch(server.url + '/health');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'OK');
  assert.equal(server.exitCode, null);
  assert.ok(!/SyntaxError|ReferenceError|Cannot find module|\[CRITICAL\]/.test(server.log), server.log);
});

test('version endpoint returns JSON with a version', async () => {
  const res = await fetch(server.url + '/api/version');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(typeof body.version, 'string');
});

test('unknown /api paths answer JSON 404, not the app shell', async () => {
  const res = await fetch(server.url + '/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type') || '', /json/);
});

test('admin endpoints need a session', async () => {
  for (const p of ['/api/admin/stats', '/api/admin/client-errors', '/api/admin/support']) {
    const res = await fetch(server.url + p);
    assert.equal(res.status, 401, p);
  }
});

const distDir = path.join(ROOT_DIR, 'client', 'dist');
for (const page of ['bingo-rules', 'play-bingo-online-with-friends']) {
  const built = fs.existsSync(path.join(distDir, `${page}.html`));
  test(`/${page} is served as its own HTML page`, { skip: built ? false : 'client/dist not built' }, async () => {
    const res = await fetch(`${server.url}/${page}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, new RegExp(`<link rel="canonical" href="[^"]*/${page}"`));
    assert.ok(!html.includes('id="root"'), 'not the SPA shell');
  });
}

test('support inbox validates input', async () => {
  let res = await post('/api/support', { message: 'hello there' });
  assert.equal(res.status, 400, 'topic required');
  res = await post('/api/support', { topic: 'bug', message: 'x' });
  assert.equal(res.status, 400, 'message too short');
  res = await post('/api/support', { topic: 'bug', message: 'y'.repeat(1300) });
  assert.equal(res.status, 400, 'message too long');
  res = await post('/api/support', { topic: 'nonsense', message: 'hello there' });
  assert.equal(res.status, 400, 'unknown topic');
  res = await post('/api/support', { topic: 'bug', message: 'filled honeypot', website: 'spam' });
  assert.equal(res.status, 200, 'honeypot answers success silently');
  res = await post('/api/support', { topic: 'bug', message: 'The board froze after a call.' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);
});

test('client errors are grouped in the admin report', async () => {
  const stack = 'TypeError: x is undefined\n    at callNumber (https://example.test/assets/index-AbC123xy.js:1:2345)\n    at onClick (https://example.test/assets/index-AbC123xy.js:1:999)';
  const send = (extra) => post('/api/analytics/event', { event: 'client_error', kind: 'error', message: 'x is undefined', stack, path: '/game/ABC123', version: '2.7.0', ...extra });
  await send();
  await send({ path: '/lobby' });
  await send({ version: '2.6.9', stack: stack.replace('AbC123xy', 'ZzZ987qq') }); // same source after the build hash is removed
  await post('/api/analytics/event', { event: 'client_error', kind: 'unhandledrejection', message: 'Network down', path: '/' });

  const login = await post('/api/admin/login', { password: ADMIN_PASSWORD });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const res = await fetch(server.url + '/api/admin/client-errors?range=24h', { headers: { 'x-admin-token': token } });
  assert.equal(res.status, 200);
  const report = await res.json();
  assert.equal(report.range, '24h');
  assert.equal(report.total, 4);
  assert.equal(report.groups.length, 2);
  const top = report.groups[0];
  assert.equal(top.message, 'x is undefined');
  assert.equal(top.count, 3);
  assert.equal(top.source, 'callNumber @ /assets/index.js');
  assert.deepEqual(top.versions.map(v => v.name).sort(), ['2.6.9', '2.7.0']);
  assert.deepEqual(top.paths.find(p => p.name === '/game/ABC123')?.count, 2);
  const week = await (await fetch(server.url + '/api/admin/client-errors?range=7d', { headers: { 'x-admin-token': token } })).json();
  assert.equal(week.range, '7d');
  assert.equal(week.total, 4);
});
