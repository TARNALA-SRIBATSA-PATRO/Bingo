// Seasonal events (seasonalEvents.js): the festival calendar windows, plan validation, the planner
// with a stubbed Gemini (valid answer, bad answer then retry, two bad answers then the template,
// timeout with back-off, no key) and GET /api/event/current with its cache headers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-events-'));
process.env.BINGO_DATA_DIR = dataDir;
delete process.env.DATABASE_URL;
process.env.GEMINI_API_KEY = 'test-key';

let ev;
let store;
before(async () => {
  store = await import('../analyticsStore.js');
  await store.storeReady;
  ev = await import('../seasonalEvents.js');
});
// analyticsStore and adminAuth keep intervals running; end the process once the tests are done.
after(() => { ev?.__setTestHooks({ now: null }); setTimeout(() => process.exit(), 200); });

const IST = 5.5 * 3600 * 1000;
const at = (date, hh = 12) => Date.parse(`${date}T${String(hh).padStart(2, '0')}:00:00Z`) - IST; // hh:00 IST

function reset(now) {
  store.saveStoreKey('seasonal_events', null);
  ev.__resetPlanner();
  ev.__setTestHooks({ now });
}

function geminiReply(obj) {
  const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
}

const GOOD = {
  name: 'Christmas Star Cup',
  startDate: '2026-12-21',
  endDate: '2026-12-27',
  themeId: 'fest-pine',
  mode: { mode: 'blitz', pattern: null },
  goal: { type: 'wins', target: 4, maxCalls: null },
  reward: { type: 'cardTheme', themeId: 'fest-pine' },
  copy: {
    banner: 'Christmas Star Cup is on! Quick Blitz rounds by the tree.',
    goalText: 'Win 4 Blitz rounds',
    notifyTitle: 'Christmas Star Cup',
    notifyBody: 'Blitz rounds all week. Win 4 to keep the Pine card.'
  }
};

function christmas() {
  return ev.occurrences(2026, 2027).find(o => o.key === 'christmas-2026');
}

test('festival windows never overlap, across year ends too', () => {
  const list = ev.occurrences(2025, 2029);
  for (let i = 1; i < list.length; i++) {
    assert.ok(list[i].lo > list[i - 1].hi, `${list[i - 1].key} and ${list[i].key} overlap`);
  }
  for (const o of list) assert.ok(o.lo <= o.date && o.date <= o.hi, `${o.key} window misses its day`);
  const xmas = list.find(o => o.key === 'christmas-2026');
  const ny = list.find(o => o.key === 'new-year-2027');
  assert.equal(ev.dayStr(xmas.hi), '2026-12-28');
  assert.equal(ev.dayStr(ny.lo), '2026-12-29');
  assert.equal(ev.dayStr(ny.hi), '2027-01-04');
  // Onam (26 Aug) and Raksha Bandhan (28 Aug) in 2026 are two days apart: split between them.
  const onam = list.find(o => o.key === 'onam-2026');
  const rakhi = list.find(o => o.key === 'raksha-bandhan-2026');
  assert.ok(onam.hi < rakhi.lo && rakhi.lo <= rakhi.date);
  // Lunar festivals stop where the table ends.
  assert.ok(!list.some(o => o.key === 'diwali-2029'));
  assert.ok(list.some(o => o.key === 'christmas-2029'));
});

test('IST day boundaries', () => {
  assert.equal(ev.dayStr(ev.todayIST(Date.parse('2026-12-31T18:29:00Z'))), '2026-12-31');
  assert.equal(ev.dayStr(ev.todayIST(Date.parse('2026-12-31T18:30:00Z'))), '2027-01-01');
  assert.equal(ev.dayNum('2027-02-30'), null);
});

test('validation accepts a good plan and cleans its copy', () => {
  const occ = christmas();
  const { plan, errors } = ev.validatePlan(GOOD, occ, ev.dayNum('2026-12-17'));
  assert.deepEqual(errors, []);
  assert.equal(plan.copy.banner, 'Christmas Star Cup is on. Quick Blitz rounds by the tree.');
  assert.equal(plan.mode.linesToWin, 3);
  assert.equal(plan.reward.themeId, 'fest-pine');
});

test('validation rejects bad fields with readable reasons', () => {
  const occ = christmas();
  const today = ev.dayNum('2026-12-17');
  const bad = {
    ...GOOD,
    startDate: '2026-12-10',
    endDate: '2027-01-02',
    themeId: 'neon',
    mode: { mode: 'pattern', pattern: 'heart' },
    goal: { type: 'lines', target: 500 },
    copy: { banner: 'Visit www.example.com now', goalText: 'Win lots', notifyTitle: 'x'.repeat(60), notifyBody: 'ok then' }
  };
  const { plan, errors } = ev.validatePlan(bad, occ, today);
  assert.equal(plan, null);
  const all = errors.join(' | ');
  for (const part of ['between 2026-12-19 and 2026-12-28', '1 to 10 days', 'themeId', 'mode.pattern', 'goal.target', 'link', 'copy.notifyTitle']) {
    assert.ok(all.includes(part), `missing reason about ${part}: ${all}`);
  }
  assert.ok(ev.validatePlan({ ...GOOD, copy: { ...GOOD.copy, goalText: 'Win 3 Blitz rounds' } }, occ, today).errors.some(e => e.includes('target number 4')));
  assert.ok(ev.validatePlan({ ...GOOD, mode: { mode: 'pattern', pattern: 'x' }, goal: { type: 'lines', target: 10 }, copy: { ...GOOD.copy, goalText: 'Complete 10 lines' } }, occ, today).errors.some(e => e.includes('Pattern mode')));
  assert.ok(ev.validatePlan({ ...GOOD, goal: { type: 'fastWin', target: 2, maxCalls: 3 }, copy: { ...GOOD.copy, goalText: 'Win 2 rounds in 3 calls' } }, occ, today).errors.some(e => e.includes('maxCalls')));
  // Emojis go; the rest of the line stays.
  const { plan: p2 } = ev.validatePlan({ ...GOOD, name: 'Christmas Cup \u{1F384}' }, occ, today);
  assert.equal(p2.name, 'Christmas Cup');
  assert.equal(ev.validatePlan('nope', occ, today).plan, null);
});

test('every built-in template passes validation for every year in the table', () => {
  for (const occ of ev.occurrences(2026, 2028)) {
    for (const today of [occ.date - 14, occ.lo, occ.date]) {
      const t = ev.templatePlan(occ, today);
      const { errors } = ev.validatePlan(t, occ, today);
      assert.deepEqual(errors, [], `${occ.key} on ${ev.dayStr(today)}`);
    }
  }
});

test('planner: a valid Gemini answer is used and cached; one call', async () => {
  reset(at('2026-12-11', 11));
  let calls = 0;
  ev.__setTestHooks({ fetch: async () => { calls += 1; return geminiReply(GOOD); } });
  await ev.plannerTick();
  const s = store.loadStoreKey('seasonal_events');
  assert.equal(s.plans['christmas-2026'].source, 'gemini');
  assert.equal(s.plans['christmas-2026'].geminiCalls, 1);
  assert.equal(calls, 1);
  await ev.plannerTick();
  await ev.plannerTick();
  assert.equal(calls, 1, 'an accepted plan is never asked for again');
  assert.equal(ev.currentPlan(at('2026-12-20')), null);
  assert.equal(ev.currentPlan(at('2026-12-21', 0) + 60000).name, 'Christmas Star Cup');
  const view = ev.publicView(ev.currentPlan(at('2026-12-22')));
  assert.equal(view.startsAt, Date.parse('2026-12-20T18:30:00Z'));
  assert.equal(view.endsAt, Date.parse('2026-12-27T18:30:00Z'));
});

test('planner: bad JSON, then a retry with the reasons, then success', async () => {
  reset(at('2026-12-11', 11));
  const prompts = [];
  ev.__setTestHooks({
    fetch: async (url, opts) => {
      prompts.push(JSON.parse(opts.body).contents[0].parts[0].text);
      return prompts.length === 1 ? geminiReply('Sure! Here is a plan: {"name": broken') : geminiReply(GOOD);
    }
  });
  await ev.plannerTick();
  const p = store.loadStoreKey('seasonal_events').plans['christmas-2026'];
  assert.equal(p.source, 'gemini');
  assert.equal(p.geminiCalls, 2);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /previous answer was rejected/);
});

test('planner: two bad answers fall back to the template', async () => {
  reset(at('2026-12-11', 11));
  let calls = 0;
  ev.__setTestHooks({ fetch: async () => { calls += 1; return geminiReply({ ...GOOD, themeId: 'rainbow' }); } });
  await ev.plannerTick();
  const p = store.loadStoreKey('seasonal_events').plans['christmas-2026'];
  assert.equal(calls, 2);
  assert.equal(p.source, 'template');
  assert.equal(p.name, 'Christmas Cup');
  assert.ok(p.notes.some(n => n.includes('themeId')));
});

test('planner: a timeout backs off, then the template is used once the window opens', async () => {
  reset(at('2026-12-11', 11));
  let calls = 0;
  ev.__setTestHooks({
    timeoutMs: 150,
    fetch: (url, opts) => {
      calls += 1;
      return new Promise((resolve, reject) => {
        opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    }
  });
  const t0 = Date.now();
  await ev.plannerTick();
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(calls, 1);
  assert.equal(store.loadStoreKey('seasonal_events').plans?.['christmas-2026'], undefined, 'no plan yet, will retry');
  // Ten minutes later: still backing off, no call.
  ev.__setTestHooks({ now: at('2026-12-11', 11) + 10 * 60000 });
  await ev.plannerTick();
  assert.equal(calls, 1);
  // The day before the window opens: decide now. Back-off over: one more call, then the template.
  ev.__setTestHooks({ now: at('2026-12-18', 11) });
  await ev.plannerTick();
  assert.equal(calls, 2);
  const p = store.loadStoreKey('seasonal_events').plans['christmas-2026'];
  assert.equal(p.source, 'template');
  assert.equal(p.geminiCalls, 2);
});

test('planner: without a key the template is used and Gemini is never called', async () => {
  reset(at('2026-12-11', 11));
  const saved = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  let calls = 0;
  ev.__setTestHooks({ fetch: async () => { calls += 1; return geminiReply(GOOD); } });
  try {
    await ev.plannerTick();
  } finally {
    process.env.GEMINI_API_KEY = saved;
  }
  assert.equal(calls, 0);
  assert.equal(store.loadStoreKey('seasonal_events').plans['christmas-2026'].source, 'template');
});

test('planner: across the year end, New Year is planned in late December', async () => {
  reset(at('2026-12-20', 11));
  ev.__setTestHooks({ fetch: async () => geminiReply({ nope: true }) });
  await ev.plannerTick();
  const plans = store.loadStoreKey('seasonal_events').plans;
  assert.ok(plans['christmas-2026'] && plans['new-year-2027']);
  assert.ok(ev.dayNum(plans['new-year-2027'].startDate) >= ev.dayNum('2026-12-29'));
  assert.equal(ev.currentPlan(at('2027-01-02')).key, 'new-year-2027');
  assert.equal(ev.currentPlan(at('2026-12-24')).key, 'christmas-2026');
});

test('GET /api/event/current: cache headers, ETag and 304', async () => {
  reset(at('2026-12-22', 11));
  ev.__setTestHooks({ fetch: async () => geminiReply(GOOD) });
  await ev.plannerTick();
  const req = createRequire(path.join(here, '..', 'package.json'));
  const express = req('express');
  const app = express();
  app.use(express.json());
  const emitted = [];
  ev.registerSeasonalEvents(app, { emit: (...a) => emitted.push(a) });
  const srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const r1 = await fetch(`${base}/api/event/current`);
    assert.equal(r1.status, 200);
    const body = await r1.json();
    assert.equal(body.event.name, 'Christmas Star Cup');
    assert.equal(body.event.copy.notifyBody, undefined, 'only what the client needs');
    assert.match(r1.headers.get('cache-control'), /public, max-age=300/);
    const etag = r1.headers.get('etag');
    assert.ok(etag);
    const r2 = await fetch(`${base}/api/event/current`, { headers: { 'If-None-Match': etag } });
    assert.equal(r2.status, 304);
    const r3 = await fetch(`${base}/api/admin/seasonal-events`);
    assert.equal(r3.status, 401);
  } finally {
    srv.close();
  }
});

test('goal copy: wins and games played count in every game and say "games"; Bingo-only goals keep rounds', () => {
  assert.equal(ev.goalTextFor({ type: 'wins', target: 5 }), 'Win 5 games, any game');
  assert.equal(ev.goalTextFor({ type: 'wins', target: 1 }), 'Win 1 game, any game');
  assert.equal(ev.goalTextFor({ type: 'rounds', target: 4 }), 'Play 4 games, any game');
  assert.equal(ev.goalTextFor({ type: 'lines', target: 20 }), 'Complete 20 lines');
  assert.match(ev.goalTextFor({ type: 'fastWin', target: 2, maxCalls: 12 }), /rounds? in 12 calls/);
  assert.equal(ev.goalTextHi({ type: 'wins', target: 5 }), 'कोई भी 5 गेम जीतें');
  assert.equal(ev.goalTextHi({ type: 'rounds', target: 4 }), 'कोई भी 4 गेम खेलें');
  for (const f of ev.FESTIVALS) {
    const g = f.tmpl.goal.type;
    if (g === 'wins' || g === 'rounds') assert.ok(!/\brounds?\b/.test(f.tmpl.notifyBody), `${f.id}: ${f.tmpl.notifyBody}`);
  }
});

test('event start push: Hindi text for Hindi subscribers; an old plan that says rounds is shown as games', () => {
  const plan = { key: 'christmas-2026', festivalId: 'christmas', name: 'Christmas Cup', startDate: '2026-12-22', endDate: '2026-12-28', themeId: 'fest-pine',
    mode: { mode: 'classic', pattern: null, linesToWin: 5 }, goal: { type: 'wins', target: 5 }, reward: { themeId: 'fest-pine' },
    copy: { banner: 'Christmas Cup is on. Win games this week to keep the Pine card.', goalText: 'Win 5 rounds', notifyTitle: 'Christmas Cup', notifyBody: 'Win 5 games before the event ends to keep the Pine card.' } };
  const hi = ev.eventPushHindi(plan);
  assert.equal(hi.title, 'क्रिसमस कप');
  assert.match(hi.message, /कोई भी 5 गेम जीतें/);
  assert.ok(!hi.message.includes('!'));
  const view = ev.publicView(plan);
  assert.equal(view.copy.goalText, 'Win 5 games, any game');
  assert.equal(view.hi.goalText, 'कोई भी 5 गेम जीतें');
});
