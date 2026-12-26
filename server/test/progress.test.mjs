import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../progress.js';
import {
  DAILY_GAMES, HARD_CAP, capXp, dailyPlan, dailySetupArgs, gameXp, goalsFor, levelOf, replayDaily,
  shiftDay, streakOf,
} from '../../games/progressRules.js';
import { GAMES } from '../../games/registry.js';

const DEVICE = 'device-aaaaaaaaaaaa';
const NOW = Date.parse('2026-12-26T06:00:00Z');
const make = (extra = {}) => createProgress({ load: () => undefined, save: () => {}, now: () => NOW, ...extra });

test('levels run from 1 to 100', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: 60 });
  assert.equal(levelOf(60).level, 2);
  assert.equal(levelOf(1e9).level, 100);
});

test('computer games give less and less, short ones nothing, and a day is capped', () => {
  const g = { source: 'bot', outcome: 'win', difficulty: 'medium', durationMs: 120000 };
  assert.ok(gameXp(g) < gameXp({ ...g, source: 'online' }));
  assert.ok(gameXp({ ...g, earlier: 20 }) < gameXp(g));
  assert.equal(gameXp({ ...g, durationMs: 5000 }), 0);
  assert.equal(capXp(HARD_CAP, 25), 0);
});

test('three different goals every day', () => {
  for (let i = 0; i < 20; i += 1) assert.equal(new Set(goalsFor(shiftDay('2026-12-01', i)).map((x) => x.id)).size, 3);
});

test('streak forgives one missed day in a week, not two', () => {
  const today = '2026-12-26';
  const at = (...n) => n.map((k) => shiftDay(today, -k));
  assert.equal(streakOf(at(1, 2, 4, 5), today).current, 4);
  assert.equal(streakOf(at(1, 3, 5), today).current, 2);
  assert.equal(streakOf(at(3, 4), today).current, 0);
});

test('a room counts for the people at it, computer results are recorded, goals pay out', () => {
  const p = make();
  p.recordRoom({ gameId: 'chess', startedAt: NOW - 120000, result: { winners: ['a'], draw: false }, players: [
    { id: 'a', deviceId: DEVICE }, { id: 'b', deviceId: 'device-bbbbbbbbbbbb' }] });
  assert.ok(p.view(DEVICE).xp > p.view('device-bbbbbbbbbbbb').xp);
  for (const gameId of ['ludo', 'snakes']) p.recordOffline(DEVICE, { gameId, outcome: 'win', difficulty: 'hard', durationMs: 90000 });
  const v = p.view(DEVICE);
  assert.equal(v.streak.current, 1);
  assert.ok(v.goals.some((g) => g.progress >= g.n));
  assert.equal(p.record(DEVICE, { gameId: 'nope', outcome: 'win', source: 'bot', durationMs: 90000 }), 0);
});

test('Bingo reports are limited in time', () => {
  const p = make();
  assert.equal(p.reportBingo(DEVICE, { result: 'win', vsBot: true }), true);
  assert.equal(p.reportBingo(DEVICE, { result: 'win', vsBot: true }), false);
});

test('every daily puzzle deals the same for everyone', async () => {
  for (const { gameId } of DAILY_GAMES) {
    const rules = (await GAMES[gameId].rules()).default;
    const day = '2026-12-26';
    const view = () => JSON.stringify(rules.view(rules.setup(dailySetupArgs(day)), 'me'));
    assert.equal(view(), view(), gameId);
    assert.equal(replayDaily(rules, day, [{ type: 'resign' }]), false, gameId);
  }
});

test('the daily challenge only counts a solve the server can replay', async () => {
  let day = '2026-12-26';
  while (dailyPlan(day).gameId !== 'lightsout') day = shiftDay(day, 1);
  const rules = (await GAMES.lightsout.rules()).default;
  const args = dailySetupArgs(day);
  let state = rules.setup(args);
  const moves = [];
  for (let i = 0; i < 200 && state.phase !== 'over'; i += 1) {
    state = rules.apply(state, 'me', { type: 'hint' }, args);
    const move = state.boards.me.hint;
    moves.push({ type: 'hint' }, move);
    state = rules.apply(state, 'me', move, args);
  }
  const p = make({ now: () => Date.parse(`${day}T06:00:00Z`) });
  assert.equal(await p.submitDaily(DEVICE, day, moves.slice(0, -1)), false);
  assert.equal(await p.submitDaily(DEVICE, day, moves), true);
  const xp = p.view(DEVICE).xp;
  assert.ok(xp >= 80);
  assert.equal(await p.submitDaily(DEVICE, day, moves), true);
  assert.equal(p.view(DEVICE).xp, xp);
});
