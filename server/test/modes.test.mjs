// Game modes (gameModes.js) over real sockets: Blitz ends at three lines, Pattern at the chosen
// pattern, and Speed calls a number for a player whose turn clock runs out.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, waitFor, ORDERED_BOARD, randomBoard } from './helpers.mjs';

let server;
// A one-second Speed clock keeps the auto-call test short.
before(async () => { server = await startServer({ BINGO_SPEED_TURN_SECONDS: '1' }); });
after(async () => { await server?.stop(); });

const PATTERN_CELLS = {
  corners: [[0, 0], [0, 4], [4, 0], [4, 4]],
  x: [0, 1, 2, 3, 4].flatMap(i => (i === 2 ? [[2, 2]] : [[i, i], [i, 4 - i]])),
  plus: [0, 1, 2, 3, 4].flatMap(i => (i === 2 ? [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]] : [[i, 2]])),
  frame: [0, 1, 2, 3, 4].flatMap(r => [0, 1, 2, 3, 4].filter(c => r === 0 || r === 4 || c === 0 || c === 4).map(c => [r, c]))
};

function linesOf(board, called) {
  const set = new Set(called);
  const lines = [];
  for (let i = 0; i < 5; i++) {
    lines.push(board[i]);
    lines.push(board.map(r => r[i]));
  }
  lines.push(board.map((r, i) => r[i]), board.map((r, i) => r[4 - i]));
  return lines.filter(l => l.every(n => set.has(n))).length;
}

// A second card that cannot reach the goal with the given calls.
function cardThatMisses(ok) {
  for (;;) {
    const b = randomBoard();
    if (ok(b)) return b;
  }
}

async function roomWithMode(settings, boards) {
  const socks = boards.map(() => server.client());
  await Promise.all(socks.map(s => s.ready));
  const created = await socks[0].call('room:create', { name: 'Host', settings });
  assert.equal(created.success, true, created.error);
  const ids = [created.playerId];
  for (let i = 1; i < socks.length; i++) {
    const j = await socks[i].call('room:join', { name: `P${i}`, roomId: created.roomId });
    assert.equal(j.success, true, j.error);
    ids.push(j.playerId);
  }
  for (let i = 0; i < socks.length; i++) {
    const r = await socks[i].call('board:submit', { board: boards[i] });
    assert.equal(r.success, true, r.error);
  }
  const st = await socks[0].call('game:start');
  assert.equal(st.success, true, st.error);
  await waitFor(() => socks[0].room?.status === 'playing', { label: 'round to start' });
  const byId = Object.fromEntries(ids.map((id, i) => [id, socks[i]]));
  return { socks, ids, byId, roomId: created.roomId };
}

// Whoever's turn it is calls the next number from the list until the round ends.
async function callInOrder({ socks, byId }, numbers) {
  const obs = socks[0];
  for (const n of numbers) {
    if (obs.room.status !== 'playing') break;
    const turnId = obs.room.turnOrder[obs.room.currentTurnIndex];
    const version = obs.room.version;
    const res = await byId[turnId].call('game:callNumber', { number: n });
    assert.equal(res.success, true, `call ${n}: ${res.error}`);
    await waitFor(() => obs.room.version !== version, { label: `update after ${n}` });
  }
  return waitFor(() => obs.received('game:over').at(-1), { label: 'game over' });
}

test('room settings: unknown modes become Classic; Blitz is three lines', async () => {
  const s = server.client();
  await s.ready;
  const odd = await s.call('room:create', { name: 'Odd', settings: { mode: 'nonsense' } });
  assert.equal(odd.success, true);
  await waitFor(() => s.room?.settings, { label: 'settings' });
  assert.deepEqual(s.room.settings, { mode: 'classic', linesToWin: 5, turnSeconds: null, pattern: null });
  const b = await s.call('room:create', { name: 'Odd', settings: { mode: 'blitz' } });
  assert.equal(b.success, true);
  await waitFor(() => s.room?.id === b.roomId, { label: 'new room' });
  assert.equal(s.room.settings.linesToWin, 3);
});

test('Blitz: the first player to three lines wins', async () => {
  const calls = Array.from({ length: 15 }, (_, i) => i + 1); // rows 1-3 of the ordered card
  const other = cardThatMisses(b => linesOf(b, calls) < 3);
  const game = await roomWithMode({ mode: 'blitz' }, [ORDERED_BOARD, other]);
  const over = await callInOrder(game, calls);
  assert.equal(over.draw, false);
  assert.deepEqual(over.winners.map(w => w.id), [game.ids[0]]);
  assert.equal(game.socks[0].room.calledNumbers.length, 15, 'ends on the 15th call, not later');
  assert.equal(over.goal, 'three lines');
  assert.equal(game.socks[0].room.status, 'finished');
});

for (const pattern of Object.keys(PATTERN_CELLS)) {
  test(`Pattern (${pattern}): marking every cell of the pattern wins`, async () => {
    const calls = PATTERN_CELLS[pattern].map(([r, c]) => ORDERED_BOARD[r][c]);
    const set = new Set(calls);
    const other = cardThatMisses(b => !PATTERN_CELLS[pattern].every(([r, c]) => set.has(b[r][c])));
    const game = await roomWithMode({ mode: 'pattern', pattern }, [ORDERED_BOARD, other]);
    assert.equal(game.socks[0].room.settings.pattern, pattern);
    const over = await callInOrder(game, calls);
    assert.equal(over.draw, false);
    assert.deepEqual(over.winners.map(w => w.id), [game.ids[0]]);
    assert.equal(game.socks[0].room.calledNumbers.length, calls.length, 'ends on the last pattern cell');
    const me = game.socks[0].room.players.find(p => p.id === game.ids[0]);
    assert.equal(me.patternHits, calls.length);
  });
}

test('Speed: when the clock runs out a number is called for the player', async () => {
  const game = await roomWithMode({ mode: 'speed' }, [randomBoard(), randomBoard()]);
  const obs = game.socks[0];
  assert.equal(obs.room.settings.turnSeconds, 1);
  assert.ok(obs.room.turnDeadline, 'the turn has a deadline');
  assert.equal(obs.room.turnTotalMs, 1000);
  const firstTurn = obs.room.turnOrder[obs.room.currentTurnIndex];
  await waitFor(() => obs.room.calledNumbers.length >= 1, { timeout: 4000, label: 'auto call' });
  const auto = obs.room.calledHistory?.[0];
  assert.ok(obs.room.calledNumbers[0] >= 1 && obs.room.calledNumbers[0] <= 25);
  if (auto && typeof auto === 'object' && 'by' in auto) assert.equal(auto.by, firstTurn);
  assert.notEqual(obs.room.turnOrder[obs.room.currentTurnIndex], firstTurn, 'the turn moved on');
  // A manual call still works and restarts the clock for the next player.
  const turnId = obs.room.turnOrder[obs.room.currentTurnIndex];
  const n = Array.from({ length: 25 }, (_, k) => k + 1).find(x => !obs.room.calledNumbers.includes(x));
  const res = await game.byId[turnId].call('game:callNumber', { number: n });
  assert.equal(res.success, true, res.error);
  await game.socks[0].call('room:leave');
  await game.socks[1].call('room:leave');
});

test('the server is still up after the mode rounds', async () => {
  assert.equal(server.exitCode, null, server.log);
  assert.ok(!/\[room\] .* failed:/.test(server.log), 'no handler threw:\n' + server.log);
});
