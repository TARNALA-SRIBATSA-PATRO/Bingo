// Rooms, rounds and chat over real sockets against a real server process.
// Everything here plays the default Classic mode; Speed, Blitz and Pattern rounds are in
// modes.test.mjs, and quick match, spectators and moderation in social.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeRoom, playOut, waitFor, wait } from './helpers.mjs';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server?.stop(); });

const lastOver = s => s.received('game:over').at(-1);
// room:update sends players as an array.
const seat = (room, id) => (room?.players || []).find(p => p.id === id);

async function startRound(host) {
  const st = await host.call('game:start');
  assert.equal(st.success, true, `game:start: ${st.error}`);
  await waitFor(() => host.room?.status === 'playing', { label: 'round to start' });
}

test('create, join and rejoin with the seat token', async () => {
  const { socks, roomId, ids, tokens } = await makeRoom(server, ['Asha', 'Ravi']);
  assert.match(roomId, /^[A-Z0-9]{4,8}$/);
  await waitFor(() => Object.keys(socks[0].room?.players || {}).length === 2, { label: 'two players' });

  socks[1].close();
  const back = server.client();
  await back.ready;
  const bad = await back.call('room:rejoin', { roomId, playerId: ids[1], token: 'wrong' });
  assert.equal(bad.success, false, 'a wrong token is refused');
  const ok = await back.call('room:rejoin', { roomId, playerId: ids[1], token: tokens[1] });
  assert.equal(ok.success, true, ok.error);
  assert.equal(ok.playerId, ids[1]);
});

test('joining with a name already taken is refused; unknown room is refused', async () => {
  const { roomId } = await makeRoom(server, ['Meera']);
  const s = server.client();
  await s.ready;
  const dup = await s.call('room:join', { name: 'meera', roomId });
  assert.equal(dup.success, false);
  const none = await s.call('room:join', { name: 'X', roomId: 'ZZZZZZ' });
  assert.equal(none.success, false);
  assert.match(none.error, /not found/i);
});

test('creator opening their own invite link keeps the same seat and the room', async () => {
  const { socks, roomId, ids } = await makeRoom(server, ['Host']);
  const again = await socks[0].call('room:join', { name: 'Host', roomId });
  assert.equal(again.success, true, again.error);
  assert.equal(again.playerId, ids[0]);
  const probe = server.client();
  await probe.ready;
  const pj = await probe.call('room:join', { name: 'Probe', roomId });
  assert.equal(pj.success, true, 'room still exists');
});

test('leave and rejoin while filling, and again between rounds', async () => {
  const { socks, roomId, ids } = await makeRoom(server, ['Alice', 'Bob']);
  const [A, B] = socks;
  await B.call('room:leave');
  await waitFor(() => Object.values(A.room?.leftPlayers || {}).some(p => p.name === 'Bob'), { label: 'Bob in leftPlayers' });
  const j = await B.call('room:join', { name: 'Bob', roomId });
  assert.equal(j.success, true, j.error);
  assert.equal(j.status, 'filling');

  await A.call('board:submit', { board: [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15], [16, 17, 18, 19, 20], [21, 22, 23, 24, 25]] });
  await B.call('board:submit', { board: [[25, 24, 23, 22, 21], [20, 19, 18, 17, 16], [15, 14, 13, 12, 11], [10, 9, 8, 7, 6], [5, 4, 3, 2, 1]] });
  await startRound(A);

  const late = server.client();
  await late.ready;
  const lj = await late.call('room:join', { name: 'Late', roomId });
  assert.equal(lj.success, false, 'newcomers wait while a round is in progress');

  await playOut({ [ids[0]]: A, [j.playerId]: B }, A);
  await waitFor(() => A.room.status === 'finished', { label: 'round to finish' });
  const winsBefore = seat(A.room, j.playerId)?.wins ?? 0;

  await B.call('room:leave');
  await wait(100);
  const back = await B.call('room:join', { name: 'Bob', roomId });
  assert.equal(back.success, true, back.error);
  assert.equal(back.status, 'finished');
  await waitFor(() => seat(A.room, back.playerId), { label: 'Bob seated again' });
  assert.equal(seat(A.room, back.playerId).wins, winsBefore, 'wins are kept');

  const lj2 = await late.call('room:join', { name: 'Cara', roomId });
  assert.equal(lj2.success, true, 'newcomers may join between rounds');
});

test('three players, one leaves mid-round: the other two continue', async () => {
  const { socks, ids } = await makeRoom(server, ['A1', 'B1', 'C1'], { boards: 'random' });
  const [A, B, C] = socks;
  await startRound(A);
  assert.equal(A.room.turnOrder.length, 3);
  await C.call('room:leave');
  await waitFor(() => A.room.turnOrder.length === 2, { label: 'turn order to shrink' });
  assert.equal(A.room.status, 'playing');
  assert.ok(!A.room.turnOrder.includes(ids[2]));
  const r = A.room;
  const turnId = r.turnOrder[r.currentTurnIndex];
  const n = Array.from({ length: 25 }, (_, i) => i + 1).find(x => !r.calledNumbers.includes(x));
  const res = await (turnId === ids[0] ? A : B).call('game:callNumber', { number: n });
  assert.equal(res.success, true, res.error);
});

test('two players, one leaves mid-round: the other wins with reason opponent-left', async () => {
  const { socks, ids } = await makeRoom(server, ['Eve', 'Finn'], { boards: 'random' });
  const [E, F] = socks;
  await startRound(E);
  await F.call('room:leave');
  const over = await waitFor(() => lastOver(E), { label: 'game:over' });
  assert.equal(over.reason, 'opponent-left');
  assert.equal(over.draw, false);
  assert.equal(over.winners[0].id, ids[0]);
  assert.ok(over.leftNames.includes('Finn'));
  await waitFor(() => E.room.status === 'finished' && seat(E.room, ids[0])?.wins === 1, { label: 'win counted' });
});

test('a dropped connection forfeits only after the grace time', async () => {
  const { socks, ids } = await makeRoom(server, ['Gus', 'Hal'], { boards: 'random' });
  const [G, H] = socks;
  await startRound(G);
  H.close();
  await waitFor(() => typeof G.room.forfeitAt === 'number', { label: 'forfeitAt' });
  assert.equal(G.room.status, 'playing', 'still playing right after the drop');
  const over = await waitFor(() => lastOver(G), { timeout: 6000, label: 'forfeit' });
  assert.equal(over.reason, 'opponent-left');
  assert.equal(over.winners[0].id, ids[0]);
});

test('identical cards end in a draw and nobody gets a win', async () => {
  const { socks, ids } = await makeRoom(server, ['Ivy', 'Jay'], { boards: 'same' });
  const [I, J] = socks;
  await startRound(I);
  await playOut({ [ids[0]]: I, [ids[1]]: J }, I);
  const over = await waitFor(() => lastOver(I), { label: 'game:over' });
  assert.equal(over.draw, true);
  assert.equal(over.reason, 'draw');
  assert.equal(over.tied.length, 2);
  await waitFor(() => I.room.status === 'finished', { label: 'finished' });
  assert.ok(I.room.players.every(p => (p.wins || 0) === 0));
});

test('seat tokens never appear in broadcasts', async () => {
  const { socks, tokens, roomId } = await makeRoom(server, ['Kim', 'Lee', 'Max']);
  await socks[2].call('room:leave'); // a left seat keeps its token server-side
  await wait(150);
  const seen = [];
  for (const s of socks.slice(0, 2)) {
    seen.push(JSON.stringify(s.room));
    seen.push(JSON.stringify(s.events));
  }
  for (const t of tokens) {
    for (const text of seen) assert.ok(!text.includes(t), 'a token leaked into a broadcast');
  }
  for (const p of Object.values(socks[0].room.leftPlayers || {})) assert.equal(p.token, undefined);
  assert.equal(socks[0].room.id, roomId);
});

test('chat: public messages reach everyone, private ones only the two players', async () => {
  const { socks, ids } = await makeRoom(server, ['Xia', 'Yan', 'Zed']);
  const [X, Y, Z] = socks;
  const dm = await X.call('chat:send', { kind: 'text', text: 'secret plan', to: ids[1] });
  assert.equal(dm.success, true, dm.error);
  const pub = await Z.call('chat:send', { kind: 'text', text: 'hello all' });
  assert.equal(pub.success, true, pub.error);
  await waitFor(() => X.received('chat:message').length >= 2 && Y.received('chat:message').length >= 2 && Z.received('chat:message').length >= 1, { label: 'chat delivery' });
  await wait(100);
  const texts = s => s.received('chat:message').map(m => m.text);
  assert.ok(texts(X).includes('secret plan'), 'sender sees own DM');
  assert.ok(texts(Y).includes('secret plan'), 'recipient sees DM');
  assert.ok(!texts(Z).includes('secret plan'), 'third player does not see the DM');
  for (const s of socks) assert.ok(texts(s).includes('hello all'));
  const self = await X.call('chat:send', { kind: 'text', text: 'me', to: ids[0] });
  assert.equal(self.success, false);
  const ghost = await X.call('chat:send', { kind: 'text', text: 'x', to: 'nobody' });
  assert.equal(ghost.success, false);
});

test('chat: reactions come from a fixed set; limits on length and rate', async () => {
  const { socks } = await makeRoom(server, ['Pia', 'Quin']);
  const [P] = socks;
  const bad = await P.call('chat:send', { kind: 'reaction', text: 'not-a-reaction' });
  assert.equal(bad.success, false);
  assert.match(bad.error, /reaction/i);
  const long = await P.call('chat:send', { kind: 'text', text: 'a'.repeat(141) });
  assert.equal(long.success, false);
  const empty = await P.call('chat:send', { kind: 'text', text: '   ' });
  assert.equal(empty.success, false);

  const results = [];
  for (let i = 0; i < 6; i++) results.push(await P.call('chat:send', { kind: 'text', text: `msg ${i}` }));
  assert.ok(results.slice(0, 5).every(r => r.success), 'first five pass');
  assert.equal(results[5].success, false, 'sixth inside the window is refused');
  assert.match(results[5].error, /slow down/i);
});

test('the server is still up after all of the above', async () => {
  assert.equal(server.exitCode, null, server.log);
  assert.ok(!/\[room\] .* failed:/.test(server.log), 'no handler threw:\n' + server.log);
});
