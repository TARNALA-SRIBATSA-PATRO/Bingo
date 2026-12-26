// Offline bot games: bots think here, off the main thread, so a deep search (chess, checkers,
// reversi, dots...) never stalls a tap or an animation. Same bot modules the server uses.
// Messages are handled strictly in order, so a bot that remembers between turns (botObserve)
// sees every observation before its next move.
const bots = import.meta.glob(['../../../games/*/bot.js', '!../../../games/*/server/**']);
const loaded = new Map();

function rng() {
  try {
    const a = new Uint32Array(2);
    crypto.getRandomValues(a);
    return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53;
  } catch {
    return Math.random();
  }
}

function load(gameId) {
  const key = `../../../games/${gameId}/bot.js`;
  if (!bots[key]) return Promise.reject(new Error(`no bot for ${gameId}`));
  if (!loaded.has(gameId)) loaded.set(gameId, bots[key]());
  return loaded.get(gameId);
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const msg = e.data || {};
  queue = queue.then(async () => {
    let mod;
    try {
      mod = await load(msg.gameId);
    } catch (err) {
      loaded.delete(msg.gameId);
      if (msg.id) self.postMessage({ id: msg.id, ok: false, load: true, error: String(err?.message || err) });
      return;
    }
    try {
      if (msg.type === 'move') {
        const t0 = performance.now();
        const out = mod.botMove(msg.view, msg.botId, msg.difficulty, rng);
        self.postMessage({ id: msg.id, ok: true, out, ms: performance.now() - t0 });
      } else if (msg.type === 'observe') {
        if (typeof mod.botObserve === 'function') mod.botObserve(msg.view, msg.botId);
      } else if (msg.type === 'forget') {
        if (typeof mod.botForget === 'function') mod.botForget(msg.botId);
      } else if (msg.type === 'load') {
        self.postMessage({ id: msg.id, ok: true });
      }
    } catch (err) {
      if (msg.id) self.postMessage({ id: msg.id, ok: false, error: String(err?.stack || err?.message || err) });
    }
  });
};
