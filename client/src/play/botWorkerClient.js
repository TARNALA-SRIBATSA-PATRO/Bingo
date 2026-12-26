// Talks to botWorker.js. One worker for the whole app, made on first use. Returns null when this
// browser cannot run module workers (or the worker failed), and the local engine then runs the
// bot on the main thread as before.
let worker = null;
let broken = false;
let nextId = 1;
const pending = new Map();

function failAll(reason) {
  for (const { reject } of pending.values()) reject(Object.assign(new Error(reason), { load: true }));
  pending.clear();
}

function get() {
  if (broken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./botWorker.js', import.meta.url), { type: 'module', name: 'bots' });
  } catch {
    broken = true;
    return null;
  }
  worker.onmessage = (e) => {
    const { id, ok, out, error, load } = e.data || {};
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (ok) p.resolve(out);
    else p.reject(Object.assign(new Error(error || 'bot failed'), { load: Boolean(load) }));
  };
  worker.onerror = (e) => {
    e?.preventDefault?.();
    broken = true;
    try { worker.terminate(); } catch {}
    worker = null;
    failAll('bot worker failed');
  };
  return worker;
}

function ask(msg) {
  const w = get();
  if (!w) return Promise.reject(Object.assign(new Error('no worker'), { load: true }));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try { w.postMessage({ ...msg, id }); } catch (err) { pending.delete(id); reject(Object.assign(err, { load: true })); }
  });
}

function tell(msg) {
  const w = get();
  if (w) { try { w.postMessage(msg); } catch {} }
}

export function workerBots(gameId) {
  if (!get()) return null;
  return {
    move: (view, botId, difficulty) => ask({ type: 'move', gameId, view, botId, difficulty }),
    observe: (view, botId) => tell({ type: 'observe', gameId, view, botId }),
    forget: (botId) => tell({ type: 'forget', gameId, botId }),
    // Warm the worker's copy of the bot so the first move does not wait for a download.
    warm: () => ask({ type: 'load', gameId }).catch(() => {})
  };
}
