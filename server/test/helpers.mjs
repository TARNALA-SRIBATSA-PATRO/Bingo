// Shared helpers for the server tests: boot the real server (node index.js) on 127.0.0.1 and a
// free port, with its data files in a temp folder, and small socket.io client wrappers.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_DIR = path.resolve(here, '..');
export const ROOT_DIR = path.resolve(SERVER_DIR, '..');
export const ADMIN_PASSWORD = 'test-admin-password-1234';

// socket.io-client is a dependency of the client; the server does not need its own copy.
function loadSocketClient() {
  for (const base of [path.join(SERVER_DIR, 'package.json'), path.join(ROOT_DIR, 'client', 'package.json')]) {
    try { return createRequire(base)('socket.io-client'); } catch {}
  }
  throw new Error('socket.io-client not found. Run npm install in client/ first.');
}
const { io } = loadSocketClient();

// The server reads DATABASE_URL from a .env file; a test must never write to a real database.
function assertNoDatabaseEnv() {
  for (const f of [path.join(SERVER_DIR, '.env'), path.join(ROOT_DIR, '.env')]) {
    if (fs.existsSync(f) && /^\s*DATABASE_URL\s*=/m.test(fs.readFileSync(f, 'utf8'))) {
      throw new Error(`${f} sets DATABASE_URL. Tests refuse to run against a real database; move the file aside first.`);
    }
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

export const wait = ms => new Promise(r => setTimeout(r, ms));

export async function waitFor(fn, { timeout = 4000, step = 25, label = 'condition' } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    let v;
    try { v = fn(); } catch {}
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await wait(step);
  }
}

export async function startServer(extraEnv = {}) {
  assertNoDatabaseEnv();
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-test-'));
  const env = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(port),
    BINGO_DATA_DIR: dataDir,
    DATABASE_URL: '',
    GEMINI_API_KEY: '',
    ADMIN_PASSWORD,
    BINGO_FORFEIT_MS: '1500',
    BINGO_RESTORE_GRACE_MS: '1500',
    NODE_ENV: 'test',
    ...extraEnv
  };
  const child = spawn(process.execPath, ['index.js'], { cwd: SERVER_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  const url = `http://127.0.0.1:${port}`;
  const exited = new Promise(r => child.once('exit', code => r(code)));
  let up = false;
  const end = Date.now() + 30000; // a cold boot on a busy machine can take over 15 s
  while (!up && Date.now() < end) {
    if (child.exitCode !== null) break;
    try { up = (await fetch(`${url}/health`)).ok; } catch {}
    if (!up) await wait(100);
  }
  if (!up) {
    child.kill();
    throw new Error(`Server did not start on ${url}.\n${log}`);
  }
  const sockets = new Set();
  return {
    url,
    port,
    dataDir,
    get log() { return log; },
    get exitCode() { return child.exitCode; },
    client(opts) {
      const s = makeClient(url, opts);
      sockets.add(s);
      return s;
    },
    async stop() {
      for (const s of sockets) { try { s.close(); } catch {} }
      if (child.exitCode === null) {
        child.kill('SIGTERM');
        const t = setTimeout(() => child.kill('SIGKILL'), 3000);
        await exited;
        clearTimeout(t);
      }
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
    }
  };
}

// A connected socket that remembers the last room:update and every other event it received.
function makeClient(url) {
  const s = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.room = null;
  s.events = [];
  s.onAny((ev, data) => {
    if (ev === 'room:update') s.room = data;
    else s.events.push({ ev, data });
  });
  s.call = (ev, payload = {}) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`No reply to ${ev}`)), 5000);
    s.emit(ev, payload, (res) => { clearTimeout(t); resolve(res); });
  });
  s.ready = new Promise((resolve, reject) => {
    if (s.connected) return resolve(s);
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
  s.received = (ev) => s.events.filter(e => e.ev === ev).map(e => e.data);
  return s;
}

export const ORDERED_BOARD = [0, 1, 2, 3, 4].map(r => [1, 2, 3, 4, 5].map(c => r * 5 + c));

export function randomBoard() {
  const nums = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  return [0, 1, 2, 3, 4].map(r => nums.slice(r * 5, r * 5 + 5));
}

// Create a room with the first name and join the rest; returns sockets and seat ids/tokens.
export async function makeRoom(server, names, { boards } = {}) {
  const socks = names.map(() => server.client());
  await Promise.all(socks.map(s => s.ready));
  const created = await socks[0].call('room:create', { name: names[0] });
  if (!created.success) throw new Error('room:create failed: ' + JSON.stringify(created));
  const seats = [created];
  for (let i = 1; i < names.length; i++) {
    const joined = await socks[i].call('room:join', { name: names[i], roomId: created.roomId });
    if (!joined.success) throw new Error('room:join failed: ' + JSON.stringify(joined));
    seats.push(joined);
  }
  if (boards) {
    for (let i = 0; i < socks.length; i++) {
      const r = await socks[i].call('board:submit', { board: boards === 'same' ? ORDERED_BOARD : randomBoard() });
      if (!r.success) throw new Error('board:submit failed: ' + JSON.stringify(r));
    }
  }
  return { socks, seats, roomId: created.roomId, ids: seats.map(s => s.playerId), tokens: seats.map(s => s.token) };
}

// Whoever's turn it is calls the lowest uncalled number until the round is over.
export async function playOut(socksById, observer) {
  for (let i = 0; i < 25; i++) {
    const r = await waitFor(() => observer.room, { label: 'room state' });
    if (r.status !== 'playing') return;
    const turnId = r.turnOrder[r.currentTurnIndex];
    const n = Array.from({ length: 25 }, (_, k) => k + 1).find(x => !r.calledNumbers.includes(x));
    const version = r.version;
    const res = await socksById[turnId].call('game:callNumber', { number: n });
    if (!res.success) throw new Error(`call ${n} failed: ${res.error}`);
    await waitFor(() => observer.room.version !== version || observer.room.status !== 'playing', { label: 'room update after call' });
  }
}
