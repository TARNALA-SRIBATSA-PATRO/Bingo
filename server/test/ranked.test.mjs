// Ranked play (server/ranked.js): Glicko-2 math, tiers, placements, seasons, pairing by rating,
// abuse rules, persistence, privacy, and a ranked quick match over real sockets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  glicko2, tierOf, cardOf, pairwise, windowFor, pickRankedGroup, createRanked, seasonOf, seasonEndsAt, inflateRd,
  PLACEMENTS, SEASON_PLACEMENTS, PAIR_DAY_MAX, DAILY_MAX, eraseRankedDevice
} from '../ranked.js';
import { erasePerson } from '../privacy.js';
import { FIELD_TO_KEY } from '../backupStore.js';
import { startServer, waitFor } from './helpers.mjs';

const DEV = (n) => `device-${String(n).padStart(16, '0')}`;
const T0 = Date.UTC(2026, 11, 26, 6); // 26 Dec 2026, India

test('Glicko-2 matches Glickman\'s worked example', () => {
  const out = glicko2({ r: 1500, rd: 200, vol: 0.06 }, [
    { r: 1400, rd: 30, s: 1 }, { r: 1550, rd: 100, s: 0 }, { r: 1700, rd: 300, s: 0 }
  ]);
  assert.ok(Math.abs(out.r - 1464.06) < 0.1, String(out.r));
  assert.ok(Math.abs(out.rd - 151.52) < 0.1, String(out.rd));
  assert.ok(Math.abs(out.vol - 0.05999) < 0.0001, String(out.vol));
});

test('wins raise, losses lower, upsets move more, time away widens the deviation', () => {
  const me = { r: 1500, rd: 100, vol: 0.06 };
  const beatEqual = glicko2(me, [{ r: 1500, rd: 100, s: 1 }]).r - 1500;
  const beatStrong = glicko2(me, [{ r: 1800, rd: 100, s: 1 }]).r - 1500;
  assert.ok(beatEqual > 0 && beatStrong > beatEqual);
  assert.ok(glicko2(me, [{ r: 1500, rd: 100, s: 0 }]).r < 1500);
  assert.ok(Math.abs(glicko2(me, [{ r: 1500, rd: 100, s: 0.5 }]).r - 1500) < 0.01);
  assert.ok(inflateRd(60, 0.06, 365) > 150);
  assert.equal(inflateRd(60, 0.06, 0), 60);
});

test('tiers and divisions, and cards hide the rating', () => {
  assert.deepEqual([tierOf(1000).tier, tierOf(1399).tier, tierOf(1400).tier, tierOf(1560).tier, tierOf(1720).tier, tierOf(2100).tier],
    ['bronze', 'bronze', 'silver', 'gold', 'platinum', 'diamond']);
  assert.equal(tierOf(1400).div, 3);
  assert.equal(tierOf(1460).div, 2);
  assert.equal(tierOf(1549).div, 1);
  assert.equal(tierOf(1900).div, null);
  assert.equal(tierOf(1425).pct, 50);
  const placing = cardOf({ r: 1600, rd: 300, n: 2, pl: PLACEMENTS });
  assert.equal(placing.placed, false);
  assert.equal(placing.tier, undefined);
  const placed = cardOf({ r: 1600, rd: 120, n: PLACEMENTS, pl: PLACEMENTS, peak: tierOf(1600).idx });
  assert.equal(placed.tier, 'gold');
  assert.equal(placed.r, undefined, 'no rating number leaves the server');
});

test('pairwise outcomes from finishing order', () => {
  const out = pairwise({ a: 1, b: 2, c: 2, d: 3 });
  assert.deepEqual(out.a.map(o => o.s), [1, 1, 1]);
  assert.deepEqual(out.b.map(o => o.s), [0, 0.5, 1]);
  assert.deepEqual(out.d.map(o => o.s), [0, 0, 0]);
});

test('pairing window widens with the wait and respects canPair', () => {
  assert.ok(windowFor(30000) > windowFor(0));
  const now = 100000;
  const list = [
    { id: 'a', r: 1500, since: now },
    { id: 'far', r: 1900, since: now },
    { id: 'near', r: 1560, since: now }
  ];
  assert.deepEqual(pickRankedGroup(list, { now }).map(e => e.id), ['a', 'near']);
  assert.equal(pickRankedGroup([list[0], list[1]], { now }), null, 'too far apart at first');
  const later = pickRankedGroup([{ ...list[0], since: now - 40000 }, list[1]], { now });
  assert.deepEqual(later.map(e => e.id), ['a', 'far'], 'after a long wait the window reaches');
  assert.equal(pickRankedGroup(list.slice(0, 1).concat(list[2]), { now, canPair: () => false }), null);
});

function harness(opts = {}) {
  let t = T0;
  let saved;
  const r = createRanked({ load: () => saved, save: (d) => { saved = JSON.parse(JSON.stringify(d)); }, now: () => t, minGameMs: 20000, ...opts });
  const room = (devs, { winner = 0, draw = false, left = [], ip = (i) => `10.0.0.${i}` } = {}) => {
    const group = devs.map((d, i) => ({ playerId: `p${i}`, deviceId: d, ip: ip(i), name: `P${i}` }));
    return {
      gameId: 'chess', round: 1, status: 'playing', ranked: r.roomInfo(group),
      players: group.map((g, i) => ({ id: g.playerId, isBot: false, left: left.includes(i) })),
      result: { winners: draw ? [] : [`p${winner}`], draw }
    };
  };
  return { r, room, tick: (ms) => { t += ms; }, at: (v) => { t = v; }, saved: () => saved, reload: () => createRanked({ load: () => saved, save: () => {}, now: () => t }) };
}

test('placements, then a tier; ratings persist across a reload', () => {
  const h = harness();
  let last;
  for (let i = 0; i < PLACEMENTS; i++) {
    const rm = h.room([DEV(1), DEV(2 + i)]);
    rm.status = 'finished';
    last = h.r.recordRoom(rm, 60000);
    assert.equal(last.p0.rated, true);
    if (i < PLACEMENTS - 1) assert.equal(last.p0.after.placed, false);
  }
  assert.equal(last.p0.after.placed, true);
  assert.ok(['gold', 'platinum', 'diamond'].includes(last.p0.after.tier), 'five straight wins place high');
  assert.equal(last.p1.after.placed, false, 'the losers are still placing');
  const again = h.reload();
  assert.equal(again.me(DEV(1), 'chess').card.tier, last.p0.after.tier);
  assert.equal(again.me(DEV(1), 'chess').card.w, PLACEMENTS);
  const board = again.board('chess', DEV(1));
  assert.equal(board.rows.length, 1, 'only placed players are listed');
  assert.equal(board.mine.rank, 1);
  assert.equal(board.rows[0].r, undefined);
});

test('short games, bots, error results and rematches do not count', () => {
  const h = harness();
  const short = h.room([DEV(1), DEV(2)]);
  assert.equal(h.r.recordRoom(short, 5000).p0.reason, 'short');
  const bot = h.room([DEV(1), DEV(2)]);
  bot.players.push({ id: 'b', isBot: true });
  assert.equal(h.r.recordRoom(bot, 60000).p0.reason, 'bot');
  const err = h.room([DEV(1), DEV(2)]);
  err.result.reason = 'error';
  assert.equal(h.r.recordRoom(err, 60000).p0.reason, 'error');
  const rematch = h.room([DEV(1), DEV(2)]);
  rematch.round = 2;
  assert.deepEqual(h.r.recordRoom(rematch, 60000), {});
  const once = h.room([DEV(1), DEV(2)]);
  assert.equal(h.r.recordRoom(once, 60000).p0.rated, true);
  assert.deepEqual(h.r.recordRoom(once, 60000), {}, 'a room is rated once');
  assert.equal(h.r.me(DEV(1), 'chess').card.played, 1);
});

test('the same pair counts at most PAIR_DAY_MAX times a day; the cap resets next day', () => {
  const h = harness();
  for (let i = 0; i < PAIR_DAY_MAX; i++) assert.equal(h.r.recordRoom(h.room([DEV(1), DEV(2)]), 60000).p0.rated, true);
  assert.equal(h.r.canPair({ deviceId: DEV(1) }, { deviceId: DEV(2) }, 'chess'), false);
  assert.equal(h.r.recordRoom(h.room([DEV(1), DEV(2)]), 60000).p0.reason, 'pair');
  h.tick(24 * 3600000);
  assert.equal(h.r.canPair({ deviceId: DEV(1) }, { deviceId: DEV(2) }, 'chess'), true);
});

test('same device or network is never paired; no device id, no ranked', () => {
  const h = harness();
  assert.equal(h.r.canPair({ deviceId: DEV(1), ip: '1.1.1.1' }, { deviceId: DEV(1), ip: '2.2.2.2' }, 'chess'), false);
  assert.equal(h.r.canPair({ deviceId: DEV(1), ip: '1.1.1.1' }, { deviceId: DEV(2), ip: '1.1.1.1' }, 'chess'), false);
  assert.equal(h.r.canPair({ deviceId: DEV(1), ip: '1.1.1.1' }, { deviceId: DEV(2), ip: '2.2.2.2' }, 'chess'), true);
  assert.equal(h.r.queueCheck('short').code, 'ranked-device');
  assert.equal(h.r.rankable('chess'), true);
  assert.equal(h.r.rankable('truthdare'), false);
});

test('leaving mid-game is a loss at once; the stayer wins at the end; leavers get a cooldown', () => {
  const h = harness();
  const rm = h.room([DEV(1), DEV(2)], { winner: 1, left: [0] });
  const up = h.r.noteLeave(rm, { id: 'p0' }, 60000);
  assert.equal(up.rated, true);
  assert.equal(up.outcome, 'loss');
  assert.equal(up.reason, 'left');
  rm.status = 'finished';
  const end = h.r.recordRoom(rm, 61000);
  assert.equal(end.p0, undefined, 'the leaver is not rated twice');
  assert.equal(end.p1.outcome, 'win');
  assert.equal(h.r.me(DEV(1), 'chess').card.l, 1);
  // A quick leave still costs the leaver, but gives the other side nothing.
  const quick = h.room([DEV(1), DEV(3)], { left: [0], winner: 1 });
  assert.equal(h.r.noteLeave(quick, { id: 'p0' }, 3000).outcome, 'loss');
  quick.status = 'finished';
  assert.equal(h.r.recordRoom(quick, 4000).p1.reason, 'short');
  assert.equal(h.r.queueCheck(DEV(1)).code, 'ranked-cooldown');
  h.tick(6 * 60000);
  assert.equal(h.r.queueCheck(DEV(1)), null, 'two leaves: five minutes');
});

test('a daily limit on rated games per device', () => {
  const h = harness();
  const d = h.r.data();
  d.daily[DEV(1)] = DAILY_MAX;
  assert.equal(h.r.queueCheck(DEV(1)).code, 'ranked-limit');
  assert.equal(h.r.recordRoom(h.room([DEV(1), DEV(2)]), 60000).p0.reason, 'limit');
});

test('multi-player rooms rate every pair from finishing order', () => {
  const h = harness();
  const rm = h.room([DEV(1), DEV(2), DEV(3), DEV(4)], { winner: 2 });
  const out = h.r.recordRoom(rm, 60000);
  assert.equal(out.p2.outcome, 'win');
  for (const id of ['p0', 'p1', 'p3']) assert.equal(out[id].outcome, 'loss');
});

test('a new season keeps the best tier, pulls ratings back and asks for placements again', () => {
  const h = harness();
  for (let i = 0; i < PLACEMENTS + 3; i++) h.r.recordRoom(h.room([DEV(1), DEV(10 + i)]), 60000);
  const before = h.r.me(DEV(1), 'chess').card;
  assert.equal(before.placed, true);
  assert.equal(seasonOf(T0), '2026-S4');
  h.at(seasonEndsAt(T0) + 1000);
  assert.equal(seasonOf(seasonEndsAt(T0) + 1000), '2027-S1');
  const after = h.r.me(DEV(1), 'chess');
  assert.equal(after.card.placed, false);
  assert.equal(after.card.need, SEASON_PLACEMENTS);
  assert.equal(after.past['2026-S4'].chess.tier, before.peak.tier);
  assert.equal(h.r.board('chess', DEV(1)).rows.length, 0);
});

test('storage: key wired for backups; privacy erase removes the device', () => {
  assert.equal(FIELD_TO_KEY.rankedData, 'ranked_data');
  const h = harness();
  h.r.recordRoom(h.room([DEV(1), DEV(2)]), 60000);
  const keys = { ranked_data: h.saved() };
  erasePerson(keys, DEV(1));
  assert.equal(keys.ranked_data.players[DEV(1)], undefined);
  assert.ok(keys.ranked_data.players[DEV(2)]);
  assert.doesNotMatch(JSON.stringify(keys.ranked_data), new RegExp(DEV(1)));
  assert.equal(eraseRankedDevice(keys.ranked_data, DEV(2)), 1);
  // Corrupt saves load clean.
  const bad = createRanked({ load: () => ({ v: 1, players: { nope: 1, [DEV(5)]: { g: { chess: 1, zzz: {} } } } }), save: () => {} });
  assert.deepEqual(Object.keys(bad.data().players), [DEV(5)]);
  assert.deepEqual(Object.keys(bad.data().players[DEV(5)].g), []);
});

// ---- over real sockets -------------------------------------------------------------------------
const FAKE_GAME = `
export default {
  id: 'fake', minPlayers: 2, maxPlayers: 2, options: {},
  setup({ players, now }) { return { players, total: 0, turn: 0, at: now, winner: null }; },
  view(s) { return { players: s.players, total: s.total, turn: s.players[s.turn], winner: s.winner }; },
  actors(s) { return s.winner ? [] : [s.players[s.turn]]; },
  validate(s, p, m) { return s.winner ? 'game-over' : s.players[s.turn] !== p ? 'not-your-turn' : (m && [1, 2, 3].includes(m.n) ? null : 'bad-move'); },
  apply(s, p, m, { now }) { const total = s.total + m.n; return { ...s, total, turn: (s.turn + 1) % 2, at: now, winner: total >= 4 ? p : null }; },
  result(s) { return s.winner ? { winners: [s.winner], draw: false, scores: {} } : null; },
  removePlayer(s, p) { return { ...s, winner: s.players.find(x => x !== p) || null }; }
};
export function botMove() { return { move: { n: 1 }, thinkMs: 30 }; }
`;

let server;
let dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khelo-ranked-'));
  const file = path.join(dir, 'fake.mjs');
  fs.writeFileSync(file, FAKE_GAME);
  server = await startServer({ KHELO_TEST_GAME: file, KHELO_RANKED_SAME_IP: '1', KHELO_RANKED_MIN_MS: '0', KHELO_RANKED_FALLBACK_MS: '900', KHELO_QUICK_BOT_MS: '600' });
});
after(async () => {
  await server?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

const frame = (s) => s.received('g:room').at(-1);

test('ranked quick match: two people paired, result rated, leaver loses, rank:me and rank:board', async () => {
  const a = server.client();
  const b = server.client();
  await Promise.all([a.ready, b.ready]);
  const qa = await a.call('g:quick', { gameId: 'fake', name: 'Asha', deviceId: DEV(101), ranked: true });
  assert.equal(qa.success, true, JSON.stringify(qa));
  assert.equal(qa.ranked, true);
  await b.call('g:quick', { gameId: 'fake', name: 'Ravi', deviceId: DEV(102), ranked: true });
  await waitFor(() => a.received('g:matched').length && b.received('g:matched').length, { label: 'ranked matched' });
  assert.equal(a.received('g:matched')[0].ranked, true);
  await waitFor(() => frame(a)?.status === 'playing', { label: 'playing' });
  for (let i = 0; i < 10 && frame(a).status === 'playing'; i++) {
    const f = frame(a);
    const mover = f.view.turn === f.you ? a : b;
    await mover.call('g:move', { move: { n: 1 } });
    await waitFor(() => frame(a).seq > f.seq, { label: 'next frame' });
  }
  await waitFor(() => a.received('rank:update').length && b.received('rank:update').length, { label: 'rank updates' });
  const ua = a.received('rank:update')[0];
  assert.equal(ua.rated, true);
  assert.equal(ua.after.placed, false);
  assert.equal(ua.after.played, 1);
  const me = await a.call('rank:me', { deviceId: DEV(101), gameId: 'fake' });
  assert.equal(me.success, true);
  assert.equal(me.card.played, 1);
  assert.equal((await a.call('rank:board', { deviceId: DEV(101), gameId: 'nope' })).success, false);

  // A second ranked game (new players, so their ratings sit close): one side leaves mid-game.
  await a.call('g:leave');
  await b.call('g:leave');
  await a.call('g:quick', { gameId: 'fake', name: 'Asha', deviceId: DEV(104), ranked: true });
  await b.call('g:quick', { gameId: 'fake', name: 'Ravi', deviceId: DEV(105), ranked: true });
  await waitFor(() => a.received('g:matched').length > 1 && b.received('g:matched').length > 1, { label: 'matched again' });
  await waitFor(() => frame(a)?.status === 'playing' && frame(a).round === 1 && frame(a).code === a.received('g:matched')[1].code, { label: 'second game' });
  const nA = a.received('rank:update').length;
  await a.call('g:leave');
  await waitFor(() => a.received('rank:update').length > nA, { label: 'leaver update' });
  assert.equal(a.received('rank:update').at(-1).outcome, 'loss');
  assert.equal(a.received('rank:update').at(-1).reason, 'left');
  await b.call('g:leave');
  a.close?.(); b.close?.();
});

test('ranked: a game that is not ranked is refused; alone, the queue falls back to a casual game', async () => {
  const c = server.client();
  await c.ready;
  const no = await c.call('g:quick', { gameId: 'fake', name: 'Nida', ranked: true });
  assert.equal(no.code, 'ranked-device');
  const ok = await c.call('g:quick', { gameId: 'fake', name: 'Nida', deviceId: DEV(103), ranked: true });
  assert.equal(ok.success, true);
  await waitFor(() => c.received('g:matched').length, { timeout: 5000, label: 'fallback' });
  const m = c.received('g:matched')[0];
  assert.equal(m.ranked, false);
  assert.equal(m.casualFallback, true);
  await c.call('g:leave');
});
