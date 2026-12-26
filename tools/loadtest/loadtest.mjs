#!/usr/bin/env node
// Khel Mandi load test: N simulated users against a running server (or one it starts itself).
//
//   node tools/loadtest/loadtest.mjs --spawn --users 300 --duration 120
//   node tools/loadtest/loadtest.mjs --url http://127.0.0.1:6450 --admin-password secret --users 100
//
// Every user opens the hub HTTP endpoints (version, announcement, event, heartbeat), connects one
// websocket and then plays one of these roles (by user index, so a run is repeatable):
//   45% quick   quick-match into tictactoe / connect4 / reversi / mancala / dots, play every turn
//               with the game's own easy bot (so human vs human mostly), chat now and then, and
//               queue again when the game ends
//   15% bots    create a room of connect4 / reversi / chess / ludo, fill it with bots (bot worker
//               pool), play, rematch
//   20% bingo   pairs: one creates a Bingo room, the other joins; cards, start, numbers called in
//               turn, chat; next round by leaving and creating again
//   20% idle    connected, does nothing (sleeping phones)
// Half-way through, a reconnect storm drops --storm (default 30%) of the sockets at once; they
// reconnect at once and rejoin their seats (g:rejoin / room:rejoin).
//
// With --spawn the script starts `node server/index.js` itself on 127.0.0.1 (NODE_ENV=production,
// a temporary data folder, no database, no Gemini key) and stops it at the end. Users appear to come
// from many addresses through X-Forwarded-For (as behind Render's proxy), --per-ip users each.
// Server-side numbers (CPU, memory, event-loop delay, sockets, bot queue) come from
// /api/admin/health, so --admin-password (or --spawn, which sets one) is needed for them.
//
// Output: a summary table, and --json <file> writes everything (latency percentiles, samples).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');

// ---- options --------------------------------------------------------------------------------
function parseArgs(argv) {
  const o = {
    url: 'http://127.0.0.1:6450', users: 100, duration: 60, ramp: 10, storm: 0.3, perIp: 3,
    spawn: false, port: 6450, adminPassword: process.env.LOADTEST_ADMIN_PASSWORD || '', json: '',
    keepLog: '', procs: 1, child: false, offset: 0, sample: 5, moveDelayMin: 300, moveDelayMax: 1500, chatEvery: 12000, label: '', serverEnv: [],
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--url') o.url = next();
    else if (a === '--users') o.users = Number(next());
    else if (a === '--duration') o.duration = Number(next());
    else if (a === '--ramp') o.ramp = Number(next());
    else if (a === '--storm') o.storm = Number(next());
    else if (a === '--per-ip') o.perIp = Math.max(1, Number(next()));
    else if (a === '--spawn') o.spawn = true;
    else if (a === '--port') o.port = Number(next());
    else if (a === '--admin-password') o.adminPassword = next();
    else if (a === '--json') o.json = next();
    else if (a === '--sample') o.sample = Number(next());
    else if (a === '--label') o.label = next();
    else if (a === '--keep-log') o.keepLog = next();
    else if (a === '--procs') o.procs = Math.max(1, Number(next()));
    else if (a === '--child') o.child = true;
    else if (a === '--offset') o.offset = Number(next());
    else if (a === '--server-env') o.serverEnv.push(next()); // KEY=VALUE, repeatable
    else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 26).join('\n')); process.exit(0); }
    else throw new Error(`Unknown option ${a}`);
  }
  if (o.spawn) o.url = `http://127.0.0.1:${o.port}`;
  return o;
}
const opt = parseArgs(process.argv);

function loadSocketClient() {
  for (const base of [path.join(ROOT, 'tools', 'package.json'), path.join(ROOT, 'server', 'package.json'), path.join(ROOT, 'client', 'package.json')]) {
    try { return createRequire(base)('socket.io-client'); } catch {}
  }
  throw new Error('socket.io-client not found. Run npm install in client/ first.');
}
const { io } = loadSocketClient();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---- metrics --------------------------------------------------------------------------------
const lat = new Map();   // op -> number[] (ms)
const errs = new Map();  // op:code -> count
const counts = new Map();
function record(op, ms) { if (!lat.has(op)) lat.set(op, []); lat.get(op).push(ms); }
function err(op, code) { const k = `${op}:${code}`; errs.set(k, (errs.get(k) || 0) + 1); }
function count(k, n = 1) { counts.set(k, (counts.get(k) || 0) + n); }
function pct(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] * 10) / 10;
}
const genLag = monitorEventLoopDelay({ resolution: 10 });
genLag.enable();

// ---- server (optional) ----------------------------------------------------------------------
let child = null;
let dataDir = null;
let logFile = null;
async function startServer() {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-load-'));
  opt.adminPassword = opt.adminPassword || 'load-test-' + crypto.randomBytes(6).toString('hex');
  const extra = Object.fromEntries(opt.serverEnv.map((kv) => { const i = kv.indexOf('='); return [kv.slice(0, i), kv.slice(i + 1)]; }));
  const env = {
    ...process.env,
    HOST: '127.0.0.1', PORT: String(opt.port), NODE_ENV: 'production',
    BINGO_DATA_DIR: dataDir, DATABASE_URL: '', GEMINI_API_KEY: '', ADMIN_PASSWORD: opt.adminPassword,
    TRUST_PROXY_HOPS: '1', KHELO_QUICK_BOT_MS: '4000',
    ...extra,
  };
  // Server output goes to a file, not a pipe: this process is busy, and a pipe it reads late would
  // block the server's own (synchronous) console writes and distort the numbers.
  logFile = path.join(dataDir, 'server.log');
  const fd = fs.openSync(logFile, 'w');
  child = spawn(process.execPath, ['index.js'], { cwd: path.join(ROOT, 'server'), env, stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  Object.defineProperty(child, 'log', { get: () => { try { return fs.readFileSync(logFile, 'utf8'); } catch { return ''; } } });
  const end = Date.now() + 45000;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error('server exited during boot:\n' + child.log);
    try { if ((await fetch(`${opt.url}/health`)).ok) return; } catch {}
    await sleep(200);
  }
  throw new Error('server did not start:\n' + child.log);
}
async function stopServer() {
  if (!child) return;
  if (child.exitCode === null) {
    const exited = new Promise((r) => child.once('exit', r));
    child.kill('SIGTERM');
    const t = setTimeout(() => child.kill('SIGKILL'), 15000);
    await exited;
    clearTimeout(t);
  }
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
}

// ---- server health sampling ------------------------------------------------------------------
const samples = [];
let adminToken = null;
async function adminLogin() {
  if (!opt.adminPassword) return;
  try {
    const r = await fetch(`${opt.url}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: opt.adminPassword }) });
    const b = await r.json();
    if (b.token) adminToken = b.token;
  } catch {}
}
async function sampleHealth(t0) {
  if (!adminToken) return null;
  try {
    const r = await fetch(`${opt.url}/api/admin/health`, { headers: { 'x-admin-token': adminToken } });
    if (!r.ok) return null;
    const h = await r.json();
    const s = {
      t: Math.round((Date.now() - t0) / 1000),
      rssMb: h.memory?.rssMb, heapMb: h.memory?.heapUsedMb,
      cpuPct: h.runtime?.cpuPct ?? null,
      lagP99Ms: h.runtime?.lagP99Ms ?? null, lagMaxMs: h.runtime?.lagMaxMs ?? null, lagTickMs: h.eventLoopLagMs,
      sockets: h.sockets, bingoRooms: h.rooms, gameRooms: h.gameRooms,
      botQueued: h.bots?.queued ?? null, botFallbacks: h.bots?.fallbacks ?? null, botTimeouts: h.bots?.timeouts ?? null,
      botJobs: h.bots?.jobs ?? null,
    };
    samples.push(s);
    return s;
  } catch { return null; }
}

// ---- users ------------------------------------------------------------------------------------
const QUICK_GAMES = ['tictactoe', 'connect4', 'reversi', 'mancala', 'dots'];
const BOT_GAMES = ['connect4', 'reversi', 'chess', 'ludo'];
const botMods = new Map();
let registry = null;
async function botFor(gameId) {
  if (!registry) registry = await import(new URL('../../games/registry.js', import.meta.url).href);
  if (!botMods.has(gameId)) botMods.set(gameId, registry.GAMES[gameId].bot());
  return botMods.get(gameId);
}

function ipFor(i) { const n = Math.floor(i / opt.perIp); return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`; }

function makeSocket(u) {
  const s = io(opt.url, {
    transports: ['websocket'], forceNew: true, reconnection: false, timeout: 20000,
    extraHeaders: { 'x-forwarded-for': u.ip },
  });
  return s;
}

// emit with ack + latency; resolves with the reply or { success:false, code:'timeout' }
function call(u, ev, payload, op = ev) {
  return new Promise((resolve) => {
    if (!u.socket || !u.socket.connected) { err(op, 'offline'); return resolve({ success: false, code: 'offline' }); }
    const t0 = performance.now();
    const t = setTimeout(() => { err(op, 'timeout'); resolve({ success: false, code: 'timeout' }); }, 10000);
    u.socket.emit(ev, payload, (res) => {
      clearTimeout(t);
      record(op, performance.now() - t0);
      if (!res || res.success === false) err(op, (res && (res.code || res.error)) ? String(res.code || res.error).slice(0, 40) : 'fail');
      else count(`${op}:ok`);
      resolve(res || {});
    });
  });
}

async function http(u, method, p, body) {
  const t0 = performance.now();
  try {
    const r = await fetch(opt.url + p, {
      method, headers: { 'x-forwarded-for': u.ip, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
    });
    await r.arrayBuffer();
    record(`http ${p.split('?')[0]}`, performance.now() - t0);
    if (!r.ok) err(`http ${p}`, r.status);
    return r.status;
  } catch (e) {
    err(`http ${p}`, e.name === 'TimeoutError' ? 'timeout' : 'neterr');
    return 0;
  }
}

async function hubOpen(u) {
  await Promise.all([
    http(u, 'GET', `/version.json?t=${Date.now()}`),
    http(u, 'GET', '/api/announcement'),
    http(u, 'GET', '/api/event/current'),
    http(u, 'POST', '/api/analytics/heartbeat', { userId: u.userId, isPwa: false }),
  ]);
}

function connect(u) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const s = makeSocket(u);
    u.socket = s;
    const done = (ok, why) => { if (u._c) return; u._c = true; if (ok) record('connect', performance.now() - t0); else err('connect', why); resolve(ok); };
    u._c = false;
    s.once('connect', () => done(true));
    s.once('connect_error', (e) => done(false, String(e?.message || 'error').slice(0, 30)));
    s.on('disconnect', (reason) => { if (!u.stopping && !u.storming) count(`disconnect:${reason}`); });
    s.on('server:restarting', () => count('server:restarting'));
    wire(u, s);
  });
}

function wire(u, s) {
  if (u.role === 'quick' || u.role === 'bots') {
    s.on('g:matched', (m) => { u.seat = { code: m.code, playerId: m.playerId, token: m.token }; if (u.queuedAt) { record('quick wait', Date.now() - u.queuedAt); u.queuedAt = 0; } });
    s.on('g:room', (f) => onGameFrame(u, f));
    s.on('g:closed', () => { u.seat = null; if (!u.stopping) setTimeout(() => nextGame(u), rand(500, 2000)); });
  } else if (u.role === 'bingo') {
    s.on('room:update', (r) => onBingo(u, r));
  }
}

// ---- game rooms (gameRooms.js) ------------------------------------------------------------
async function nextGame(u) {
  if (u.stopping || !u.socket?.connected || u.busy) return;
  u.busy = true;
  try {
    if (u.role === 'quick') {
      u.gameId = QUICK_GAMES[u.i % QUICK_GAMES.length];
      u.queuedAt = Date.now();
      const r = await call(u, 'g:quick', { gameId: u.gameId, name: u.name, lang: 'en' });
      if (!r.success) { u.queuedAt = 0; setTimeout(() => nextGame(u), rand(2000, 5000)); }
    } else {
      u.gameId = BOT_GAMES[u.i % BOT_GAMES.length];
      const r = await call(u, 'g:create', { gameId: u.gameId, name: u.name });
      if (!r.success) { setTimeout(() => nextGame(u), rand(2000, 5000)); return; }
      u.seat = { code: r.code, playerId: r.playerId, token: r.token };
      await call(u, 'g:start', { fillBots: true });
    }
  } finally { u.busy = false; }
}

async function onGameFrame(u, f) {
  if (!f || u.stopping) return;
  u.lastFrame = f;
  if (f.status === 'finished') {
    if (u.finishedSeq === f.seq) return;
    u.finishedSeq = f.seq;
    count('games finished');
    await sleep(rand(800, 2500));
    if (u.role === 'bots') await call(u, 'g:rematch', {});
    else { await call(u, 'g:leave', {}); u.seat = null; nextGame(u); }
    return;
  }
  if (f.status !== 'playing' || !f.view || !Array.isArray(f.actors) || !f.actors.includes(f.you)) return;
  if (u.movingSeq === f.seq) return;
  u.movingSeq = f.seq;
  const bot = await botFor(f.gameId);
  await sleep(rand(opt.moveDelayMin, opt.moveDelayMax));
  if (u.lastFrame !== f) return; // the room moved on while "thinking"
  let out = null;
  try { out = bot.botMove(f.view, f.you, 'easy', Math.random); } catch { out = null; }
  if (!out || out.move === null || out.move === undefined) return;
  await call(u, 'g:move', { move: out.move, seq: f.seq }, 'g:move');
  if (Date.now() - (u.lastChat || 0) > opt.chatEvery && Math.random() < 0.3) {
    u.lastChat = Date.now();
    call(u, 'g:chat', Math.random() < 0.5 ? { kind: 'reaction', text: '👍' } : { kind: 'text', text: 'good move ' + u.i }, 'g:chat');
  }
}

// ---- Bingo (index.js) -----------------------------------------------------------------------
function shuffledCard() {
  const n = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = n.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [n[i], n[j]] = [n[j], n[i]]; }
  return [0, 1, 2, 3, 4].map((r) => n.slice(r * 5, r * 5 + 5));
}

async function bingoRound(u) {
  if (u.stopping || !u.socket?.connected || u.busy) return;
  u.busy = true;
  try {
    if (u.host) {
      const r = await call(u, 'room:create', { name: u.name }, 'room:create');
      if (!r.success) { setTimeout(() => bingoRound(u), rand(2000, 5000)); return; }
      u.seat = { roomId: r.roomId, playerId: r.playerId, token: r.token };
      u.partner.pendingRoom = r.roomId;
      bingoJoin(u.partner);
      await call(u, 'board:submit', { board: shuffledCard() });
    }
  } finally { u.busy = false; }
}

async function bingoJoin(u) {
  if (u.stopping || !u.socket?.connected || !u.pendingRoom) return;
  await sleep(rand(200, 1000));
  const r = await call(u, 'room:join', { name: u.name, roomId: u.pendingRoom }, 'room:join');
  if (!r.success) return;
  u.seat = { roomId: r.roomId, playerId: r.playerId, token: r.token };
  await call(u, 'board:submit', { board: shuffledCard() });
}

async function onBingo(u, r) {
  if (!r || u.stopping || !u.seat || r.id !== u.seat.roomId) return;
  u.lastRoom = r;
  const me = u.seat.playerId;
  if (r.status === 'filling' && u.host) {
    const seated = r.players.filter((p) => p.connected);
    if (seated.length >= 2 && seated.every((p) => p.ready) && u.startedFor !== r.currentGameIndex) {
      u.startedFor = r.currentGameIndex;
      await sleep(rand(300, 800));
      await call(u, 'game:start', {});
    }
    return;
  }
  if (r.status === 'finished') {
    if (u.finishedFor === r.currentGameIndex) return;
    u.finishedFor = r.currentGameIndex;
    count('bingo rounds finished');
    if (u.host) {
      await sleep(rand(1000, 2500));
      await call(u, 'room:leave', {});
      await call(u.partner, 'room:leave', {});
      u.seat = null; u.partner.seat = null;
      bingoRound(u);
    }
    return;
  }
  if (r.status !== 'playing') return;
  if (r.turnOrder[r.currentTurnIndex] !== me) return;
  const key = `${r.currentGameIndex}:${r.calledNumbers.length}`;
  if (u.calledKey === key) return;
  u.calledKey = key;
  await sleep(rand(opt.moveDelayMin, opt.moveDelayMax));
  if (u.lastRoom !== r) return;
  const left = [];
  for (let n = 1; n <= 25; n++) if (!r.calledNumbers.includes(n)) left.push(n);
  if (!left.length) return;
  await call(u, 'game:callNumber', { number: pick(left) }, 'game:callNumber');
  if (Date.now() - (u.lastChat || 0) > opt.chatEvery && Math.random() < 0.3) {
    u.lastChat = Date.now();
    call(u, 'chat:send', { kind: 'text', text: 'nice ' + u.i }, 'chat:send');
  }
}

// ---- lifecycle ----------------------------------------------------------------------------
async function startUser(u) {
  await hubOpen(u);
  const ok = await connect(u);
  if (!ok) { count('users never connected'); return; }
  count('users connected');
  if (u.role === 'quick' || u.role === 'bots') nextGame(u);
  else if (u.role === 'bingo' && u.host) bingoRound(u);
  else if (u.role === 'bingo' && u.pendingRoom && !u.seat) bingoJoin(u);
}

async function storm(users) {
  const n = Math.round(users.length * opt.storm);
  const victims = [...users].sort(() => Math.random() - 0.5).slice(0, n).filter((u) => u.socket?.connected);
  console.log(`[load] reconnect storm: dropping ${victims.length} sockets`);
  for (const u of victims) { u.storming = true; u.socket.disconnect(); }
  await sleep(200);
  await Promise.all(victims.map(async (u) => {
    const t0 = performance.now();
    u.socket.removeAllListeners();
    const ok = await connect(u);
    u.storming = false;
    if (!ok) { count('storm reconnect failed'); return; }
    let r = { success: true };
    if (u.seat?.code) r = await call(u, 'g:rejoin', { code: u.seat.code, playerId: u.seat.playerId, token: u.seat.token }, 'g:rejoin');
    else if (u.seat?.roomId) r = await call(u, 'room:rejoin', { roomId: u.seat.roomId, playerId: u.seat.playerId, token: u.seat.token }, 'room:rejoin');
    else if (u.role === 'quick' || u.role === 'bots') { nextGame(u); }
    if (r.success) record('storm resync', performance.now() - t0);
    else if (u.role === 'quick' || u.role === 'bots') { u.seat = null; nextGame(u); }
  }));
}

async function main() {
  if (opt.spawn) { console.log(`[load] starting server on ${opt.url}`); await startServer(); }
  await adminLogin();
  if (!adminToken && !opt.child) console.log('[load] no admin session: server-side samples off (use --spawn or --admin-password)');

  if (opt.procs > 1 && !opt.child) return runParent();
  const users = [];
  for (let i = opt.offset; i < opt.offset + opt.users; i++) {
    const slot = i % 20; // 9 quick, 3 bots, 4 bingo (2 pairs), 4 idle out of every 20
    const role = slot < 9 ? 'quick' : slot < 12 ? 'bots' : slot < 16 ? 'bingo' : 'idle';
    users.push({ i, role, name: `Load${i}`, userId: 'lt' + crypto.randomBytes(8).toString('hex'), ip: ipFor(i), host: role === 'bingo' && slot % 2 === 0 });
  }
  for (const [k, u] of users.entries()) if (u.role === 'bingo' && u.host && users[k + 1]) { u.partner = users[k + 1]; users[k + 1].partner = u; }

  const t0 = Date.now();
  await sampleHealth(t0);
  const sampler = setInterval(async () => {
    const s = await sampleHealth(t0);
    const lag = genLag.percentile(99) / 1e6;
    if (s) console.log(`[load] t=${s.t}s sockets=${s.sockets} rooms=${s.gameRooms}+${s.bingoRooms} cpu=${s.cpuPct}% rss=${s.rssMb}MB heap=${s.heapMb}MB lagP99=${s.lagP99Ms}ms botQ=${s.botQueued} | generator lag p99 ${lag.toFixed(0)}ms`);
  }, opt.sample * 1000);

  // ramp: spread user starts over --ramp seconds
  const starts = users.map((u, k) => sleep((k / users.length) * opt.ramp * 1000).then(() => startUser(u)));
  await Promise.all(starts);
  const rampDone = (Date.now() - t0) / 1000;
  console.log(`[load] ramp done in ${rampDone.toFixed(1)}s`);

  const half = Math.max(0, opt.duration * 500 - (Date.now() - t0));
  await sleep(half);
  if (opt.storm > 0) await storm(users);
  await sleep(Math.max(0, opt.duration * 1000 - (Date.now() - t0)));

  clearInterval(sampler);
  await sampleHealth(t0);
  for (const u of users) { u.stopping = true; try { u.socket?.disconnect(); } catch {} }
  await sleep(1500);
  const after = await sampleHealth(t0);
  if (opt.child) {
    fs.writeFileSync(opt.json, JSON.stringify({ raw: Object.fromEntries(lat), errors: Object.fromEntries(errs), counts: Object.fromEntries(counts), generatorLagP99Ms: Math.round(genLag.percentile(99) / 1e6) }));
    process.exit(0);
  }
  return report(t0, after);
}

// Several generator processes (--procs): one process of socket clients and client-side bots cannot
// keep up past a few hundred users, and its own lag would show up as server latency.
async function runParent() {
  const t0 = Date.now();
  await sampleHealth(t0);
  const sampler = setInterval(async () => {
    const s = await sampleHealth(t0);
    if (s) console.log(`[load] t=${s.t}s sockets=${s.sockets} rooms=${s.gameRooms}+${s.bingoRooms} cpu=${s.cpuPct}% rss=${s.rssMb}MB heap=${s.heapMb}MB lagP99=${s.lagP99Ms}ms botQ=${s.botQueued}`);
  }, opt.sample * 1000);
  const per = Math.ceil(opt.users / opt.procs / 20) * 20; // whole groups of 20 keep the role mix and Bingo pairs
  const kids = [];
  for (let k = 0, off = 0; off < opt.users; k++, off += per) {
    const n = Math.min(per, opt.users - off);
    const out = path.join(os.tmpdir(), `khelo-load-child-${process.pid}-${k}.json`);
    const args = [fileURLToPath(import.meta.url), '--child', '--url', opt.url, '--users', String(n), '--offset', String(off),
      '--duration', String(opt.duration), '--ramp', String(opt.ramp), '--storm', String(opt.storm), '--per-ip', String(opt.perIp), '--json', out];
    const c = spawn(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    kids.push({ out, done: new Promise((r) => c.once('exit', r)) });
  }
  await Promise.all(kids.map((k) => k.done));
  clearInterval(sampler);
  await sleep(1500);
  const after = await sampleHealth(t0);
  let genLagMax = 0;
  for (const k of kids) {
    try {
      const r = JSON.parse(fs.readFileSync(k.out, 'utf8'));
      for (const [op, a] of Object.entries(r.raw)) { if (!lat.has(op)) lat.set(op, []); lat.get(op).push(...a); }
      for (const [e, n] of Object.entries(r.errors)) errs.set(e, (errs.get(e) || 0) + n);
      for (const [c, n] of Object.entries(r.counts)) counts.set(c, (counts.get(c) || 0) + n);
      genLagMax = Math.max(genLagMax, r.generatorLagP99Ms || 0);
      fs.rmSync(k.out, { force: true });
    } catch (e) { console.log('[load] a generator process left no result:', e.message); }
  }
  return report(t0, after, genLagMax);
}

async function report(t0, after, genLagOverride = null) {
  // ---- report ----
  const ops = [...lat.keys()].sort();
  const table = ops.map((op) => {
    const a = lat.get(op);
    return { op, n: a.length, p50: pct(a, 50), p95: pct(a, 95), p99: pct(a, 99), max: Math.round(Math.max(...a)) };
  });
  const errors = Object.fromEntries([...errs.entries()].sort((a, b) => b[1] - a[1]));
  const srv = samples.filter((s) => s.t > 0);
  const maxOf = (k) => srv.reduce((m, s) => (s[k] !== null && s[k] !== undefined && s[k] > m ? s[k] : m), 0);
  const avgOf = (k) => { const v = srv.map((s) => s[k]).filter((x) => typeof x === 'number'); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
  const summary = {
    label: opt.label, users: opt.users, durationSec: opt.duration, perIp: opt.perIp, storm: opt.storm,
    at: new Date().toISOString(), node: process.version, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model,
    server: {
      peakSockets: maxOf('sockets'), peakGameRooms: maxOf('gameRooms'), peakBingoRooms: maxOf('bingoRooms'),
      cpuAvgPct: avgOf('cpuPct'), cpuMaxPct: maxOf('cpuPct'),
      rssStartMb: samples[0]?.rssMb, rssMaxMb: maxOf('rssMb'), heapStartMb: samples[0]?.heapMb, heapMaxMb: maxOf('heapMb'),
      heapAfterMb: after?.heapMb ?? null, rssAfterMb: after?.rssMb ?? null,
      lagP99MaxMs: maxOf('lagP99Ms'), lagMaxMs: maxOf('lagMaxMs'), botQueuedMax: maxOf('botQueued'),
      botJobs: after?.botJobs ?? null, botFallbacks: after?.botFallbacks ?? null, botTimeouts: after?.botTimeouts ?? null,
    },
    generatorLagP99Ms: genLagOverride ?? Math.round(genLag.percentile(99) / 1e6), procs: opt.procs,
    counts: Object.fromEntries(counts), latency: table, errors, samples,
  };
  console.log('\n=== latency (ms) ===');
  console.table(table);
  console.log('=== errors ===');
  console.log(errors);
  console.log('=== counts ===');
  console.log(Object.fromEntries(counts));
  console.log('=== server ===');
  console.log(summary.server, `generator lag p99 ${summary.generatorLagP99Ms} ms`);
  if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(summary, null, 2));
  if (child) {
    try {
      const st = fs.statSync(logFile);
      summary.serverLogBytes = st.size;
      console.log(`[load] server wrote ${(st.size / 1024).toFixed(0)} KB of log lines (${(st.size / opt.duration / 1024).toFixed(1)} KB/s)`);
      if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(summary, null, 2));
      if (opt.keepLog) fs.copyFileSync(logFile, opt.keepLog);
    } catch {}
    const crashed = /\[CRITICAL\]/.test(child.log);
    if (crashed) console.log('[load] server logged CRITICAL errors:\n' + child.log.split('\n').filter((l) => /CRITICAL/.test(l)).slice(0, 10).join('\n'));
  }
  await stopServer();
  process.exit(0);
}

process.on('SIGINT', async () => { await stopServer(); process.exit(130); });
main().catch(async (e) => { console.error(e); await stopServer(); process.exit(1); });
