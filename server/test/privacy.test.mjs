import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erasePerson, expireRecords, retentionFromEnv } from '../privacy.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 26);
const DEV = 'device-aaaaaaaaaaaaaaaa';
const OTHER = 'device-bbbbbbbbbbbbbbbb';
const USR = 'usr_0123456789abcdef';
const sub = (endpoint) => ({ endpoint, keys: {} });

const sample = () => ({
  users: { [USR]: { lastSeen: NOW }, usr_other000000: { lastSeen: NOW - 500 * DAY }, usr_admin000000: { isAdmin: true, lastSeen: 1 } },
  daily_unique_users: { '2025-01-01': [USR], '2026-12-25': [USR, 'usr_other000000'] },
  hourly_activity: { '2025-01-01': [1], '2026-12-25': [2] },
  push_subscriptions: { e1: { userId: USR, createdAt: NOW }, e2: { userId: 'usr_other000000', createdAt: NOW - 200 * DAY } },
  soft_launch: { subs: {} },
  friends_data: { profiles: {
    [DEV]: { fid: 'f_a', code: 'ABC234', lastSeen: NOW, friends: ['f_b'], subs: [sub('e1')] },
    [OTHER]: { fid: 'f_b', code: 'XYZ789', lastSeen: NOW - 200 * DAY, friends: ['f_a'], incoming: [{ fid: 'f_a' }], outgoing: [], subs: [sub('e2')] }
  } },
  leaderboard_data: { weeks: { w: { [DEV]: {}, [OTHER]: {} } }, invite: { [DEV]: NOW, [OTHER]: NOW - 500 * DAY } },
  runnerBoard: { weeks: { w: { galirunner: { [DEV]: {}, [OTHER]: {} } } } },
  support_messages: [{ playerId: USR, createdAt: NOW, topic: 'report' }, { playerId: 'usr_other000000', createdAt: NOW - 400 * DAY }],
  rooms: { AB12: { players: { p1: { deviceId: DEV } } } },
  game_rooms: { v: 1, rooms: [{ players: [{ pushDev: DEV }] }] },
  trust_data: {
    rec: { h1: { dev: DEV } }, devs: { [DEV]: { hash: 'h1' } }, moved: {}, blocks: { [OTHER]: [{ dev: DEV }] },
    reports: [{ dev: DEV }, { dev: OTHER }], sanction: {}
  }
});

test('erasing by friend code removes the person everywhere and only them', () => {
  const keys = sample();
  const result = erasePerson(keys, 'abc234');
  assert.deepEqual(result.ids.sort(), [DEV, USR].sort());
  assert.doesNotMatch(JSON.stringify(keys), new RegExp(`${DEV}|${USR}|f_a|"e1"`));
  assert.ok(keys.friends_data.profiles[OTHER]);
  assert.ok(keys.users.usr_other000000);
  assert.equal(keys.support_messages.length, 1);
  assert.equal(Object.keys(keys.runnerBoard.weeks.w.galirunner).length, 1);
  assert.deepEqual(keys.trust_data.reports, [{ dev: OTHER }]);
  assert.ok(result.changed.includes('game_rooms'));
});

test('erasing by device id or usr_ id finds the linked records; bad ids are refused', () => {
  for (const id of [DEV, USR]) {
    const keys = sample();
    erasePerson(keys, id);
    assert.equal(keys.users[USR], undefined);
    assert.equal(keys.friends_data.profiles[DEV], undefined);
  }
  assert.throws(() => erasePerson(sample(), 'usr_anonymous'));
  assert.throws(() => erasePerson(sample(), 'x'));
  assert.equal(erasePerson(sample(), 'QQQQQQ').notFound, true);
});

test('default expiry keeps users forever and drops old records', () => {
  const keys = sample();
  const days = retentionFromEnv({});
  assert.equal(days.users, 0);
  expireRecords(keys, days, NOW);
  assert.equal(Object.keys(keys.users).length, 3);
  assert.deepEqual(Object.keys(keys.daily_unique_users), ['2026-12-25']);
  assert.deepEqual(Object.keys(keys.hourly_activity), ['2026-12-25']);
  assert.deepEqual(Object.keys(keys.push_subscriptions), ['e1']);
  assert.deepEqual(keys.friends_data.profiles[OTHER].subs, []);
  assert.deepEqual(Object.keys(keys.leaderboard_data.invite), [DEV]);
  assert.equal(keys.support_messages.length, 1);
});

test('RETENTION_DAYS prunes inactive users but not admins; 0 switches a limit off', () => {
  const keys = sample();
  expireRecords(keys, retentionFromEnv({ RETENTION_DAYS: '180' }), NOW);
  assert.deepEqual(Object.keys(keys.users).sort(), [USR, 'usr_admin000000'].sort());
  const all = sample();
  const off = retentionFromEnv({ STATS_RETENTION_DAYS: '0', PUSH_RETENTION_DAYS: '0', INVITE_RETENTION_DAYS: '0', SUPPORT_RETENTION_DAYS: '0' });
  assert.deepEqual(expireRecords(all, off, NOW).changed, []);
});
