import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRunnerLeaderboard, weekKey, SAVE_GAP_MS, QUERY_WINDOW_MS, QUERY_MAX_PER_WINDOW,
} from './leaderboard.js';
import { metres } from './engine.js';

const dev = (n) => `device-${String(n).padStart(12, '0')}`;
const MON = Date.parse('2026-12-21T00:00:00+05:30');

// A store that behaves like analyticsStore: hands back the same object.
function make(extra = {}) {
  const box = { value: undefined, saves: 0, t: MON + 3600000 };
  const board = createRunnerLeaderboard({
    load: () => box.value,
    save: (v) => { box.value = v; box.saves += 1; },
    now: () => box.t,
    filterName: (n) => String(n).replace(/bad/g, '***'),
    ...extra,
  });
  return { board, box };
}

// entries: [deviceNumber, z mm, { bot, name }]
function room(entries, gameId = 'galirunner') {
  const players = entries.map(([n, , o = {}], i) => ({ id: `p${i}`, name: o.name ?? `N${n}`, deviceId: dev(n), isBot: Boolean(o.bot) }));
  const runs = Object.fromEntries(entries.map(([, z], i) => [`p${i}`, { sim: { z, c: 0 } }]));
  return { gameId, players, state: { over: true, players: players.map((p) => p.id), runs } };
}

const names = (r) => r.rows.map((x) => x.name);

test('week turns over at Monday 00:00 IST', () => {
  assert.equal(weekKey(MON - 1), '2026-W51');
  assert.equal(weekKey(MON), '2026-W52');
  assert.equal(weekKey(Date.parse('2027-01-03T23:59:59+05:30')), '2026-W53');
  assert.equal(weekKey(Date.parse('2027-01-04T00:00:00+05:30')), '2027-W01');
});

test('only the best distance per device, per game', () => {
  const { board } = make();
  board.recordRoom(room([[1, 500000]]));
  board.recordRoom(room([[1, 200000]]));
  assert.equal(board.top({ game: 'galirunner', deviceId: dev(1) }).mine.m, metres(500000));
  board.recordRoom(room([[1, 900000]]));
  const r = board.top({ game: 'galirunner', deviceId: dev(1) });
  assert.deepEqual(r.mine, { rank: 1, m: metres(900000) });
  assert.equal(r.rows.length, 1);
  assert.equal(board.top({ game: 'pahadidash' }).rows.length, 0);
});

test('bots and unknown games are ignored', () => {
  const { board } = make();
  board.recordRoom(room([[1, 500000], [2, 999000, { bot: true }]]));
  assert.deepEqual(names(board.top({ game: 'galirunner' })), ['N1']);
  assert.equal(board.recordRoom(room([[3, 500000]], 'ludo')), 0);
  assert.deepEqual(board.top({ game: 'ludo' }).rows, []);
});

test('absent or broken state is ignored', () => {
  const { board } = make();
  const bad = [
    null, undefined, 5, {}, { gameId: 'galirunner' },
    { ...room([[1, 500000]]), state: null },
    { ...room([[1, 500000]]), state: { over: false, players: ['p0'], runs: { p0: { sim: { z: 5e5 } } } } },
    { ...room([[1, 500000]]), players: 'x' },
    { ...room([[1, 500000]]), players: [null] },
    room([[1, '500000']]), room([[1, NaN]]), room([[1, -5]]), room([[1, 1e12]]), room([[1, 0]]),
  ];
  for (const r of bad) assert.equal(board.recordRoom(r), 0);
  const spoof = room([[1, 500000]]);
  spoof.players[0].deviceId = '__proto__';
  assert.equal(board.recordRoom(spoof), 0);
  spoof.players[0] = { ...spoof.players[0], deviceId: dev(1), m: 99999, id: 'constructor' };
  assert.equal(board.recordRoom(spoof), 0);
  assert.deepEqual(board.top({ game: 'galirunner' }).rows, []);
});

test('top 50 plus exact rank for the asking device', () => {
  const { board } = make();
  for (let i = 1; i <= 80; i++) board.recordRoom(room([[i, (100 - i) * 10000]]));
  const r = board.top({ game: 'galirunner', deviceId: dev(70) });
  assert.equal(r.rows.length, 50);
  assert.equal(r.rows[0].name, 'N1');
  assert.equal(r.rows.some((x) => x.me), false);
  assert.equal(r.mine.rank, 70);
  assert.equal(board.top({ game: 'galirunner', deviceId: dev(3) }).mine.rank, 3);
  assert.equal(board.top({ game: 'galirunner', deviceId: dev(500) }).mine, null);
  assert.ok(!JSON.stringify(r).includes('device-'));
});

test('equal distance shares a rank; names are filtered and cut', () => {
  const { board } = make();
  board.recordRoom(room([[1, 500000, { name: 'badboy' }], [2, 500000, { name: 'x'.repeat(60) }], [3, 100000, { name: '' }]]));
  const r = board.top({ game: 'galirunner' });
  assert.deepEqual(r.rows.map((x) => x.rank), [1, 1, 3]);
  assert.deepEqual(names(r), ['***boy', 'x'.repeat(20), 'Player']);
});

test('friends scope ranks only me and friends', () => {
  const { board } = make();
  board.recordRoom(room([[1, 900000], [2, 500000], [3, 300000]]));
  const r = board.top({ game: 'galirunner', scope: 'friends', deviceId: dev(3), friendIds: [dev(2), dev(9), dev(2)] });
  assert.deepEqual(names(r), ['N2', 'N3']);
  assert.deepEqual(r.mine, { rank: 2, m: metres(300000) });
});

test('entry cap stops new devices but not improvements', () => {
  const { board } = make({ maxEntries: 2 });
  board.recordRoom(room([[1, 100000], [2, 200000], [3, 900000]]));
  assert.equal(board.top({ game: 'galirunner' }).rows.length, 2);
  assert.equal(board.recordRoom(room([[1, 800000]])), 1);
  assert.equal(board.recordRoom(room([[4, 800000]], 'pahadidash')), 0);
});

test('keeps the current and previous week only', () => {
  const { board, box } = make();
  board.recordRoom(room([[1, 100000]]));
  box.t += 7 * 86400000;
  board.recordRoom(room([[2, 100000]]));
  assert.equal(board.top({ game: 'galirunner', week: '2026-W52' }).rows.length, 1);
  box.t += 7 * 86400000;
  board.recordRoom(room([[3, 100000]]));
  assert.equal(board.top({ game: 'galirunner', week: '2026-W52' }).rows.length, 0);
});

test('saves are batched and never throw', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { board, box } = make();
  for (let i = 1; i <= 20; i++) board.recordRoom(room([[i, 100000]]));
  assert.equal(box.saves, 0);
  t.mock.timers.tick(SAVE_GAP_MS);
  assert.equal(box.saves, 1);
  t.mock.timers.tick(SAVE_GAP_MS * 3);
  assert.equal(box.saves, 1);

  const broken = createRunnerLeaderboard({ load: () => { throw new Error('x'); }, save: () => { throw new Error('y'); } });
  t.mock.method(console, 'warn', () => {});
  assert.equal(broken.recordRoom(room([[1, 100000]])), 0);
  broken.flush();
});

test('stored data is reloaded and junk in it dropped', () => {
  const { board, box } = make();
  box.value = { weeks: { '2026-W52': { galirunner: { [dev(1)]: { m: 40, n: 'A', at: 1 }, x: null }, ludo: {} }, junk: 4 } };
  assert.deepEqual(names(board.top({ game: 'galirunner' })), ['A']);
});

test('socket event: validation, device, rate limit', async () => {
  const { board, box } = make({ friendsOf: () => [dev(2)] });
  board.recordRoom(room([[1, 100000], [2, 200000], [3, 300000]]));
  let connect;
  board.register({ on: (_e, fn) => { connect = fn; } }, { ready: Promise.resolve() });
  const handlers = {};
  const socket = { data: {}, on: (e, fn) => { handlers[e] = fn; } };
  connect(socket);
  const ask = (p) => new Promise((res) => handlers['runner:board'](p, res));
  const reset = () => { box.t += QUERY_WINDOW_MS; };

  const anon = await ask({ game: 'galirunner' });
  assert.equal(anon.success, true);
  assert.equal(anon.mine, null);
  assert.equal((await ask({ game: 'galirunner', scope: 'friends' })).code, 'no-device');
  for (const bad of [null, 'x', { game: 'ludo' }, { game: 'galirunner', scope: 'me' }]) {
    reset();
    assert.equal((await ask(bad)).code, 'bad-request');
  }
  handlers['runner:board']({ game: 'galirunner' }); // no callback: ignored
  reset();
  socket.data.deviceId = dev(1);
  const friends = await ask({ game: 'galirunner', scope: 'friends' });
  assert.deepEqual(names(friends), ['N2', 'N1']);
  assert.equal(friends.week, '2026-W52');
  for (let i = 1; i < QUERY_MAX_PER_WINDOW; i++) await ask({ game: 'galirunner' });
  assert.equal((await ask({ game: 'galirunner' })).code, 'slow-down');
});
