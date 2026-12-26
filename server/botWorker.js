// Worker thread for server/botPool.js: runs game bots (botMove, botObserve, botForget) off the
// main event loop. Loads each game lazily, the same way games/registry.js does for the server
// (games/<id>/server/bot.js when a game has one, its rules' prepare() first so word lists and
// dictionaries are in memory), and answers one message per move job, in order.
//
// Messages in:  { type: 'move', job, gameId, view, botId, difficulty }
//               { type: 'observe', gameId, view, botId }
//               { type: 'forget', gameId, botId }
//               { type: 'crash' }   tests only (KHELO_BOT_POOL_TEST=1)
//               { type: 'spin', ms } tests only: the next botMove blocks this worker for ms
// Messages out: { type: 'start', job } once the game is loaded and botMove begins, then
//               { type: 'move', job, out } | { type: 'move', job, error }
import crypto from 'node:crypto';
import { parentPort } from 'node:worker_threads';
import { GAMES } from '../games/registry.js';

const rng = () => crypto.randomInt(0, 2 ** 48 - 1) / 2 ** 48;
const bots = new Map(); // gameId -> Promise<bot module>

function botOf(gameId) {
  let p = bots.get(gameId);
  if (!p) {
    const entry = GAMES[gameId];
    if (!entry) return Promise.reject(new Error(`unknown game ${gameId}`));
    p = (async () => {
      const mod = await entry.rules();
      const rules = mod.default;
      const prepare = typeof rules?.prepare === 'function' ? rules.prepare : typeof mod.prepare === 'function' ? mod.prepare : null;
      if (prepare) await prepare();
      const bot = await entry.bot();
      if (typeof bot.botMove !== 'function') throw new Error(`${gameId} has no botMove`);
      return bot;
    })();
    p.catch(() => bots.delete(gameId)); // a failed load is retried on the next job
    bots.set(gameId, p);
  }
  return p;
}

// Jobs run strictly one after another so a botObserve sent before a move is always seen by it.
let chain = Promise.resolve();
const testing = process.env.KHELO_BOT_POOL_TEST === '1';
let spinNext = 0;

parentPort.on('message', (msg) => {
  chain = chain.then(() => handle(msg)).catch(() => {});
});

async function handle(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (testing && msg.type === 'crash') process.exit(3);
  if (testing && msg.type === 'spin') { spinNext = Number(msg.ms) || 0; return; }
  if (msg.type === 'move') {
    try {
      const bot = await botOf(msg.gameId);
      parentPort.postMessage({ type: 'start', job: msg.job }); // loaded; the compute timeout starts now
      if (spinNext) { const end = Date.now() + spinNext; spinNext = 0; while (Date.now() < end) { /* busy */ } }
      const out = bot.botMove(msg.view, msg.botId, msg.difficulty, rng);
      parentPort.postMessage({ type: 'move', job: msg.job, out: out ?? null });
    } catch (err) {
      parentPort.postMessage({ type: 'move', job: msg.job, error: String(err?.stack || err?.message || err) });
    }
    return;
  }
  if (msg.type === 'observe' || msg.type === 'forget') {
    try {
      const bot = await botOf(msg.gameId);
      if (msg.type === 'observe' && typeof bot.botObserve === 'function') bot.botObserve(msg.view, msg.botId);
      if (msg.type === 'forget' && typeof bot.botForget === 'function') bot.botForget(msg.botId);
    } catch (err) {
      console.warn(`[bots] ${msg.gameId} ${msg.type} failed in worker:`, err?.message || err);
    }
  }
}
