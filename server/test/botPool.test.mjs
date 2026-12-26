// server/botPool.js: bot moves in worker threads, timeouts, crash restart, per-bot routing.
process.env.KHELO_BOT_POOL_TEST = '1'; // lets the test send 'spin' / 'crash' to a worker
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadGames, GAME_IDS } from '../../games/registry.js';
import { createBotPool, hashId } from '../botPool.js';

const rng = () => crypto.randomInt(0, 2 ** 48 - 1) / 2 ** 48;
const games = await loadGames({ warn: () => {} });
const workerIds = new Set(GAME_IDS);
const pools = [];
const makePool = (o = {}) => { const p = createBotPool({ workerIds, warn: () => {}, ...o }); pools.push(p); return p; };
after(async () => { await Promise.all(pools.map(p => p.close())); });

function firstTurn(gameId, n) {
  const game = games.get(gameId);
  const ids = Array.from({ length: n ?? game.minPlayers }, (_, i) => `p${gameId}${i}${crypto.randomBytes(3).toString('hex')}`);
  const state = game.rules.setup({ players: ids, options: {}, rng, now: Date.now() });
  const actor = game.rules.actors(state)[0];
  return { game, state, actor, view: game.rules.view(state, actor) };
}

test('worker pool returns legal moves for many games', async () => {
  const pool = makePool({ size: 2 });
  const list = ['chess', 'connect4', 'tictactoe', 'carrom', 'callbreak', 'checkers', 'reversi', 'wordchain', 'hangman', 'quiz', 'memory', 'ludo', 'gomoku', 'mancala'];
  for (const id of list) {
    const { game, state, actor, view } = firstTurn(id);
    const r = await pool.move(game, view, actor, 'hard');
    assert.equal(r.error, undefined, `${id}: ${r.error}`);
    assert.ok(r.out && r.out.move !== undefined && r.out.move !== null, `${id}: no move`);
    assert.equal(game.rules.validate(state, actor, r.out.move), null, `${id}: illegal ${JSON.stringify(r.out.move)}`);
  }
  const s = pool.stats();
  assert.equal(s.mode, 'workers');
  assert.equal(s.inline, 0, 'every move came from a worker');
  assert.equal(s.fallbacks, 0);
});

test('a move over the timeout falls back to an easy main-thread move and the worker restarts', async () => {
  const pool = makePool({ size: 1, timeoutMs: 300 });
  const { game, state, actor, view } = firstTurn('chess');
  await pool.move(game, view, actor, 'easy'); // worker up and chess loaded
  pool._send(actor, { type: 'spin', ms: 1500 }); // the next move gets stuck in the worker
  const t0 = Date.now();
  const r = await pool.move(game, view, actor, 'hard');
  assert.ok(Date.now() - t0 < 1200, 'did not wait for the stuck worker');
  assert.equal(game.rules.validate(state, actor, r.out.move), null);
  let s = pool.stats();
  assert.equal(s.timeouts, 1);
  assert.equal(s.fallbacks, 1);
  const r2 = await pool.move(game, view, actor, 'medium'); // fresh worker
  assert.equal(game.rules.validate(state, actor, r2.out.move), null);
  s = pool.stats();
  assert.equal(s.fallbacks, 1, 'second move came from the new worker');
  assert.equal(s.live, 1);
});

test('a crashed worker is restarted and the pending move still answers', async () => {
  const pool = makePool({ size: 1 });
  const { game, state, actor, view } = firstTurn('connect4');
  await pool.move(game, view, actor, 'easy');
  pool._send(actor, { type: 'crash' });
  const r = await pool.move(game, view, actor, 'hard'); // queued behind the crash
  assert.equal(game.rules.validate(state, actor, r.out.move), null);
  assert.equal(pool.stats().crashes, 1);
  const r2 = await pool.move(game, view, actor, 'hard');
  assert.equal(game.rules.validate(state, actor, r2.out.move), null);
  assert.equal(pool.stats().crashes, 1);
  assert.equal(pool.stats().mode, 'workers');
});

test('calls for one bot always reach the same worker, so bot memory is consistent', async () => {
  const pool = makePool({ size: 4 });
  const ids = Array.from({ length: 40 }, (_, i) => `pbot${i}x`);
  for (const id of ids) assert.equal(pool.slotIndex(id), hashId(id) % 4);
  assert.ok(new Set(ids.map(id => pool.slotIndex(id))).size > 1, 'bots spread over workers');

  // Memory Match: a bot that saw cards 3 and 7 show the same face goes for that pair.
  const game = games.get('memory');
  const base = (botId, flipped, faces) => {
    const cards = Array(20).fill(null);
    for (const [i, f] of Object.entries(faces)) cards[i] = f;
    return { phase: 'play', players: [botId, 'other'], active: [botId, 'other'], cols: 5, rows: 4, cards, owners: Array(20).fill(null), flipped, pairs: 10, pairsLeft: 10, deckId: 'deck-1', turn: botId, scores: {}, left: [] };
  };
  let remembered = 0;
  let control = 0;
  for (const id of ids) {
    pool.observe(game, base(id, [3, 11], { 3: 4, 11: 9 }), id);
    pool.observe(game, base(id, [], {}), id);
    pool.observe(game, base(id, [7, 15], { 7: 4, 15: 2 }), id);
    const r = await pool.move(game, base(id, [], {}), id, 'hard');
    if ([3, 7].includes(r.out.move.index)) remembered++;
    const c = await pool.move(game, base(`${id}fresh`, [], {}), `${id}fresh`, 'hard');
    if ([3, 7].includes(c.out.move.index)) control++;
  }
  assert.ok(remembered >= 24, `remembered pair ${remembered}/40`);
  assert.ok(control <= 14, `control ${control}/40`);
  pool.forget(game, ids[0]);
  assert.equal(pool.stats().fallbacks, 0);
});

test('main-thread mode and games outside the worker list compute in process', async () => {
  const pool = makePool({ inProcess: true });
  const { game, state, actor, view } = firstTurn('tictactoe');
  const r = await pool.move(game, view, actor, 'hard');
  assert.equal(game.rules.validate(state, actor, r.out.move), null);
  assert.equal(pool.stats().mode, 'main-thread');

  const pool2 = makePool();
  const fake = { id: 'fake', botMove: () => ({ move: { x: 1 }, thinkMs: 10 }) };
  assert.deepEqual((await pool2.move(fake, {}, 'b', 'hard')).out.move, { x: 1 });
  const boom = { id: 'fake', botMove: () => { throw new Error('boom'); } };
  assert.equal((await pool2.move(boom, {}, 'b', 'hard')).error.message, 'boom');
  assert.equal(pool2.stats().live, 0, 'no worker started for in-process games');
});
