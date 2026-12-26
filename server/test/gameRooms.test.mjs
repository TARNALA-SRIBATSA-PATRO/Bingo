// Khelo game room engine (server/gameRooms.js) over real sockets, with a tiny fake game written
// here so the tests never depend on the real game modules.
//
// The fake game "count to N": two players take turns adding 1-3 to a shared total; whoever makes
// the total reach the target wins. Each player has a hidden secret the view must never send to
// anyone else. A move of { n: 13 } makes apply() throw, to prove a broken module cannot crash the
// server. A turn that times out adds 1 for the player.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, waitFor, wait } from './helpers.mjs';

const FAKE_GAME = `
const OPTIONS = { target: { values: [5, 10], default: 10 }, turnMs: { values: [300, 60000], default: 60000 }, hideTurn: { values: [false, true], default: false }, lang: { values: ['en', 'hi'], default: 'en' } };
export default {
  id: 'fake',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,
  setup({ players, options, rng, now }) {
    const secrets = {};
    for (const p of players) secrets[p] = Math.floor(rng() * 1e9);
    return { players, total: 0, turn: 0, target: options.target, turnMs: options.turnMs, at: now, secrets, winner: null, left: [], hideTurn: options.hideTurn };
  },
  privateActors(s) { return s.hideTurn; },
  view(s, me) {
    return { players: s.players, total: s.total, turn: s.players[s.turn], target: s.target, mySecret: me ? s.secrets[me] ?? null : null, winner: s.winner };
  },
  actors(s) { return s.winner ? [] : [s.players[s.turn]]; },
  validate(s, p, move) {
    if (s.winner) return 'game-over';
    if (!s.players.includes(p)) return 'not-a-player';
    if (s.players[s.turn] !== p) return 'not-your-turn';
    if (!move || typeof move !== 'object' || ![1, 2, 3, 13].includes(move.n)) return 'bad-move';
    return null;
  },
  apply(s, p, move, { now }) {
    if (move.n === 13) throw new Error('unlucky');
    const total = s.total + move.n;
    return { ...s, total, turn: (s.turn + 1) % s.players.length, at: now, winner: total >= s.target ? p : null };
  },
  deadline(s) { return s.winner ? null : s.at + s.turnMs; },
  onDeadline(s, { now }) {
    const p = s.players[s.turn];
    const total = s.total + 1;
    return { ...s, total, turn: (s.turn + 1) % s.players.length, at: now, winner: total >= s.target ? p : null };
  },
  result(s) { return s.winner ? { winners: [s.winner], draw: false, scores: { [s.winner]: 1 } } : null; },
  removePlayer(s, p) {
    const rest = s.players.filter(x => x !== p);
    return { ...s, winner: rest[0] || null };
  }
};
export function botMove(view, botId) { return { move: { n: 1 }, thinkMs: 60 }; }
`;

let server;
let dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-fake-'));
  const file = path.join(dir, 'fake.mjs');
  fs.writeFileSync(file, FAKE_GAME);
  server = await startServer({ KHELO_TEST_GAME: file, KHELO_QUICK_BOT_MS: '600' });
});
after(async () => {
  await server?.stop();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

// The last g:room frame a socket received.
const frame = (s) => s.received('g:room').at(-1);

async function pair(options = {}) {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  const ca = await a.call('g:create', { gameId: 'fake', name: 'Asha', options });
  assert.equal(ca.success, true, JSON.stringify(ca));
  const jb = await b.call('g:join', { code: ca.code, name: 'Ravi' });
  assert.equal(jb.success, true, JSON.stringify(jb));
  await waitFor(() => frame(a)?.status === 'playing' && frame(b)?.status === 'playing', { label: 'game start' });
  const byId = { [ca.playerId]: a, [jb.playerId]: b };
  return { a, b, ca, jb, byId, code: ca.code };
}

test('create, join, the game starts when the table is full, and views hide secrets', async () => {
  const { a, b, ca, jb } = await pair();
  const fa = frame(a);
  const fb = frame(b);
  assert.equal(fa.gameId, 'fake');
  assert.equal(fa.you, ca.playerId);
  assert.equal(fa.players.length, 2);
  assert.ok(Number.isFinite(fa.view.mySecret));
  assert.notEqual(fa.view.mySecret, fb.view.mySecret);
  // Nothing in a frame carries the raw state (the other player's secret).
  assert.ok(!JSON.stringify(fa).includes(String(fb.view.mySecret)));
  assert.equal(fa.state, undefined);
  assert.deepEqual(fa.actors, [fa.view.turn]);
  assert.ok([ca.playerId, jb.playerId].includes(fa.view.turn));
});

test('unknown game, bad option, bad code and full room are refused', async () => {
  const s = server.client();
  await s.ready;
  assert.equal((await s.call('g:create', { gameId: 'nope', name: 'X' })).code, 'no-game');
  assert.equal((await s.call('g:create', { gameId: 'fake', name: 'X', options: { target: 7 } })).code, 'bad-option');
  assert.equal((await s.call('g:create', { gameId: 'fake', name: '' })).code, 'no-name');
  assert.equal((await s.call('g:join', { code: '??', name: 'X' })).code, 'bad-code');
  assert.equal((await s.call('g:join', { code: 'ZZZZZZ', name: 'X' })).code, 'no-room');
  const { code } = await pair();
  const r = await s.call('g:join', { code, name: 'Third' });
  assert.equal(r.success, false);
  assert.equal(r.code, 'in-progress');
});

test('moves: wrong turn and malformed moves are refused, a legal move advances, the game ends, rematch', async () => {
  const { a, byId } = await pair({ target: 5 });
  const turnId = frame(a).view.turn;
  const mover = byId[turnId];
  const other = Object.values(byId).find(s => s !== mover);
  assert.equal((await other.call('g:move', { move: { n: 1 } })).code, 'not-your-turn');
  assert.equal((await mover.call('g:move', { move: { n: 9 } })).code, 'bad-move');
  assert.equal((await mover.call('g:move', { move: 'x'.repeat(5000) })).code, 'bad-move');
  const seq = frame(a).seq;
  const ok = await mover.call('g:move', { move: { n: 3 } });
  assert.equal(ok.success, true, JSON.stringify(ok));
  await waitFor(() => frame(a).seq > seq, { label: 'frame after move' });
  assert.equal(frame(a).view.total, 3);
  // The other player finishes it: 3 + 2 = 5.
  assert.equal((await other.call('g:move', { move: { n: 2 } })).success, true);
  await waitFor(() => frame(a).status === 'finished', { label: 'finish' });
  const f = frame(a);
  assert.equal(f.result.draw, false);
  assert.equal(f.result.winners.length, 1);
  assert.equal(f.players.find(p => p.id === f.result.winners[0]).wins, 1);
  assert.equal((await mover.call('g:move', { move: { n: 1 } })).code, 'not-playing');

  await a.call('g:rematch');
  await wait(50);
  assert.equal(frame(a).status, 'finished', 'waits for everyone');
  await Object.values(byId).find(s => s !== a).call('g:rematch');
  await waitFor(() => frame(a).status === 'playing' && frame(a).round === 2, { label: 'rematch' });
});

test('leaving mid-game lets the module end it; rejoin needs the right token', async () => {
  const { a, b, ca, code } = await pair();
  a.close();
  const back = server.client();
  await back.ready;
  assert.equal((await back.call('g:rejoin', { code, playerId: ca.playerId, token: 'wrong' })).code, 'no-seat');
  const ok = await back.call('g:rejoin', { code, playerId: ca.playerId, token: ca.token });
  assert.equal(ok.success, true, JSON.stringify(ok));
  await waitFor(() => frame(back)?.you === ca.playerId, { label: 'frame after rejoin' });
  assert.equal((await back.call('g:leave')).success, true);
  await waitFor(() => frame(b).status === 'finished', { label: 'finish after leave' });
  assert.deepEqual(frame(b).result.winners, [frame(b).you]);
});

test('quick match pairs two waiting players', async () => {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  const qa = await a.call('g:quick', { gameId: 'fake', name: 'Meera' });
  assert.equal(qa.success, true);
  await b.call('g:quick', { gameId: 'fake', name: 'Meera' });
  await waitFor(() => a.received('g:matched').length && b.received('g:matched').length, { label: 'matched' });
  const ma = a.received('g:matched')[0];
  const mb = b.received('g:matched')[0];
  assert.equal(ma.code, mb.code);
  await waitFor(() => frame(a)?.status === 'playing', { label: 'quick game' });
  const names = frame(a).players.map(p => p.name);
  assert.equal(new Set(names.map(n => n.toLowerCase())).size, 2, 'names made distinct');
  assert.equal(frame(a).mode, 'quick');
});

test('quick match keeps languages apart and starts the room in the player language', async () => {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  await a.call('g:quick', { gameId: 'fake', name: 'Hindi Player', lang: 'hi' });
  await b.call('g:quick', { gameId: 'fake', name: 'English Player', lang: 'en' });
  await waitFor(() => a.received('g:matched').length && b.received('g:matched').length, { timeout: 4000, label: 'both seated' });
  assert.notEqual(a.received('g:matched')[0].code, b.received('g:matched')[0].code, 'a Hindi and an English player are not paired');
  await waitFor(() => frame(a)?.status === 'playing' && frame(b)?.status === 'playing', { label: 'both playing' });
  assert.equal(frame(a).options.lang, 'hi');
  assert.equal(frame(b).options.lang, 'en');
  await a.call('g:leave');
  await b.call('g:leave');
});

test('quick match alone seats a bot with a name, and the bot plays its turns', async () => {
  const a = server.client();
  await a.ready;
  await a.call('g:quick', { gameId: 'fake', name: 'Solo' });
  await waitFor(() => a.received('g:matched').length, { timeout: 4000, label: 'bot fallback' });
  await waitFor(() => frame(a)?.status === 'playing', { label: 'bot game' });
  const bot = frame(a).players.find(p => p.id !== frame(a).you);
  assert.ok(bot.name && bot.name.length > 1);
  assert.equal(bot.isBot, false, 'a quick match bot is shown like a player');
  assert.match(bot.id, /^p[A-Za-z0-9_-]{8}$/, 'and its id looks like a player id');
  // Play 1 each time it is our turn until the game ends; the bot answers on its own.
  for (let i = 0; i < 20 && frame(a).status === 'playing'; i++) {
    const f = frame(a);
    if (f.view.turn === f.you) await a.call('g:move', { move: { n: 1 } });
    await waitFor(() => frame(a).seq > f.seq || frame(a).status !== 'playing', { label: 'next frame' });
  }
  assert.equal(frame(a).status, 'finished');
});

test('the turn clock (deadline) moves the game on by itself', async () => {
  const { a } = await pair({ turnMs: 300 });
  const before = frame(a).view.total;
  await waitFor(() => frame(a).view?.total > before, { timeout: 3000, label: 'deadline move' });
});

test('a module that throws ends only that room; the server keeps going', async () => {
  const { a, byId } = await pair();
  const mover = byId[frame(a).view.turn];
  const r = await mover.call('g:move', { move: { n: 13 } });
  assert.equal(r.code, 'game-error');
  await waitFor(() => frame(a).status === 'finished' && frame(a).errorCode === 'game-error', { label: 'error frame' });
  const { a: a2 } = await pair();
  assert.equal(frame(a2).status, 'playing');
  assert.equal(server.exitCode, null);
});

test('chat reaches the room, and the admin games report needs a token', async () => {
  const { a, b } = await pair();
  assert.equal((await a.call('g:chat', { kind: 'text', text: 'hello there' })).success, true);
  await waitFor(() => b.received('g:chat').length, { label: 'chat' });
  assert.equal(b.received('g:chat')[0].text, 'hello there');
  const res = await fetch(`${server.url}/api/admin/games?days=7`);
  assert.equal(res.status, 401);
});

test('privateActors: while who moves is secret, each seat is told only about itself', async () => {
  const { a, b, byId } = await pair({ hideTurn: true });
  const fa = frame(a);
  const fb = frame(b);
  const turnId = fa.view.turn;
  const mover = byId[turnId];
  const other = mover === a ? b : a;
  assert.deepEqual(frame(mover).actors, [turnId]);
  assert.deepEqual(frame(other).actors, []);
  assert.ok(fa && fb);
});

test('one address cannot hold more than its share of rooms', async () => {
  const made = [];
  let refused = null;
  for (let i = 0; i < 40 && !refused; i++) {
    const s = server.client();
    await s.ready;
    const r = await s.call('g:create', { gameId: 'fake', name: `Host${i}` });
    if (r.success) made.push(s); else refused = r;
  }
  assert.ok(refused, 'the cap was reached');
  assert.equal(refused.code, 'busy');
  // Quick match places count too.
  const q = server.client();
  await q.ready;
  assert.equal((await q.call('g:quick', { gameId: 'fake', name: 'Late' })).code, 'busy');
  // Closing a room frees a place.
  assert.equal((await made[0].call('g:leave')).success, true);
  const again = await q.call('g:create', { gameId: 'fake', name: 'Late' });
  assert.equal(again.success, true, JSON.stringify(again));
  for (const s of made) await s.call('g:leave');
  await q.call('g:leave');
});
