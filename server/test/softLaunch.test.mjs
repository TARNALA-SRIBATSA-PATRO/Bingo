// Soft launch of the new games to Bingo's push subscribers (softLaunch.js), in process with a
// stubbed web-push sender and a fixed clock: off by default, the daily rollout by subscriber
// bucket, sending hours, the 48 h gap, at most three pushes each with a different game, the stop
// after a game other than Bingo, language, clicks, and expired subscriptions.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-softlaunch-'));
process.env.BINGO_DATA_DIR = dataDir;
delete process.env.DATABASE_URL;

let store;
let sl;
let sender;
const sent = [];
before(async () => {
  store = await import('../analyticsStore.js');
  await store.storeReady;
  sender = await import('../pushSender.js');
  sender.__setPushSender(async (sub, payload) => {
    if (sub.endpoint.includes('gone')) { const e = new Error('gone'); e.statusCode = 410; throw e; }
    sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  });
  sl = await import('../softLaunch.js');
});
after(() => { sl?.__setNow(null); setTimeout(() => process.exit(), 200); });

const HOUR = 3600 * 1000;
const T0 = Date.parse('2030-01-10T11:00:00+05:30'); // 11:00 IST
const N = 300;
const endpoints = Array.from({ length: N }, (_, i) => `https://push.example.test/sub-${i}`);
const sub = (endpoint) => ({ endpoint, keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } });
const sentTo = (endpoint) => sent.filter(s => s.endpoint === endpoint);

test('off by default: nothing is sent and the status says so', async () => {
  for (const [i, e] of endpoints.entries()) store.savePushSubscription({ userId: `u${i}`, subscription: sub(e), lang: i % 3 === 0 ? 'hi' : 'en' });
  sl.__setNow(T0);
  const st = sl.softLaunchStatus();
  assert.equal(st.enabled, false);
  assert.equal(st.subscribers, N);
  const r = await sl.runCampaign(T0);
  assert.equal(r.sent, 0);
  assert.equal(sent.length, 0);
});

test('day one: only the first slice of subscribers (stable buckets), in their language, one game each', async () => {
  sl.__setNow(T0);
  const st = sl.updateSoftLaunch({ enabled: true, percentPerDay: 10 }, T0);
  assert.equal(st.enabled, true);
  assert.equal(st.rolloutPercent, 10);
  const r = await sl.runCampaign(T0);
  const expected = endpoints.filter(e => sl.bucketOf(e) < 10);
  assert.ok(expected.length > 5 && expected.length < 60, `slice size ${expected.length}`);
  assert.equal(r.sent, expected.length);
  assert.deepEqual(new Set(sent.map(s => s.endpoint)), new Set(expected));
  for (const s of sent) {
    const i = endpoints.indexOf(s.endpoint);
    const p = s.payload;
    assert.equal(p.kind, 'intro');
    assert.match(p.url, /^\/play\/[a-z0-9]+$/);
    assert.match(p.pushId, /^sl_[a-z0-9]+_1$/);
    assert.equal(p.lang, i % 3 === 0 ? 'hi' : 'en');
    if (p.lang === 'hi') assert.match(p.title, /खेल मंडी पर नया/);
    else assert.match(p.title, /^New on Khel Mandi: /);
    assert.ok(!/!/.test(p.title + p.body), 'plain copy');
  }
  // The spotlight is spread over the games, not one game for everyone.
  assert.ok(new Set(sent.map(s => s.payload.url)).size >= 3);
});

test('no second push inside 48 hours, none outside 10:00-21:00 IST', async () => {
  const before = sent.length;
  assert.equal((await sl.runCampaign(T0 + 2 * HOUR)).sent, 0, 'same day: the gap holds and nobody new is in the slice yet');
  const night = Date.parse('2030-01-12T22:30:00+05:30');
  const r = await sl.runCampaign(night);
  assert.equal(r.sent, 0);
  assert.equal(r.outsideHours, true);
  const early = Date.parse('2030-01-12T09:30:00+05:30');
  assert.equal((await sl.runCampaign(early)).sent, 0);
  assert.equal(sent.length, before);
});

test('two days on: the slice grows; the first group gets a different game; a new subscriber stays out', async () => {
  const first = new Set(sent.map(s => s.endpoint));
  const t = T0 + 48 * HOUR; // day 3: 30 percent
  sl.__setNow(t);
  // Subscribed after the campaign started: a player who has seen the new hub.
  store.savePushSubscription({ userId: 'late', subscription: sub('https://push.example.test/late-zz'), lang: 'en' });
  const lateItem = store.getPushSubscription('https://push.example.test/late-zz');
  lateItem.createdAt = T0 + HOUR;
  assert.equal(sl.blockReason({ ...sl.softLaunchStatus(t), subs: {}, startedAt: T0, enabled: true }, lateItem, t), 'new-subscriber');
  // One of the first group played Ludo meanwhile.
  const played = [...first][0];
  assert.equal(store.updatePushSubscription({ endpoint: played, playedOther: true }), true);

  const before = sent.length;
  await sl.runCampaign(t);
  const now = sent.slice(before);
  assert.equal(sl.rolloutPercent({ startedAt: T0, percentPerDay: 10 }, t), 30);
  assert.ok(now.every(s => sl.bucketOf(s.endpoint) < 30));
  assert.ok(!now.some(s => s.endpoint === played), 'stopped after playing another game');
  assert.ok(!now.some(s => s.endpoint.includes('late')), 'new subscribers are not part of it');
  for (const e of first) {
    if (e === played) continue;
    const mine = sentTo(e);
    assert.equal(mine.length, 2);
    assert.notEqual(mine[0].payload.url, mine[1].payload.url, 'a different game each time');
    assert.match(mine[1].payload.pushId, /_2$/);
  }
});

test('at most three pushes per subscriber, each a different game', async () => {
  for (let d = 4; d <= 12; d += 2) await sl.runCampaign(T0 + d * 24 * HOUR);
  const per = new Map();
  for (const s of sent) per.set(s.endpoint, [...(per.get(s.endpoint) || []), s.payload.url]);
  assert.ok([...per.values()].some(list => list.length === 3));
  for (const [e, list] of per) {
    assert.ok(list.length <= 3, `${e}: ${list.length}`);
    assert.equal(new Set(list).size, list.length, 'never the same game twice');
  }
  const st = sl.softLaunchStatus(T0 + 12 * 24 * HOUR);
  assert.equal(st.rolloutPercent, 100);
  assert.ok(st.finished > 0);
  assert.equal(st.totals.sent, sent.length);
  assert.ok(st.totals.byStep[2] > 0);
});

test('clicks on intro pushes are counted per game; other push ids are not', () => {
  const before = sl.softLaunchStatus().totals.clicks;
  assert.equal(sl.noteSoftLaunchClick('sl_ludo_1'), true);
  assert.equal(sl.noteSoftLaunchClick('push_123_abc'), false);
  const st = sl.softLaunchStatus();
  assert.equal(st.totals.clicks, before + 1);
  assert.equal(st.totals.clicksByGame.ludo >= 1, true);
});

test('an expired subscription is removed; switching off stops everything', async () => {
  const gone = 'https://push.example.test/gone-1';
  store.savePushSubscription({ userId: 'g', subscription: sub(gone) });
  store.getPushSubscription(gone).createdAt = T0 - HOUR;
  // Make sure it is in the slice whatever its bucket.
  const t = T0 + 30 * 24 * HOUR;
  await sl.runCampaign(t);
  assert.equal(store.getPushSubscription(gone), null);
  sl.updateSoftLaunch({ enabled: false }, t);
  const before = sent.length;
  assert.equal((await sl.runCampaign(t + 50 * HOUR)).sent, 0);
  assert.equal(sent.length, before);
  // Unknown percent values are ignored.
  assert.equal(sl.updateSoftLaunch({ percentPerDay: 33 }, t).percentPerDay, 10);
});
