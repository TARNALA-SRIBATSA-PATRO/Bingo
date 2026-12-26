// runtime.js: socket caps at the handshake, the HTTP request budget, and the SIGTERM stop
// (refuse new sockets, tell clients, flush, close, exit). Also the same limits on the real server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Server } from 'socket.io';
import { createConnectionGuard, createHttpLimiter, createRuntimeMonitor, installGracefulShutdown } from '../runtime.js';
import { startServer, SERVER_DIR, ROOT_DIR, wait, waitFor } from './helpers.mjs';

function socketClient() {
  for (const base of [path.join(SERVER_DIR, 'package.json'), path.join(ROOT_DIR, 'client', 'package.json')]) {
    try { return createRequire(base)('socket.io-client').io; } catch {}
  }
  throw new Error('socket.io-client not found');
}
const ioc = socketClient();

async function bootIo(guardOpts = {}) {
  const httpServer = createServer();
  const guard = createConnectionGuard(guardOpts);
  const io = new Server(httpServer, { allowRequest: guard.allowRequest });
  guard.track(io, (s) => s.handshake.address);
  await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${httpServer.address().port}`;
  return { httpServer, io, guard, url };
}

const connectOnce = (url, opts = {}) => new Promise((resolve) => {
  const s = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false, ...opts });
  s.once('connect', () => resolve({ s, ok: true }));
  s.once('connect_error', (err) => resolve({ s, ok: false, err }));
});

test('connection guard: refuses past the per-address cap and while overloaded, frees on disconnect', async () => {
  let overloaded = false;
  const { io, guard, url } = await bootIo({ maxPerIp: 2, maxSockets: 10, monitor: { overloaded: () => overloaded } });
  try {
    const a = await connectOnce(url);
    const b = await connectOnce(url);
    assert.ok(a.ok && b.ok);
    const c = await connectOnce(url);
    assert.equal(c.ok, false, 'third socket from one address is refused');
    assert.equal(guard.stats().refused.ip, 1);
    a.s.close();
    await waitFor(() => guard.stats().sockets === 1, { label: 'disconnect counted' });
    const d = await connectOnce(url);
    assert.ok(d.ok, 'a freed place can be used again');
    d.s.close();
    await waitFor(() => guard.stats().sockets === 1, { label: 'second disconnect counted' });
    overloaded = true;
    const e = await connectOnce(url);
    assert.equal(e.ok, false, 'refused while the event loop is overloaded');
    assert.equal(guard.stats().refused.overloaded, 1);
    for (const x of [b, c, e]) x.s.close();
  } finally {
    io.close();
  }
});

test('connection guard: a refused client keeps retrying by itself and gets in once there is room', async () => {
  const { io, guard, url } = await bootIo({ maxSockets: 1 });
  try {
    const a = await connectOnce(url);
    assert.ok(a.ok);
    const b = ioc(url, { transports: ['websocket'], forceNew: true, reconnectionDelay: 50, reconnectionDelayMax: 100 });
    await waitFor(() => guard.stats().refused.full >= 1, { label: 'refused once' });
    assert.equal(b.active, true, 'socket.io-client will retry a handshake refusal on its own');
    a.s.close();
    await waitFor(() => b.connected, { label: 'retry connected', timeout: 5000 });
    b.close();
  } finally {
    io.close();
  }
});

test('http limiter: 429 with Retry-After once an address spends its budget', () => {
  const limiter = createHttpLimiter({ perMinute: 3 });
  const results = [];
  for (let i = 0; i < 5; i++) {
    let status = 200;
    const headers = {};
    const res = { setHeader: (k, v) => { headers[k] = v; }, status(c) { status = c; return this; }, json() { return this; } };
    let passed = false;
    limiter({ ip: '1.2.3.4' }, res, () => { passed = true; });
    results.push({ passed, status, retry: headers['Retry-After'] });
  }
  assert.deepEqual(results.map((r) => r.passed), [true, true, true, false, false]);
  assert.equal(results[3].status, 429);
  assert.ok(Number(results[3].retry) >= 1);
  // another address has its own budget
  let other = false;
  limiter({ ip: '5.6.7.8' }, { setHeader() {}, status() { return this; }, json() { return this; } }, () => { other = true; });
  assert.ok(other);
});

test('runtime monitor reports CPU and event-loop delay', async () => {
  const m = createRuntimeMonitor({ intervalMs: 60000, shedLagMs: 20 });
  try {
    await wait(50);
    const end = Date.now() + 300;
    while (Date.now() < end) { /* block the loop */ }
    await wait(30);
    m._tick();
    const s = m.snapshot();
    assert.ok(s.lagMaxMs >= 20, `lag seen (${s.lagMaxMs})`);
    assert.equal(s.overloaded, s.lagP99Ms > 20);
    assert.equal(typeof s.cpuPct, 'number');
  } finally {
    m.stop();
  }
});

test('graceful shutdown: refuses new sockets, warns clients, flushes, closes, exits 0', async () => {
  const { httpServer, io, guard, url } = await bootIo();
  const order = [];
  let exitCode = null;
  const { shutdown } = installGracefulShutdown({
    io, httpServer, guard, signals: [], log: () => {},
    flush: () => order.push('flush'),
    closers: [async () => order.push('closer')],
    exit: (code) => { order.push('exit'); exitCode = code; },
  });
  const a = await connectOnce(url, { reconnection: true, reconnectionDelay: 60000 });
  assert.ok(a.ok);
  const warned = new Promise((r) => a.s.once('server:restarting', r));
  const dropped = new Promise((r) => a.s.once('disconnect', r));
  await shutdown('SIGTERM');
  await warned;
  const reason = await dropped;
  assert.equal(reason, 'transport close', 'a transport close, which socket.io-client reconnects from');
  assert.equal(a.s.active, true, 'the client is set to reconnect');
  assert.deepEqual(order, ['flush', 'closer', 'exit']);
  assert.equal(exitCode, 0);
  assert.equal(guard.draining(), true);
  const late = await new Promise((resolve) => {
    const s = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false, timeout: 1500 });
    s.once('connect', () => { s.close(); resolve(true); });
    s.once('connect_error', () => { s.close(); resolve(false); });
  });
  assert.equal(late, false, 'no new sockets after shutdown starts');
  a.s.close();
});

test('real server: per-address API budget and socket cap', async () => {
  const server = await startServer({ KHELO_API_PER_MIN: '5', KHELO_MAX_SOCKETS_PER_IP: '2', TRUST_PROXY_HOPS: '0' });
  const socks = [];
  try {
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await fetch(`${server.url}/api/announcement`)).status);
    assert.deepEqual(statuses.slice(0, 5).every((s) => s !== 429), true, statuses.join(','));
    assert.equal(statuses[6], 429);
    // /health and the version check are never limited (load balancer and update checks)
    assert.equal((await fetch(`${server.url}/health`)).status, 200);
    assert.equal((await fetch(`${server.url}/api/version`)).status, 200);
    for (let i = 0; i < 3; i++) socks.push(await connectOnce(server.url));
    assert.deepEqual(socks.map((x) => x.ok), [true, true, false]);
  } finally {
    for (const x of socks) x.s.close();
    await server.stop();
  }
});
