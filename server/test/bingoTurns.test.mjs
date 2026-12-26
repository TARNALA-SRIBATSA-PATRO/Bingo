// Classic Bingo turn rules: the turn clock for a player who is here, auto-playing after repeated
// timeouts, the starting seat moving on each round, and opponents seeing only a count of lines.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeRoom, playOut, waitFor, wait, ORDERED_BOARD } from './helpers.mjs';

let server;
before(async () => { server = await startServer({ BINGO_TURN_CLOCK_MS: '800', BINGO_AUTO_FAST_MS: '300' }); });
after(async () => { await server?.stop(); });

const seat = (room, id) => (room?.players || []).find(p => p.id === id);

async function startRound(host) {
  const st = await host.call('game:start');
  assert.equal(st.success, true, `game:start: ${st.error}`);
  await waitFor(() => host.room?.status === 'playing', { label: 'round to start' });
}

test('Classic: an idle player who is here gets a number called when the clock runs out', async () => {
  const { socks } = await makeRoom(server, ['Asha', 'Ravi'], { boards: 'random' });
  await startRound(socks[0]);
  const obs = socks[0];
  assert.equal(obs.room.settings.turnSeconds || null, null, 'Classic has no Speed clock');
  assert.ok(obs.room.turnDeadline, 'the turn has a deadline');
  assert.equal(obs.room.turnTotalMs, 800);
  const first = obs.room.turnOrder[obs.room.currentTurnIndex];
  await waitFor(() => obs.room.calledNumbers.length >= 1, { timeout: 3000, label: 'auto call' });
  assert.equal(obs.room.calledHistory[0].calledById, first);
  assert.notEqual(obs.room.turnOrder[obs.room.currentTurnIndex], first, 'the turn moved on');
  const ev = obs.received('game:numberCalled')[0];
  assert.equal(ev.auto, true);
});

test('two timeouts in a row: auto-playing with a shorter clock, reset by a call by hand', async () => {
  const { socks, ids } = await makeRoom(server, ['Mira', 'Dev'], { boards: 'random' });
  await startRound(socks[0]);
  const obs = socks[0];
  const byId = { [ids[0]]: socks[0], [ids[1]]: socks[1] };
  // Both stay idle: Mira, Dev, Mira... the first player's second timeout makes them auto-playing.
  const first = obs.room.turnOrder[0];
  await waitFor(() => seat(obs.room, first)?.autoPlaying === true, { timeout: 6000, label: 'auto-playing' });
  // Their next turn runs on the short clock; a call by hand ends auto-playing.
  await waitFor(() => obs.room.turnOrder[obs.room.currentTurnIndex] === first && obs.room.turnTotalMs === 300,
    { timeout: 4000, step: 10, label: 'short clock' });
  const n = Array.from({ length: 25 }, (_, k) => k + 1).find(x => !obs.room.calledNumbers.includes(x));
  const res = await byId[first].call('game:callNumber', { number: n });
  assert.equal(res.success, true, res.error);
  await waitFor(() => seat(obs.room, first)?.autoPlaying === false, { label: 'auto-playing off' });
  const next = obs.room.turnOrder[obs.room.currentTurnIndex];
  assert.equal(obs.room.turnTotalMs, seat(obs.room, next).autoPlaying ? 300 : 800);
});

test('opponents see a count of lines, not which lines', async () => {
  const { socks, ids } = await makeRoom(server, ['Kiran', 'Lata'], { boards: 'same' });
  await startRound(socks[0]);
  const byId = { [ids[0]]: socks[0], [ids[1]]: socks[1] };
  for (const n of [1, 2, 3, 4, 5]) {
    const r = socks[0].room;
    const turnId = r.turnOrder[r.currentTurnIndex];
    const v = r.version;
    const res = await byId[turnId].call('game:callNumber', { number: n });
    assert.equal(res.success, true, res.error);
    await waitFor(() => socks[0].room.version !== v && socks[1].room.version !== v, { label: 'update' });
  }
  await waitFor(() => (seat(socks[0].room, ids[0])?.bingoLines || []).length === 1, { label: 'own line' });
  assert.deepEqual(seat(socks[0].room, ids[0]).bingoLines, ['row-0']);
  assert.deepEqual(seat(socks[0].room, ids[1]).bingoLines, ['line-0']);
  assert.deepEqual(seat(socks[1].room, ids[1]).bingoLines, ['row-0']);
  assert.deepEqual(seat(socks[1].room, ids[0]).bingoLines, ['line-0']);
});

test('the starting seat moves on each round, whoever won', async () => {
  const { socks, ids } = await makeRoom(server, ['Neel', 'Om'], { boards: 'same' });
  const byId = { [ids[0]]: socks[0], [ids[1]]: socks[1] };
  const starters = [];
  for (let round = 0; round < 3; round++) {
    if (round > 0) {
      await wait(1100); // stay under the 30 events a second per socket limit
      const gi = socks[0].room.currentGameIndex;
      const rep = await socks[0].call('game:replay', { gameIndex: gi });
      assert.equal(rep.success, true, rep.error);
      await waitFor(() => socks[0].room.status === 'filling', { label: 'next round set up' });
      for (const s of socks) {
        const r = await s.call('board:submit', { board: ORDERED_BOARD });
        assert.equal(r.success, true, r.error);
      }
    }
    await startRound(socks[0]);
    starters.push(socks[0].room.turnOrder[0]);
    await playOut(byId, socks[0]);
    await waitFor(() => socks[0].room.status === 'finished', { label: 'round over' });
    assert.equal(socks[0].room.gameHistory.at(-1).starterId, starters.at(-1));
  }
  assert.notEqual(starters[1], starters[0]);
  assert.equal(starters[2], starters[0]);
});
