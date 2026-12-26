// Bot worker pool: every server-side bot computation (botMove, and botObserve / botForget for
// bots that remember) runs in worker threads (server/botWorker.js), so a hard chess or connect4
// search never stalls the main event loop that serves every room and Bingo.
//
//   const pool = createBotPool({ workerIds: new Set(GAME_IDS) });
//   pool.move(game, view, botId, difficulty) -> Promise<{ out } | { error }>   never rejects
//   pool.observe(game, view, botId); pool.forget(game, botId)                  fire and forget
//   pool.close() -> Promise
//
// - Size: max(1, min(4, availableParallelism - 1)) workers, started on first use.
// - Every call for one botId goes to the same worker (hash of the id), in the order made, so a
//   bot's memory (botObserve) is always up to date when its botMove runs there.
// - One move job in flight per worker, and the timeout starts when the worker begins botMove, so
//   it counts the job's own compute only (not the queue, nor loading the game the first time). A job over
//   the timeout, a worker that dies or a full queue falls back to an easy move computed here on
//   the main thread (cheap for every game); a stuck worker is terminated and started again.
// - Games not in workerIds (a test's fake game) and KHELO_BOT_POOL=off run on the main thread, as
//   does everything if worker_threads is unavailable or workers keep crashing.
import os from 'node:os';
import crypto from 'node:crypto';

const envNum = (name, fallback) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback);
const defaultRng = () => crypto.randomInt(0, 2 ** 48 - 1) / 2 ** 48;

export function defaultPoolSize(memLimit = typeof process.constrainedMemory === 'function' ? process.constrainedMemory() : 0) {
  const cpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : (os.cpus()?.length || 1);
  const byCpu = Math.max(1, Math.min(4, cpus - 1));
  // A container's CPU count is the host's, but its memory limit is real (Render free: 512 MB).
  // Each worker holds its own copy of the game modules (tens of MB), so small plans get fewer.
  // docs/SCALING.md. KHELO_BOT_POOL_SIZE overrides.
  const GB = 1024 ** 3;
  if (memLimit > 0 && memLimit <= GB) return 1;
  if (memLimit > 0 && memLimit <= 2 * GB) return Math.min(2, byCpu);
  return byCpu;
}

// FNV-1a: stable, cheap, spreads short ids well.
export function hashId(id) {
  let h = 0x811c9dc5;
  const s = String(id);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

let WorkerCtor = null;
try { ({ Worker: WorkerCtor } = await import('node:worker_threads')); } catch { WorkerCtor = null; }

export function createBotPool({
  size = envNum('KHELO_BOT_POOL_SIZE', defaultPoolSize()),
  timeoutMs = envNum('KHELO_BOT_TIMEOUT_MS', 2000),
  loadTimeoutMs = 15000, // first job of a game in a worker: module import and prepare()
  maxQueue = 64,
  workerIds = new Set(),
  inProcess = process.env.KHELO_BOT_POOL === 'off',
  rng = defaultRng,
  warn = (m) => console.warn(m),
  workerUrl = new URL('./botWorker.js', import.meta.url),
} = {}) {
  let degraded = inProcess || !WorkerCtor;
  let closed = false;
  let jobSeq = 0;
  const crashTimes = [];
  const stats = { jobs: 0, inline: 0, timeouts: 0, crashes: 0, fallbacks: 0, busy: 0 };
  const slots = Array.from({ length: Math.max(1, Math.floor(size)) }, (_, i) => ({ i, worker: null, queue: [], inflight: null, queuedMoves: 0 }));

  const useWorker = (game) => !degraded && !closed && workerIds.has(game?.id);
  const slotOf = (botId) => slots[hashId(botId) % slots.length];

  function inline(game, view, botId, difficulty) {
    stats.inline++;
    try { return { out: game.botMove(view, botId, difficulty, rng) ?? null }; } catch (err) { return { error: err instanceof Error ? err : new Error(String(err)) }; }
  }

  // Cheap legal move on the main thread when the worker could not answer.
  function fallback(task, reason) {
    stats.fallbacks++;
    warn(`[bots] ${task.game.id} ${reason}; easy move on the main thread`);
    return inline(task.game, task.view, task.botId, 'easy');
  }

  function spawn(slot) {
    const w = new WorkerCtor(workerUrl, { resourceLimits: { maxOldGenerationSizeMb: 192 } });
    w.unref();
    w.on('message', (msg) => onMessage(slot, w, msg));
    w.on('error', (err) => warn(`[bots] worker ${slot.i} error: ${err?.message || err}`));
    w.on('exit', (code) => onExit(slot, w, code));
    slot.worker = w;
    return w;
  }

  function kill(slot) {
    const w = slot.worker;
    slot.worker = null;
    if (w) w.terminate().catch(() => {});
  }

  function settle(slot, value) {
    const t = slot.inflight;
    if (!t) return;
    clearTimeout(t.timer);
    slot.inflight = null;
    t.resolve(value);
  }

  function onMessage(slot, w, msg) {
    if (slot.worker !== w || !msg) return;
    const t = slot.inflight;
    if (!t || t.job !== msg.job) return;
    if (msg.type === 'start') {
      clearTimeout(t.timer);
      t.timer = setTimeout(() => onTimeout(slot, t, timeoutMs), timeoutMs);
      return;
    }
    if (msg.type !== 'move') return;
    // A throw in the worker (or a game that failed to load there) gets one easy try here; if that
    // throws too the engine ends the room with game-error, as before.
    settle(slot, msg.error !== undefined ? fallback(t, `failed in a worker: ${String(msg.error).split('\n')[0]}`) : { out: msg.out ?? null });
    pump(slot);
  }

  function onExit(slot, w, code) {
    if (slot.worker !== w) return; // terminated on purpose
    slot.worker = null;
    stats.crashes++;
    warn(`[bots] worker ${slot.i} exited (code ${code}); restarting`);
    const now = Date.now();
    crashTimes.push(now);
    while (crashTimes.length && now - crashTimes[0] > 60000) crashTimes.shift();
    if (slot.inflight) { const t = slot.inflight; settle(slot, fallback(t, 'worker crashed')); }
    if (crashTimes.length > 10) {
      warn('[bots] workers keep crashing; running bots on the main thread from now on');
      degrade();
      return;
    }
    pump(slot);
  }

  function onTimeout(slot, t, ms) {
    if (slot.inflight !== t) return;
    stats.timeouts++;
    settle(slot, fallback(t, `move took over ${ms} ms`));
    kill(slot); // it may still be computing; start a fresh one for the queue
    pump(slot);
  }

  function post(slot, msg) {
    try { slot.worker.postMessage(msg); return true; } catch (err) { warn(`[bots] could not send to worker: ${err?.message || err}`); return false; }
  }

  function pump(slot) {
    if (closed || degraded) return;
    while (slot.queue.length && !slot.inflight) {
      if (!slot.worker) {
        try { spawn(slot); } catch (err) { warn(`[bots] cannot start a worker (${err?.message || err})`); degrade(); return; }
      }
      const t = slot.queue.shift();
      if (t.type !== 'move') { post(slot, t.msg); continue; }
      slot.queuedMoves--;
      slot.inflight = t;
      // Until the worker says the game is loaded, allow for the import; then timeoutMs of compute.
      t.timer = setTimeout(() => onTimeout(slot, t, loadTimeoutMs + timeoutMs), loadTimeoutMs + timeoutMs);
      if (!post(slot, t.msg)) settle(slot, fallback(t, 'view not sendable'));
    }
  }

  // Everything still waiting runs on the main thread (moves) or is dropped (memory updates).
  function degrade() {
    degraded = true;
    for (const slot of slots) {
      if (slot.inflight) { const t = slot.inflight; settle(slot, inline(t.game, t.view, t.botId, t.difficulty)); }
      for (const t of slot.queue) if (t.type === 'move') t.resolve(inline(t.game, t.view, t.botId, t.difficulty));
      slot.queue = [];
      slot.queuedMoves = 0;
      kill(slot);
    }
  }

  function move(game, view, botId, difficulty) {
    stats.jobs++;
    if (!useWorker(game)) return Promise.resolve(inline(game, view, botId, difficulty));
    const slot = slotOf(botId);
    return new Promise((resolve) => {
      const task = { type: 'move', game, view, botId, difficulty, resolve, timer: null, job: ++jobSeq };
      if (slot.queuedMoves >= maxQueue) { stats.busy++; resolve(fallback(task, 'bot queue full')); return; }
      task.msg = { type: 'move', job: task.job, gameId: game.id, view, botId, difficulty };
      slot.queue.push(task);
      slot.queuedMoves++;
      pump(slot);
    });
  }

  function memory(type, game, view, botId) {
    const fn = type === 'observe' ? game?.botObserve : game?.botForget;
    if (typeof fn !== 'function') return;
    if (!useWorker(game)) {
      try { type === 'observe' ? fn(view, botId) : fn(botId); } catch (err) { warn(`[games] ${game.id} bot${type === 'observe' ? 'Observe' : 'Forget'} failed: ${err?.message || err}`); }
      return;
    }
    const slot = slotOf(botId);
    slot.queue.push({ type, msg: type === 'observe' ? { type, gameId: game.id, view, botId } : { type, gameId: game.id, botId } });
    pump(slot);
  }

  return {
    move,
    observe: (game, view, botId) => memory('observe', game, view, botId),
    forget: (game, botId) => memory('forget', game, null, botId),
    stats: () => ({ ...stats, size: slots.length, mode: degraded ? 'main-thread' : 'workers', live: slots.filter(s => s.worker).length, queued: slots.reduce((n, s) => n + s.queuedMoves, 0) }),
    // Tests: which worker a bot lands on, and raw messages to a worker.
    slotIndex: (botId) => slotOf(botId).i,
    _send(botId, msg) { const s = slotOf(botId); if (!s.worker) spawn(s); s.worker.postMessage(msg); },
    async close() {
      closed = true;
      const waits = [];
      for (const slot of slots) {
        if (slot.inflight) settle(slot, { out: null });
        for (const t of slot.queue) if (t.type === 'move') t.resolve({ out: null });
        slot.queue = [];
        slot.queuedMoves = 0;
        const w = slot.worker;
        slot.worker = null;
        if (w) waits.push(w.terminate().catch(() => {}));
      }
      await Promise.all(waits);
    },
  };
}
