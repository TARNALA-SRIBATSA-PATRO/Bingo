// Notifications for every game (friends.js notifyGameAlert, wired from gameRooms.js), language per
// subscriber (device pushes and admin broadcasts), the seasonal event push copy, over the real
// server with web-push stubbed: BINGO_PUSH_SINK makes the spawned server write each push to a file
// (pushSender.js) instead of sending it.
//
// The fake game is a two-seat "count to N" (as in gameRooms.test.mjs) with a hideTurn option that
// turns on privateActors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { startServer, waitFor, wait, ADMIN_PASSWORD } from './helpers.mjs';

const FAKE_GAME = `
const OPTIONS = { target: { values: [50], default: 50 }, hideTurn: { values: [false, true], default: false } };
export default {
  id: 'fake',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,
  setup({ players, options }) { return { players, total: 0, turn: 0, target: options.target, winner: null, hideTurn: options.hideTurn }; },
  privateActors(s) { return s.hideTurn; },
  view(s) { return { players: s.players, total: s.total, turn: s.players[s.turn], winner: s.winner }; },
  actors(s) { return s.winner ? [] : [s.players[s.turn]]; },
  validate(s, p, move) {
    if (s.winner) return 'game-over';
    if (s.players[s.turn] !== p) return 'not-your-turn';
    if (!move || ![1, 2, 3].includes(move.n)) return 'bad-move';
    return null;
  },
  apply(s, p, move) {
    const total = s.total + move.n;
    return { ...s, total, turn: (s.turn + 1) % s.players.length, winner: total >= s.target ? p : null };
  },
  result(s) { return s.winner ? { winners: [s.winner], draw: false, scores: {} } : null; },
  removePlayer(s, p) { return { ...s, winner: s.players.find(x => x !== p) || null }; }
};
export function botMove() { return { move: { n: 1 }, thinkMs: 50 }; }
`;

let server;
let dir;
let sink;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-push-'));
  const file = path.join(dir, 'fake.mjs');
  fs.writeFileSync(file, FAKE_GAME);
  sink = path.join(dir, 'pushes.jsonl');
  fs.writeFileSync(sink, '');
  server = await startServer({ KHELO_TEST_GAME: file, BINGO_PUSH_SINK: sink });
});
after(async () => {
  await server?.stop();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

const pushes = () => fs.readFileSync(sink, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const pushesTo = (endpoint) => pushes().filter(p => p.endpoint === endpoint);

// A connected install with turn alerts on, a fake push subscription and a hidden app.
async function device(name, { lang = 'en', hidden = true, turnPush = true } = {}) {
  const s = server.client();
  await s.ready;
  const deviceId = crypto.randomBytes(18).toString('base64url');
  const endpoint = `https://push.example.test/${deviceId}`;
  const hello = await s.call('presence:hello', { deviceId, name, hidden, turnPush, lang });
  assert.equal(hello.success, true);
  const linked = await s.call('push:device', { subscription: { endpoint, expirationTime: null, keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } } });
  assert.equal(linked.success, true);
  return { s, deviceId, endpoint, name };
}

async function room(a, b, options = {}, gameId = 'fake') {
  const ca = await a.s.call('g:create', { gameId, name: a.name, options, deviceId: a.deviceId });
  assert.equal(ca.success, true, JSON.stringify(ca));
  const jb = await b.s.call('g:join', { code: ca.code, name: b.name, deviceId: b.deviceId });
  assert.equal(jb.success, true, JSON.stringify(jb));
  return { code: ca.code, aId: ca.playerId, bId: jb.playerId };
}

const lastFrame = (s) => s.received('g:room').at(-1);

// The fake game has private turns, so turn copy that names the last mover uses a real game.
test('turn alerts: the seat whose turn it is hears it once, named and deep-linked; a minute passes before another', async () => {
  const a = await device('Asha');
  const b = await device('Bilal');
  const { code, aId, bId } = await room(a, b, {}, 'tictactoe');
  // Bilal joined Asha's waiting room while her app was hidden: she hears the room is waiting.
  await waitFor(() => pushesTo(a.endpoint).some(p => p.payload.kind === 'waiting'), { label: 'waiting push' });
  const waiting = pushesTo(a.endpoint).find(p => p.payload.kind === 'waiting').payload;
  assert.equal(waiting.title, 'Tic Tac Toe room is waiting');
  assert.match(waiting.body, /Bilal joined room/);
  assert.equal(waiting.url, `/play/tictactoe/room/${code}`);
  assert.equal(pushesTo(b.endpoint).length, 0, 'the one who joined is not told');

  assert.equal((await a.s.call('g:start', {})).success, true);
  const seats = { [aId]: a, [bId]: b };
  const first = await waitFor(() => lastFrame(a.s)?.actors?.[0], { label: 'first mover' });
  const firstDev = seats[first];
  const secondDev = first === aId ? b : a;
  // The game start reaches the first mover only.
  await waitFor(() => pushesTo(firstDev.endpoint).some(p => p.payload.kind === 'turn'), { label: 'start push' });
  await wait(150);
  assert.equal(pushesTo(secondDev.endpoint).filter(p => p.payload.kind === 'turn').length, 0, 'not their turn yet');
  assert.equal(pushesTo(firstDev.endpoint).find(p => p.payload.kind === 'turn').payload.title, 'Tic Tac Toe has started');

  const cells = [0, 1, 2, 4, 3];
  const play = async (cell) => {
    const f = lastFrame(a.s);
    const mover = seats[f.actors[0]];
    const r = await mover.s.call('g:move', { move: { cell } });
    assert.equal(r.success, true, JSON.stringify(r));
    await waitFor(() => lastFrame(a.s).seq !== f.seq, { label: 'move applied' });
  };
  await play(cells[0]);
  await waitFor(() => pushesTo(secondDev.endpoint).some(p => p.payload.kind === 'turn'), { label: 'turn push' });
  const turn = pushesTo(secondDev.endpoint).find(p => p.payload.kind === 'turn').payload;
  assert.equal(turn.title, 'Your turn in Tic Tac Toe');
  assert.equal(turn.body, `${firstDev.name} played. It is your move in room ${code}.`);
  assert.equal(turn.url, `/play/tictactoe/room/${code}`);
  assert.equal(turn.roomId, code);
  assert.equal(turn.lang, 'en');

  // Back and forth inside a minute: no more turn pushes to either seat.
  for (const cell of cells.slice(1)) await play(cell);
  await wait(300);
  assert.equal(pushesTo(a.endpoint).filter(p => p.payload.kind === 'turn').length, 1);
  assert.equal(pushesTo(b.endpoint).filter(p => p.payload.kind === 'turn').length, 1);
});

test('turn alerts: nothing while the app is in front, nothing with turn alerts off', async () => {
  const a = await device('Chitra', { hidden: false });
  const b = await device('Dev', { turnPush: false });
  const { aId } = await room(a, b);
  await a.s.call('g:start', {});
  await waitFor(() => lastFrame(a.s)?.actors?.[0] === aId, { label: 'Chitra to move' });
  await a.s.call('g:move', { move: { n: 2 } });
  await wait(400);
  assert.equal(pushesTo(a.endpoint).length, 0);
  assert.equal(pushesTo(b.endpoint).length, 0);
});

test('privateActors: only the seat that may move is told, and never who moved', async () => {
  const a = await device('Esha');
  const b = await device('Farid');
  const { aId } = await room(a, b, { hideTurn: true });
  await a.s.call('g:start', {});
  await waitFor(() => pushesTo(a.endpoint).some(p => p.payload.kind === 'turn'), { label: 'Esha told' });
  await wait(200);
  assert.equal(pushesTo(b.endpoint).filter(p => p.payload.kind === 'turn').length, 0, 'the other seat is never told');
  await waitFor(() => lastFrame(a.s)?.actors?.[0] === aId, { label: 'Esha to move' });
  await a.s.call('g:move', { move: { n: 1 } });
  await waitFor(() => pushesTo(b.endpoint).some(p => p.payload.kind === 'turn'), { label: 'Farid told' });
  const body = pushesTo(b.endpoint).find(p => p.payload.kind === 'turn').payload.body;
  assert.ok(!body.includes('Esha'), `no mover name: ${body}`);
  // Frames still tell the non-actor nothing either.
  await waitFor(() => lastFrame(a.s).actors.length === 0, { label: 'Esha sees no actor' });
  assert.deepEqual(lastFrame(a.s).actors, []);
});

test('language: a Hindi device gets Hindi pushes; a rematch request is pushed to the seat not looking', async () => {
  const a = await device('Gita');
  const b = await device('Hari', { lang: 'hi' });
  // Hindi turn copy, in a game that names the last mover.
  const t = await room(a, b, {}, 'tictactoe');
  await a.s.call('g:start', {});
  const first = await waitFor(() => lastFrame(a.s)?.actors?.[0], { label: 'first mover' });
  if (first === t.bId) {
    const f = lastFrame(a.s);
    await b.s.call('g:move', { move: { cell: 8 } });
    await waitFor(() => lastFrame(a.s).seq !== f.seq, { label: 'Hari moved' });
  }
  await a.s.call('g:move', { move: { cell: 0 } });
  await waitFor(() => pushesTo(b.endpoint).some(p => p.payload.kind === 'turn' && p.payload.body.includes('Gita')), { label: 'Hindi turn push' });
  const hi = pushesTo(b.endpoint).find(p => p.payload.kind === 'turn' && p.payload.body.includes('Gita')).payload;
  assert.equal(hi.lang, 'hi');
  assert.equal(hi.title, 'टिक टैक टो में आपकी बारी');
  assert.match(hi.body, /Gita ने चाल चली/);
  await a.s.call('g:leave', {});
  await b.s.call('g:leave', {});

  // A rematch in the fake game, played out to its target of 50.
  const { aId, bId, code } = await room(a, b, {});
  await a.s.call('g:start', {});
  await waitFor(() => lastFrame(a.s)?.code === code && lastFrame(a.s).status === 'playing', { label: 'fake game running' });

  // Play the game out (target 50), then Gita asks for a rematch.
  for (let i = 0; i < 60 && lastFrame(a.s)?.status === 'playing'; i++) {
    const f = lastFrame(a.s);
    const turnId = f.view?.turn;
    const mover = turnId === aId ? a : b;
    await mover.s.call('g:move', { move: { n: 3 } });
    await waitFor(() => lastFrame(a.s).seq !== f.seq, { label: 'move applied' });
  }
  assert.equal(lastFrame(a.s).status, 'finished');
  assert.equal((await a.s.call('g:rematch', {})).success, true);
  await waitFor(() => pushesTo(b.endpoint).some(p => p.payload.kind === 'rematch'), { label: 'rematch push' });
  const re = pushesTo(b.endpoint).find(p => p.payload.kind === 'rematch').payload;
  assert.match(re.body, /Gita/);
  assert.match(re.title, /दोबारा खेल/);
  assert.equal(re.url, `/play/fake/room/${code}`);
  assert.equal(pushesTo(a.endpoint).filter(p => p.payload.kind === 'rematch').length, 0, 'not to the one who asked');
  void bId;
});

test('language: the language follows presence:prefs', async () => {
  const a = await device('Isha');
  const prefs = await a.s.call('presence:prefs', { lang: 'hi' });
  assert.equal(prefs.success, true);
  assert.equal(prefs.lang, 'hi');
});

test('admin broadcast: each subscriber gets the text in their language, English without Hindi text', async () => {
  const subscribe = (endpoint, lang) => fetch(`${server.url}/api/push/subscribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'u', subscription: { endpoint, keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } }, ...(lang ? { lang } : {}) })
  }).then(r => r.json());
  const en = 'https://push.example.test/bc-en';
  const hi = 'https://push.example.test/bc-hi';
  const later = 'https://push.example.test/bc-later';
  assert.equal((await subscribe(en, 'en')).success, true);
  assert.equal((await subscribe(hi, 'hi')).success, true);
  assert.equal((await subscribe(later)).success, true);
  // A language switch later on.
  const upd = await fetch(`${server.url}/api/push/update`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: later, lang: 'hi' }) }).then(r => r.json());
  assert.equal(upd.changed, true);

  const login = await fetch(`${server.url}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: ADMIN_PASSWORD }) });
  const { token } = await login.json();
  const send = (body) => fetch(`${server.url}/api/admin/push/send`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-token': token }, body: JSON.stringify(body) }).then(r => r.json());

  const r = await send({ title: 'New games', message: 'Ludo is here.', url: '/play/ludo', hi: { title: 'नए गेम', message: 'लूडो आ गया है।' } });
  assert.equal(r.success, true);
  assert.equal(pushesTo(en).at(-1).payload.title, 'New games');
  assert.equal(pushesTo(hi).at(-1).payload.title, 'नए गेम');
  assert.equal(pushesTo(later).at(-1).payload.title, 'नए गेम');
  assert.equal(pushesTo(hi).at(-1).payload.url, '/play/ludo');

  // No Hindi text: everyone gets English.
  await send({ title: 'Only English', message: 'Hello there.' });
  assert.equal(pushesTo(hi).at(-1).payload.title, 'Only English');
});

test('quick match found while in the background: one push each, naming the room, and no extra turn push', async () => {
  const a = await device('Jaya');
  const b = await device('Kabir', { lang: 'hi' });
  assert.equal((await a.s.call('g:quick', { gameId: 'fake', name: 'Jaya', deviceId: a.deviceId })).success, true);
  assert.equal((await b.s.call('g:quick', { gameId: 'fake', name: 'Kabir', deviceId: b.deviceId })).success, true);
  await waitFor(() => pushesTo(a.endpoint).some(p => p.payload.kind === 'match') && pushesTo(b.endpoint).some(p => p.payload.kind === 'match'), { label: 'match pushes' });
  const m = await waitFor(() => a.s.received('g:matched').at(-1), { label: 'g:matched' });
  const pa = pushesTo(a.endpoint).find(p => p.payload.kind === 'match').payload;
  assert.equal(pa.url, `/play/fake/room/${m.code}`);
  assert.match(pa.body, new RegExp(m.code));
  assert.match(pushesTo(b.endpoint).find(p => p.payload.kind === 'match').payload.title, /मैच मिल गया/);
  await wait(300);
  assert.equal(pushesTo(a.endpoint).filter(p => p.payload.kind === 'turn').length, 0);
  assert.equal(pushesTo(b.endpoint).filter(p => p.payload.kind === 'turn').length, 0);
});

test('a seat that drops out while the game waits for it is pushed once', async () => {
  const a = await device('Lata', { hidden: false });
  const b = await device('Mohan', { hidden: false });
  const { aId } = await room(a, b);
  await a.s.call('g:start', {});
  await waitFor(() => lastFrame(a.s)?.status === 'playing' && lastFrame(a.s).actors[0] === aId, { label: 'Lata to move' });
  assert.equal(pushesTo(a.endpoint).length, 0, 'in front: nothing yet');
  a.s.disconnect();
  await waitFor(() => pushesTo(a.endpoint).some(p => p.payload.kind === 'turn'), { label: 'away push' });
  assert.equal(pushesTo(b.endpoint).length, 0);
});
