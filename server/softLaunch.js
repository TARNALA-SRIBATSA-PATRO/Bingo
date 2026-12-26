// Soft launch of the new games to Bingo's existing push subscribers: a few gentle intro pushes,
// each spotlighting one game, rolled out a slice of subscribers per day. Off until the admin turns
// it on (Admin > Notifications).
//
// Rules, per subscriber (a push subscription in analyticsStore.js, known by its endpoint):
//   - only subscribers who subscribed before the campaign was first switched on (Bingo players)
//   - rollout: the subscriber's bucket (0-99, from a hash of the endpoint, so stable across restarts)
//     must be below percentPerDay x days since the start (day 1 = percentPerDay)
//   - at most MAX_PUSHES intro pushes in all, at least MIN_GAP_MS apart, each a different game
//   - only between 10:00 and 21:00 IST
//   - never again once the subscriber has played a game other than Bingo (the client reports it
//     with /api/push/update; an online game room seat from a device linked to the endpoint counts too)
//   - in the subscriber's language (en / hi)
//   - at most MAX_PER_TICK pushes per run; runs every TICK_MS
//
// State persists in the analytics store under 'soft_launch' (disk, plus PostgreSQL when set).
// Clicks come from the existing push click ping (sw.js -> /api/analytics/push-click?id=sl_...).
//
// Admin HTTP (requireAdminAuth):
//   GET  /api/admin/soft-launch          status, counts, rollout
//   POST /api/admin/soft-launch          { enabled?, percentPerDay?, games? }
import crypto from 'crypto';
import { saveStoreKey, loadStoreKey, getPushSubscriptionsList, removePushSubscription, updatePushSubscription, storeReady } from './analyticsStore.js';
import { sendPush } from './pushSender.js';
import { introText, knownGame, langOf } from './pushCopy.js';
import { deviceEndpoints } from './friends.js';
import { logEvent } from './adminEvents.js';

const KEY = 'soft_launch';
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const IST_OFFSET = 5.5 * HOUR;
export const MAX_PUSHES = 3;
export const MIN_GAP_MS = 48 * HOUR;
export const SEND_HOURS_IST = [10, 21]; // from 10:00 to before 21:00
const MAX_PER_TICK = 200;
const TICK_MS = 10 * 60 * 1000;
const DEFAULT_GAMES = ['ludo', 'carrom', 'chess', 'callbreak', 'snakes', 'tictactoe'];
const PERCENT_CHOICES = [5, 10, 20, 25, 50, 100];
const ICON = '/icons/icon-v5-192.png';

let testNow = null;
const nowMs = () => (testNow !== null ? testNow : Date.now());
export function __setNow(ms) { testNow = ms === null || ms === undefined ? null : Number(ms); }

function fresh() {
  return {
    enabled: false,
    percentPerDay: 10,
    games: DEFAULT_GAMES.slice(),
    startedAt: null,   // first time it was switched on: only older subscribers are part of it
    enabledAt: null,   // the current on period; rollout days count from startedAt
    lastRunAt: null,
    subs: {},          // { [subscriberId]: { n, last, games: [id], stopped?: time } }
    totals: { sent: 0, failed: 0, clicks: 0, byStep: [0, 0, 0], byGame: {}, clicksByGame: {}, byLang: { en: 0, hi: 0 } }
  };
}

function state() {
  let s = loadStoreKey(KEY);
  if (!s || typeof s !== 'object') {
    s = fresh();
    saveStoreKey(KEY, s);
  }
  const f = fresh();
  for (const k of Object.keys(f)) if (s[k] === undefined) s[k] = f[k];
  if (!s.totals || typeof s.totals !== 'object') s.totals = f.totals;
  for (const k of Object.keys(f.totals)) if (s.totals[k] === undefined) s.totals[k] = f.totals[k];
  if (!s.subs || typeof s.subs !== 'object') s.subs = {};
  return s;
}
function save(s) { saveStoreKey(KEY, s); }

export function subscriberId(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 16);
}
export function bucketOf(endpoint) {
  return parseInt(subscriberId(endpoint).slice(0, 8), 16) % 100;
}
export function hourIST(ms) {
  return Math.floor(((ms + IST_OFFSET) % DAY) / HOUR);
}

// Percent of subscribers in the rollout on this day: day 1 is percentPerDay, day 2 twice that...
export function rolloutPercent(s, ms = nowMs()) {
  if (!s.startedAt) return 0;
  const days = Math.floor(Math.max(0, ms - s.startedAt) / DAY) + 1;
  return Math.min(100, days * (Number(s.percentPerDay) || 0));
}

// Why a subscriber gets no push right now, or null when one is due.
export function blockReason(s, item, ms = nowMs()) {
  if (!s.enabled) return 'off';
  const endpoint = item?.subscription?.endpoint;
  if (!endpoint) return 'invalid';
  if (item.playedOther) return 'played';
  if (s.startedAt && (item.createdAt || 0) > s.startedAt) return 'new-subscriber';
  if (bucketOf(endpoint) >= rolloutPercent(s, ms)) return 'not-yet';
  const rec = s.subs[subscriberId(endpoint)];
  if (rec?.stopped) return 'played';
  if (rec && rec.n >= MAX_PUSHES) return 'done';
  if (rec && rec.last && ms - rec.last < MIN_GAP_MS) return 'gap';
  const h = hourIST(ms);
  if (h < SEND_HOURS_IST[0] || h >= SEND_HOURS_IST[1]) return 'hours';
  return null;
}

// The game in the spotlight for this subscriber's next push: a different one each time, starting
// at a place picked by the subscriber's bucket so the games are spread out.
export function nextGame(s, endpoint) {
  const list = (Array.isArray(s.games) && s.games.length ? s.games : DEFAULT_GAMES).filter(knownGame);
  if (!list.length) return null;
  const rec = s.subs[subscriberId(endpoint)];
  const had = new Set(rec?.games || []);
  const start = bucketOf(endpoint) % list.length;
  for (let i = 0; i < list.length; i++) {
    const g = list[(start + (rec?.n || 0) + i) % list.length];
    if (!had.has(g)) return g;
  }
  return null;
}

let running = false;
// One pass over the subscribers. Returns { sent, failed, considered }.
export async function runCampaign(ms = nowMs()) {
  if (running) return { sent: 0, failed: 0, considered: 0, busy: true };
  running = true;
  try {
    const s = state();
    s.lastRunAt = ms;
    if (!s.enabled) { save(s); return { sent: 0, failed: 0, considered: 0 }; }
    const h = hourIST(ms);
    if (h < SEND_HOURS_IST[0] || h >= SEND_HOURS_IST[1]) { save(s); return { sent: 0, failed: 0, considered: 0, outsideHours: true }; }
    let sent = 0;
    let failed = 0;
    let considered = 0;
    const due = [];
    for (const item of getPushSubscriptionsList()) {
      const endpoint = item?.subscription?.endpoint;
      if (!endpoint) continue;
      considered += 1;
      if (item.playedOther) {
        const id = subscriberId(endpoint);
        if (s.subs[id] && !s.subs[id].stopped) s.subs[id].stopped = item.playedOther;
        continue;
      }
      if (blockReason(s, item, ms)) continue;
      due.push(item);
      if (due.length >= MAX_PER_TICK) break;
    }
    await Promise.allSettled(due.map(async (item) => {
      const endpoint = item.subscription.endpoint;
      const game = nextGame(s, endpoint);
      if (!game) return;
      const id = subscriberId(endpoint);
      const rec = s.subs[id] || (s.subs[id] = { n: 0, last: null, games: [] });
      const step = rec.n;
      const lang = langOf(item.lang);
      const text = introText(game, lang, step);
      // Marked before sending: a restart mid-send never sends twice.
      rec.n += 1;
      rec.last = ms;
      rec.games = [...(rec.games || []), game];
      const pushId = `sl_${game}_${step + 1}`;
      const payload = JSON.stringify({
        id: pushId,
        pushId,
        kind: 'intro',
        title: text.title,
        body: text.body,
        icon: ICON,
        badge: '/icons/icon-v5-monochrome-512.png',
        url: `/play/${game}`,
        lang,
        timestamp: ms
      });
      try {
        await sendPush(item.subscription, payload, { TTL: 6 * HOUR, urgency: 'low', timeout: 10000 });
        sent += 1;
        s.totals.sent += 1;
        s.totals.byStep[step] = (s.totals.byStep[step] || 0) + 1;
        s.totals.byGame[game] = (s.totals.byGame[game] || 0) + 1;
        s.totals.byLang[lang] = (s.totals.byLang[lang] || 0) + 1;
      } catch (err) {
        failed += 1;
        s.totals.failed += 1;
        if (err && (err.statusCode === 404 || err.statusCode === 410)) removePushSubscription(endpoint);
      }
    }));
    save(s);
    if (sent || failed) {
      try { logEvent('info', 'soft-launch', `New games intro: ${sent} sent, ${failed} failed`, { sent, failed }); } catch {}
    }
    return { sent, failed, considered };
  } finally {
    running = false;
  }
}

// A device took a seat in a game room other than Bingo: its linked endpoints get no more intros.
export function markDevicePlayed(deviceId, gameId) {
  try {
    if (!deviceId || gameId === 'bingo') return;
    for (const endpoint of deviceEndpoints(deviceId)) updatePushSubscription({ endpoint, playedOther: true });
  } catch {}
}

// The push click ping (index.js /api/analytics/push-click) for an intro push.
export function noteSoftLaunchClick(pushId) {
  const m = /^sl_([a-z0-9]{2,20})_(\d)$/.exec(String(pushId || ''));
  if (!m) return false;
  const s = state();
  s.totals.clicks += 1;
  s.totals.clicksByGame[m[1]] = (s.totals.clicksByGame[m[1]] || 0) + 1;
  save(s);
  return true;
}

export function softLaunchStatus(ms = nowMs()) {
  const s = state();
  const reasons = {};
  let subscribers = 0;
  for (const item of getPushSubscriptionsList()) {
    if (!item?.subscription?.endpoint) continue;
    subscribers += 1;
    const r = blockReason({ ...s, enabled: true }, item, ms) || 'due';
    reasons[r] = (reasons[r] || 0) + 1;
  }
  const recs = Object.values(s.subs);
  return {
    enabled: s.enabled,
    percentPerDay: s.percentPerDay,
    percentChoices: PERCENT_CHOICES,
    games: s.games,
    startedAt: s.startedAt,
    enabledAt: s.enabledAt,
    lastRunAt: s.lastRunAt,
    rolloutPercent: rolloutPercent(s, ms),
    rules: { maxPushes: MAX_PUSHES, minGapHours: MIN_GAP_MS / HOUR, hoursIST: SEND_HOURS_IST },
    subscribers,
    reached: recs.filter(r => r.n > 0).length,
    finished: recs.filter(r => r.n >= MAX_PUSHES).length,
    stopped: recs.filter(r => r.stopped).length,
    now: reasons,
    totals: s.totals
  };
}

export function updateSoftLaunch({ enabled, percentPerDay, games } = {}, ms = nowMs()) {
  const s = state();
  if (typeof enabled === 'boolean' && enabled !== s.enabled) {
    s.enabled = enabled;
    if (enabled) {
      s.enabledAt = ms;
      if (!s.startedAt) s.startedAt = ms;
    }
    try { logEvent('info', 'soft-launch', `New games intro turned ${enabled ? 'on' : 'off'}`); } catch {}
  }
  if (percentPerDay !== undefined) {
    const n = Number(percentPerDay);
    if (PERCENT_CHOICES.includes(n)) s.percentPerDay = n;
  }
  if (Array.isArray(games)) {
    const list = [...new Set(games.filter(g => typeof g === 'string' && g !== 'bingo' && knownGame(g)))].slice(0, 12);
    if (list.length >= MAX_PUSHES) s.games = list;
  }
  save(s);
  return softLaunchStatus(ms);
}

export function registerSoftLaunch(app, { requireAdminAuth, ready } = {}) {
  if (app && typeof requireAdminAuth === 'function') {
    app.get('/api/admin/soft-launch', requireAdminAuth, (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, ...softLaunchStatus() });
    });
    app.post('/api/admin/soft-launch', requireAdminAuth, async (req, res) => {
      const body = req.body || {};
      const status = updateSoftLaunch({ enabled: body.enabled, percentPerDay: body.percentPerDay, games: body.games });
      // Switched on inside the sending hours: the first slice goes out now rather than in ten minutes.
      if (body.enabled === true) runCampaign().catch(() => {});
      res.json({ success: true, ...status });
    });
  }
  const whenReady = Promise.all([storeReady, ready && typeof ready.then === 'function' ? ready : Promise.resolve()]);
  whenReady.catch(() => {}).finally(() => {
    const t = setInterval(() => { runCampaign().catch(err => console.warn('[SoftLaunch] run failed:', err?.message)); }, TICK_MS);
    t.unref?.();
  });
}
