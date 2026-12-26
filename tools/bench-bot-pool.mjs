// Event-loop lag while N hard chess bot-vs-bot games run at once, the way server/gameRooms.js
// plays bots (compute, then wait out thinkMs minus the compute time, then apply).
//   node tools/bench-bot-pool.mjs main   bots on the main thread (the old engine)
//   node tools/bench-bot-pool.mjs pool   bots in server/botPool.js workers
// Options: --games 8 --seconds 20 --game chess --difficulty hard
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import crypto from 'node:crypto';
import { loadGames, GAME_IDS } from '../games/registry.js';
import { createBotPool } from '../server/botPool.js';

const args = process.argv.slice(2);
const mode = args[0] === 'pool' ? 'pool' : 'main';
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const N = Number(opt('games', 8));
const SECONDS = Number(opt('seconds', 20));
const GAME = opt('game', 'chess');
const DIFF = opt('difficulty', 'hard');
const rng = () => crypto.randomInt(0, 2 ** 48 - 1) / 2 ** 48;

const games = await loadGames({ warn: () => {} });
const game = games.get(GAME);
const pool = createBotPool({ workerIds: new Set(GAME_IDS), inProcess: mode === 'main', warn: () => {} });
const ctx = () => ({ rng, now: Date.now() });
let moves = 0, games_done = 0, computeMs = 0, maxCompute = 0;
let running = true;

async function playOne(k) {
  while (running) {
    const ids = [`b${k}a${games_done}`, `b${k}b${games_done}`];
    let state = game.rules.setup({ players: ids, options: {}, rng, now: Date.now() });
    while (running && !game.rules.result(state)) {
      const actor = game.rules.actors(state)[0];
      if (!actor) break;
      const view = game.rules.view(state, actor);
      const t0 = performance.now();
      const r = await pool.move(game, view, actor, DIFF);
      const took = performance.now() - t0;
      computeMs += took; maxCompute = Math.max(maxCompute, took);
      if (r.error || !r.out?.move) break;
      const think = Math.min(6000, Math.max(150, Number(r.out.thinkMs) || 800));
      await new Promise(res => setTimeout(res, Math.max(0, think - took)));
      if (game.rules.validate(state, actor, r.out.move)) break;
      state = game.rules.apply(state, actor, r.out.move, ctx());
      moves++;
    }
    games_done++;
  }
}

const h = monitorEventLoopDelay({ resolution: 10 });
// Warm up module loading so start-up is not counted.
await pool.move(game, game.rules.view(game.rules.setup({ players: ['w1', 'w2'], options: {}, rng, now: Date.now() }), 'w1'), 'w1', DIFF);
h.enable();
const players = Array.from({ length: N }, (_, k) => playOne(k));
await new Promise(res => setTimeout(res, SECONDS * 1000));
running = false;
h.disable();
const ms = (v) => Math.round(v / 1e5) / 10;
console.log(JSON.stringify({
  mode, game: GAME, difficulty: DIFF, games: N, seconds: SECONDS, poolSize: pool.stats().size,
  moves, avgMoveLatencyMs: Math.round(computeMs / Math.max(1, moves)), maxMoveLatencyMs: Math.round(maxCompute),
  loopDelayMs: { mean: ms(h.mean), p50: ms(h.percentile(50)), p99: ms(h.percentile(99)), max: ms(h.max) },
}));
await Promise.race([Promise.all(players), new Promise(r => setTimeout(r, 8000))]);
await pool.close();
process.exit(0);
