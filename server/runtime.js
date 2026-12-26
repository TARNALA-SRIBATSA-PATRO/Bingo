// Runtime guards for one server process: how busy it is, who may connect, how fast an address may
// call the HTTP API, structured logs, and a clean stop on SIGTERM. See docs/SCALING.md.
//
//   const monitor = createRuntimeMonitor();          monitor.snapshot() -> { cpuPct, lagP99Ms, ... }
//   const guard = createConnectionGuard({ monitor }); new Server(http, { allowRequest: guard.allowRequest })
//   guard.track(io)                                  counts sockets per address
//   app.use('/api', createHttpLimiter({ ... }))      per-address request budget, 429 when spent
//   installGracefulShutdown({ ... })                 SIGTERM/SIGINT: refuse new, flush, close, exit
//
// Every limit has an env override:
//   KHELO_MAX_SOCKETS            sockets this process accepts in all            (default 3000)
//   KHELO_MAX_SOCKETS_PER_IP     sockets from one address (carrier NAT shares) (default 200)
//   KHELO_SHED_LAG_MS            event-loop delay p99 above which new sockets are refused while it
//                                lasts, so the players already in games stay smooth (default 1000)
//   KHELO_API_PER_MIN            public /api requests per address per minute    (default 600)
//   KHELO_SHUTDOWN_GRACE_MS      longest a SIGTERM stop may take                (default 8000)
//   LOG_FORMAT=json              console output as one JSON object per line (level, time, msg)
//   LOG_LEVEL=debug|info|warn|error  drop console output below this level      (default info)
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { addressFrom } from './clientIp.js';

const envNum = (name, fallback) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback);
const round1 = (x) => Math.round(x * 10) / 10;

// ---- load -------------------------------------------------------------------------------------
// CPU share of one core used by this process and event-loop delay percentiles, over the last
// window (intervalMs). Cheap: one histogram and a timer.
export function createRuntimeMonitor({ intervalMs = 5000, shedLagMs = envNum('KHELO_SHED_LAG_MS', 1000) } = {}) {
  const h = monitorEventLoopDelay({ resolution: 20 });
  h.enable();
  let lastCpu = process.cpuUsage();
  let lastAt = process.hrtime.bigint();
  let snap = { cpuPct: 0, lagP50Ms: 0, lagP99Ms: 0, lagMaxMs: 0, overloaded: false, windowSec: intervalMs / 1000 };
  const tick = () => {
    const now = process.hrtime.bigint();
    const cpu = process.cpuUsage(lastCpu);
    const wallUs = Number(now - lastAt) / 1000;
    lastCpu = process.cpuUsage();
    lastAt = now;
    const lagP99Ms = round1(h.percentile(99) / 1e6);
    snap = {
      cpuPct: wallUs > 0 ? Math.round(((cpu.user + cpu.system) / wallUs) * 100) : 0,
      lagP50Ms: round1(h.percentile(50) / 1e6),
      lagP99Ms,
      lagMaxMs: round1(h.max / 1e6),
      overloaded: lagP99Ms > shedLagMs,
      windowSec: intervalMs / 1000,
    };
    h.reset();
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return {
    snapshot: () => ({ ...snap }),
    overloaded: () => snap.overloaded,
    stop: () => { clearInterval(timer); h.disable(); },
    _tick: tick,
  };
}

// ---- sockets ----------------------------------------------------------------------------------
// engine.io allowRequest: runs on the handshake, before a socket exists. A refused handshake is a
// plain connection failure to socket.io-client, so the client retries by itself with backoff and
// jitter (a middleware refusal would not be retried). Refused while: draining for a restart, at
// the process cap, the address at its cap, or the event loop overloaded.
export function createConnectionGuard({
  monitor = null,
  maxSockets = envNum('KHELO_MAX_SOCKETS', 3000),
  maxPerIp = envNum('KHELO_MAX_SOCKETS_PER_IP', 200),
  onRefuse = () => {},
} = {}) {
  const perIp = new Map();
  let total = 0;
  let draining = false;
  const refused = { draining: 0, full: 0, ip: 0, overloaded: 0 };

  function refuse(kind, cb) {
    refused[kind] += 1;
    onRefuse(kind);
    cb(kind === 'draining' ? 'server restarting' : 'server busy', false);
  }

  function allowRequest(req, cb) {
    if (draining) return refuse('draining', cb);
    if (total >= maxSockets) return refuse('full', cb);
    const ip = addressFrom(req?.socket?.remoteAddress, req?.headers?.['x-forwarded-for']);
    if ((perIp.get(ip) || 0) >= maxPerIp) return refuse('ip', cb);
    if (monitor && monitor.overloaded()) return refuse('overloaded', cb);
    cb(null, true);
  }

  // Counts connected sockets per address (the same address rule as clientIp.socketIp).
  function track(io, ipOf) {
    io.on('connection', (socket) => {
      const ip = ipOf(socket);
      total += 1;
      perIp.set(ip, (perIp.get(ip) || 0) + 1);
      socket.once('disconnect', () => {
        total = Math.max(0, total - 1);
        const n = (perIp.get(ip) || 1) - 1;
        if (n <= 0) perIp.delete(ip); else perIp.set(ip, n);
      });
    });
  }

  return {
    allowRequest,
    track,
    drain: () => { draining = true; },
    draining: () => draining,
    stats: () => ({ sockets: total, addresses: perIp.size, maxSockets, maxPerIp, refused: { ...refused } }),
  };
}

// ---- HTTP -------------------------------------------------------------------------------------
// Fixed one-minute window per address. Answers 429 with Retry-After when the budget is spent. The
// table is cleared each window, so it never holds more than one minute of addresses.
export function createHttpLimiter({
  perMinute = envNum('KHELO_API_PER_MIN', 600),
  ipOf = (req) => String(req.ip || 'unknown'),
  skip = () => false,
  onLimit = () => {},
} = {}) {
  let hits = new Map();
  let windowStart = Date.now();
  return function httpLimiter(req, res, next) {
    if (skip(req)) return next();
    const now = Date.now();
    if (now - windowStart >= 60000) { hits = new Map(); windowStart = now; }
    const ip = ipOf(req);
    const n = (hits.get(ip) || 0) + 1;
    hits.set(ip, n);
    if (n > perMinute) {
      onLimit(req);
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((windowStart + 60000 - now) / 1000))));
      return res.status(429).json({ success: false, error: 'Too many requests. Try again in a minute.' });
    }
    next();
  };
}

// ---- logs -------------------------------------------------------------------------------------
// One switch for every module's console output: a level filter and, with LOG_FORMAT=json, one JSON
// object per line ({ t, level, msg }) for log search on the host. Plain text stays the default.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
export function installConsoleLogging({ format = process.env.LOG_FORMAT, level = process.env.LOG_LEVEL } = {}) {
  const min = LEVELS[String(level || 'info').toLowerCase()] ?? LEVELS.info;
  const json = String(format || '').toLowerCase() === 'json';
  if (!json && min <= LEVELS.info) return false; // nothing to change
  const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  const text = (args) => args.map((a) => (a instanceof Error ? (a.stack || a.message) : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ');
  const wrap = (name, lvl, out) => (...args) => {
    if (LEVELS[lvl] < min) return;
    if (!json) return out(...args);
    out(JSON.stringify({ t: new Date().toISOString(), level: lvl, msg: text(args) }));
  };
  console.debug = wrap('debug', 'debug', orig.log);
  console.log = wrap('log', 'info', orig.log);
  console.info = wrap('info', 'info', orig.log);
  console.warn = wrap('warn', 'warn', orig.error);
  console.error = wrap('error', 'error', orig.error);
  return true;
}

// ---- stop -------------------------------------------------------------------------------------
// SIGTERM (a Render deploy or restart) and SIGINT: stop taking sockets, tell connected clients the
// server is restarting (they reconnect by themselves, to the new instance), write every pending
// snapshot, close sockets and the HTTP server, stop workers, exit 0. Anything that hangs is cut off
// after graceMs. flush runs first and synchronously, so data is safe even if the rest is cut off.
export function installGracefulShutdown({
  io, httpServer, guard, flush = () => {}, closers = [], graceMs = envNum('KHELO_SHUTDOWN_GRACE_MS', 8000),
  signals = ['SIGTERM', 'SIGINT'], exit = (code) => process.exit(code), log = (m) => console.log(m),
}) {
  let stopping = false;
  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    const hard = setTimeout(() => { log(`[shutdown] grace ${graceMs} ms over; exiting now`); exit(0); }, graceMs);
    hard.unref?.();
    log(`[shutdown] ${signal}: refusing new sockets, saving state, closing`);
    try { guard?.drain(); } catch {}
    try { io?.emit('server:restarting', { retryInMs: 1500 }); } catch {}
    try { flush(); } catch (err) { console.error('[shutdown] flush failed:', err); }
    // Closing the engine ends every transport ("transport close" on the client, which reconnects).
    // io.close also closes httpServer, whose callback waits for open HTTP connections: idle
    // keep-alive ones are closed now, busy ones get up to 2 s.
    const closed = new Promise((resolve) => { try { io ? io.close(() => resolve()) : resolve(); } catch { resolve(); } });
    try { httpServer?.closeIdleConnections?.(); } catch {}
    await Promise.race([closed, new Promise((r) => setTimeout(r, 2000).unref?.())]);
    try { httpServer?.closeAllConnections?.(); } catch {}
    for (const close of closers) { try { await close(); } catch {} }
    clearTimeout(hard);
    log('[shutdown] done');
    exit(0);
  }
  for (const s of signals) process.once(s, () => { shutdown(s); });
  return { shutdown, stopping: () => stopping };
}
