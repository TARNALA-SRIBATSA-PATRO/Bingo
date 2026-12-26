// security.js and its wiring: constant-time admin password compare, admin tokens only from the
// header or cookie (never the URL), socket/API origins restricted, and the CSP header.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { safeEqual, adminTokenFrom, createOriginPolicy, createCsp, inlineScriptHashes, ADMIN_COOKIE, resolveVapidKeys, resolveAdminPassword } from '../security.js';
import fs from 'node:fs';
import { startServer, SERVER_DIR, ROOT_DIR, ADMIN_PASSWORD } from './helpers.mjs';

function socketClient() {
  for (const base of [path.join(SERVER_DIR, 'package.json'), path.join(ROOT_DIR, 'client', 'package.json')]) {
    try { return createRequire(base)('socket.io-client').io; } catch {}
  }
  throw new Error('socket.io-client not found');
}
const ioc = socketClient();

test('B1 safeEqual: equal, unequal, different lengths, non-strings', () => {
  assert.equal(safeEqual('secret-pass', 'secret-pass'), true);
  assert.equal(safeEqual('secret-pass', 'secret-pasS'), false);
  assert.equal(safeEqual('short', 'a much longer string'), false);
  assert.equal(safeEqual('', ''), true);
  assert.equal(safeEqual(undefined, 'x'), false);
  assert.equal(safeEqual('x', null), false);
});

test('B1 the admin password check goes through safeEqual', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(path.join(SERVER_DIR, 'analyticsStore.js'), 'utf8');
  assert.match(src, /safeEqual\(plainPassword, process\.env\.ADMIN_PASSWORD\)/);
  assert.doesNotMatch(src, /plainPassword === process\.env\.ADMIN_PASSWORD/);
});

test('B2 adminTokenFrom reads the header or cookie, never the query string', () => {
  assert.equal(adminTokenFrom({ headers: { 'x-admin-token': 'abc' }, query: { token: 'zzz' } }), 'abc');
  assert.equal(adminTokenFrom({ headers: { cookie: `a=1; ${ADMIN_COOKIE}=tok%20en; b=2` } }), 'tok en');
  assert.equal(adminTokenFrom({ headers: {}, query: { token: 'zzz' } }), '');
});

test('B3 origin policy: same host, listed, dev localhost; others refused', () => {
  const prod = createOriginPolicy({ allowed: 'https://khelo.example, https://www.khelo.example/', dev: false });
  assert.equal(prod.allowed(undefined, 'h:1'), true);
  assert.equal(prod.allowed('https://app.test', 'app.test'), true);
  assert.equal(prod.allowed('https://khelo.example', 'other.host'), true);
  assert.equal(prod.allowed('https://www.khelo.example', 'other.host'), true);
  assert.equal(prod.allowed('https://evil.test', 'app.test'), false);
  assert.equal(prod.allowed('http://localhost:5173', 'app.test'), false);
  const dev = createOriginPolicy({ allowed: '', dev: true });
  assert.equal(dev.allowed('http://localhost:5173', '127.0.0.1:3001'), true);
  assert.equal(dev.allowed('http://127.0.0.1:5470', '127.0.0.1:6470'), true);
  assert.equal(dev.allowed('https://evil.test', '127.0.0.1:3001'), false);
});

test('CSP: inline scripts by hash, no unsafe-inline scripts, ws to own host only', () => {
  const html = '<script>console.log(1)</script><script type="module" src="/a.js"></script><script type="application/ld+json">{}</script>';
  assert.equal(inlineScriptHashes(html).length, 1);
  const csp = createCsp(html)('app.test');
  assert.match(csp, /script-src 'self' 'report-sample' 'sha256-[A-Za-z0-9+/=]+'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /connect-src 'self' wss:\/\/app\.test ws:\/\/app\.test/);
  assert.doesNotMatch(createCsp('')('bad;host'), /bad;host/);
  // CRLF in the file hashes like LF, as the browser sees it.
  assert.deepEqual(inlineScriptHashes('<script>a\r\nb</script>'), inlineScriptHashes('<script>a\nb</script>'));
});

const quiet = { warn() {}, info() {} };
test('secrets: no default admin password or VAPID key in source', () => {
  for (const f of ['analyticsStore.js', 'security.js', 'index.js']) {
    const src = fs.readFileSync(path.join(SERVER_DIR, f), 'utf8');
    assert.doesNotMatch(src, /BingoAdmin2026|r-YnmWDQor4RUJQ|BFj-guGTD6/, f);
  }
});

test('secrets: production without env disables the feature; dev makes throwaway values', () => {
  const prod = { NODE_ENV: 'production' };
  assert.deepEqual(resolveVapidKeys({ env: prod, generate: () => ({ publicKey: 'p', privateKey: 'k' }), log: quiet }), { keys: null, source: 'disabled' });
  assert.equal(resolveAdminPassword({ env: prod, log: quiet }).source, 'disabled');
  assert.equal(resolveAdminPassword({ env: prod, hasStoredHash: true, log: quiet }).source, 'stored');
  assert.equal(resolveAdminPassword({ env: { ...prod, ADMIN_PASSWORD: 'x' }, log: quiet }).password, 'x');
  const envKeys = resolveVapidKeys({ env: { ...prod, VAPID_PUBLIC_KEY: 'P', VAPID_PRIVATE_KEY: 'K' }, log: quiet });
  assert.deepEqual(envKeys, { keys: { publicKey: 'P', privateKey: 'K' }, source: 'env' });
  const dev = resolveVapidKeys({ env: {}, generate: () => ({ publicKey: 'p', privateKey: 'k' }), log: quiet });
  assert.equal(dev.source, 'ephemeral');
  const a = resolveAdminPassword({ env: {}, log: quiet });
  const b = resolveAdminPassword({ env: {}, log: quiet });
  assert.equal(a.source, 'ephemeral');
  assert.ok(a.password.length >= 12 && a.password !== b.password);
});

let server;
before(async () => { server = await startServer({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://khelo.example', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' }); });
after(async () => { await server?.stop(); });

const connect = (origin) => new Promise((resolve) => {
  const s = ioc(server.url, { transports: ['websocket'], reconnection: false, timeout: 3000, extraHeaders: origin ? { Origin: origin } : {} });
  const done = (ok) => { s.close(); resolve(ok); };
  s.once('connect', () => done(true));
  s.once('connect_error', () => done(false));
});

test('B3 server refuses sockets from other sites and accepts listed origins', async () => {
  assert.equal(await connect('https://evil.test'), false);
  assert.equal(await connect('https://khelo.example'), true);
  assert.equal(await connect(server.url), true); // same origin
  assert.equal(await connect(null), true); // no Origin (not a browser)
});

test('B3 API CORS headers only for listed origins', async () => {
  const bad = await fetch(server.url + '/api/admin/session', { headers: { Origin: 'https://evil.test' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  const good = await fetch(server.url + '/api/admin/session', { headers: { Origin: 'https://khelo.example' } });
  assert.equal(good.headers.get('access-control-allow-origin'), 'https://khelo.example');
});

test('B2 server: admin token in the URL is refused, header and cookie accepted', async () => {
  const login = await fetch(server.url + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: ADMIN_PASSWORD })
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  assert.equal((await fetch(`${server.url}/api/admin/session?token=${token}`)).status, 401);
  assert.equal((await fetch(`${server.url}/api/admin/session`, { headers: { 'x-admin-token': token } })).status, 200);
  assert.equal((await fetch(`${server.url}/api/admin/session`, { headers: { cookie: `${ADMIN_COOKIE}=${token}` } })).status, 200);
  const wrong = await fetch(server.url + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: ADMIN_PASSWORD + 'x' })
  });
  assert.equal(wrong.status, 401);
});

test('production without VAPID keys: push is off (no public key served)', async () => {
  const res = await fetch(server.url + '/api/push/vapid-public-key');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).publicKey, '');
});

test('responses carry the CSP and COOP headers', async () => {
  const res = await fetch(server.url + '/health');
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(res.headers.get('x-xss-protection'), null);
});
