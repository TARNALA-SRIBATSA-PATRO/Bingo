// Unit tests for the play streak (India day boundaries) and the achievement rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { istDayKey, previousDayKey, computeStreak, longestRun, streakBonusWins, addDay, nextMilestone } from '../src/utils/streak.js';
import { evaluateAchievements, newlyUnlocked, ACHIEVEMENTS } from '../src/utils/achievements.js';

test('istDayKey: the day changes at midnight in India (18:30 UTC)', () => {
  assert.equal(istDayKey(Date.parse('2026-12-17T18:29:59Z')), '2026-12-17');
  assert.equal(istDayKey(Date.parse('2026-12-17T18:30:00Z')), '2026-12-18');
  assert.equal(istDayKey(Date.parse('2026-12-31T18:30:00Z')), '2027-01-01');
  assert.equal(istDayKey(Date.parse('2027-01-01T00:00:00Z')), '2027-01-01');
});

test('previousDayKey crosses months, years and leap days', () => {
  assert.equal(previousDayKey('2027-01-01'), '2026-12-31');
  assert.equal(previousDayKey('2028-03-01'), '2028-02-29');
  assert.equal(previousDayKey('2026-03-01'), '2026-02-28');
});

test('computeStreak: ends today, or yesterday when today has no round yet', () => {
  const days = ['2026-12-14', '2026-12-15', '2026-12-16'];
  assert.equal(computeStreak(days, '2026-12-16'), 3);
  assert.equal(computeStreak(days, '2026-12-17'), 3); // not played today yet: still alive
  assert.equal(computeStreak(days, '2026-12-18'), 0); // a whole day missed
  assert.equal(computeStreak([...days, '2026-12-17'], '2026-12-17'), 4);
  assert.equal(computeStreak(['2026-12-10', '2026-12-12'], '2026-12-12'), 1);
  assert.equal(computeStreak([], '2026-12-12'), 0);
});

test('computeStreak across the India midnight boundary', () => {
  // Rounds at 23:50 and 00:10 India time are two different days.
  const a = istDayKey(Date.parse('2026-12-16T18:20:00Z'));
  const b = istDayKey(Date.parse('2026-12-16T18:40:00Z'));
  assert.deepEqual([a, b], ['2026-12-16', '2026-12-17']);
  assert.equal(computeStreak([a, b], b), 2);
});

test('longestRun, addDay and the streak bonus', () => {
  assert.equal(longestRun(['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06']), 3);
  let rec = { days: [], best: 0 };
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03']) rec = addDay(rec, d);
  assert.deepEqual(rec, { days: ['2026-12-01', '2026-12-02', '2026-12-03'], best: 3 });
  // Best is kept when old days fall out of the window.
  assert.equal(addDay({ days: [], best: 9 }, '2026-12-20').best, 9);
  assert.equal(streakBonusWins(0), 0);
  assert.equal(streakBonusWins(2), 0);
  assert.equal(streakBonusWins(3), 2);
  assert.equal(streakBonusWins(7), 5);
  assert.equal(streakBonusWins(29), 5);
  assert.equal(streakBonusWins(30), 15);
  assert.equal(nextMilestone(0).days, 3);
  assert.equal(nextMilestone(7).days, 30);
  assert.equal(nextMilestone(30), null);
});

const R = (result, extra = {}) => ({ result, mode: 'multiplayer', calls: 20, at: 1, ...extra });
const done = (ctx) => Object.fromEntries(evaluateAchievements(ctx).map(a => [a.id, a.done]));

test('achievements: nothing for no rounds', () => {
  const d = done({ rounds: [] });
  assert.equal(ACHIEVEMENTS.length, 10);
  assert.ok(Object.values(d).every(v => v === false));
});

test('achievements: first win, quick finish, hat trick', () => {
  assert.equal(done({ rounds: [R('loss')] })['first-win'], false);
  assert.equal(done({ rounds: [R('win')] })['first-win'], true);
  assert.equal(done({ rounds: [R('win', { calls: 16 })] })['quick-win'], false);
  assert.equal(done({ rounds: [R('win', { calls: 15 })] })['quick-win'], true);
  assert.equal(done({ rounds: [R('loss', { calls: 10 })] })['quick-win'], false);
  assert.equal(done({ rounds: [R('win'), R('win'), R('loss'), R('win')] })['three-row'], false);
  assert.equal(done({ rounds: [R('win'), R('win'), R('draw'), R('win')] })['three-row'], false);
  assert.equal(done({ rounds: [R('loss'), R('win'), R('win'), R('win')] })['three-row'], true);
  const prog = evaluateAchievements({ rounds: [R('win'), R('win')] }).find(a => a.id === 'three-row');
  assert.equal(prog.progress, 2);
});

test('achievements: bots, including quick match computer opponents', () => {
  assert.equal(done({ rounds: [R('win', { mode: 'bot-intermediate' })] })['beat-pro'], false);
  assert.equal(done({ rounds: [R('loss', { mode: 'bot-pro' })] })['beat-pro'], false);
  // A disguised quick match bot is recorded as bot-<level> by useGameFeedback.
  assert.equal(done({ rounds: [R('win', { mode: 'bot-pro' })] })['beat-pro'], true);
  // Bot rounds do not count as multiplayer.
  const bots = Array.from({ length: 12 }, () => R('win', { mode: 'bot-beginner' }));
  assert.equal(done({ rounds: bots })['multi-10'], false);
});

test('achievements: modes, multiplayer count, host, daily, friend', () => {
  assert.equal(done({ rounds: [R('win', { gameMode: 'blitz' })] })['blitz-win'], true);
  assert.equal(done({ rounds: [R('loss', { gameMode: 'blitz' })] })['blitz-win'], false);
  assert.equal(done({ rounds: [R('win', { gameMode: 'pattern' })] })['pattern-win'], true);
  const nine = Array.from({ length: 9 }, () => R('loss'));
  assert.equal(done({ rounds: [...nine, R('left')] })['multi-10'], false); // leaving does not count
  assert.equal(done({ rounds: [...nine, R('draw')] })['multi-10'], true);
  assert.equal(done({ rounds: [R('win', { host: true })] })['host-win'], true);
  assert.equal(done({ rounds: [R('win', { host: true, mode: 'bot-pro' })] })['host-win'], false);
  assert.equal(done({ rounds: [R('loss', { host: true })] })['host-win'], false);
  assert.equal(done({ rounds: [], dailyStreak: 6 })['daily-7'], false);
  assert.equal(done({ rounds: [], dailyStreak: 7 })['daily-7'], true);
  assert.equal(done({ rounds: [], friendAdded: true }).friend, true);
});

test('newlyUnlocked skips what is already unlocked', () => {
  const ev = evaluateAchievements({ rounds: [R('win', { calls: 12 })] });
  assert.deepEqual(newlyUnlocked(ev, {}).sort(), ['first-win', 'quick-win']);
  assert.deepEqual(newlyUnlocked(ev, { 'first-win': 1 }), ['quick-win']);
});
