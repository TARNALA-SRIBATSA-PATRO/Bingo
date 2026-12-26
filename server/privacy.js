// Deleting one person's records, and expiring old records. Both work on a { databaseKey: value }
// map (backupStore.js), change it, and return which keys changed, so the running server and the
// command-line tool share them.
import crypto from 'crypto';

const DAY = 24 * 60 * 60 * 1000;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const USER_ID_RE = /^usr_[A-Za-z0-9]{12,60}$/;
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const obj = (v) => (v && typeof v === 'object' ? v : {});
const subscriberId = (endpoint) => crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 16); // as softLaunch.js

function tracker() {
  const removed = {};
  const changed = new Set();
  return {
    removed,
    changed,
    note(key, label, n = 1) {
      if (!n) return;
      removed[label] = (removed[label] || 0) + n;
      changed.add(key);
    }
  };
}

function dropPushSubscriptions(keys, t, test) {
  const gone = [];
  for (const [endpoint, item] of Object.entries(obj(keys.push_subscriptions))) {
    if (!test(endpoint, item)) continue;
    delete keys.push_subscriptions[endpoint];
    gone.push(endpoint);
    t.note('push_subscriptions', 'pushSubscriptions');
  }
  return gone;
}

function dropSoftLaunch(keys, t, endpoints) {
  const subs = obj(keys.soft_launch?.subs);
  for (const endpoint of endpoints) {
    const id = subscriberId(endpoint);
    if (own(subs, id)) { delete subs[id]; t.note('soft_launch', 'softLaunchRecords'); }
  }
}

// trust.js: recovery code and synced progress, blocks both ways, reports by and about the person,
// mute or rename. Reporters are stored as an HMAC of their device id (as trust.js keyOf).
function eraseTrust(keys, t, ids) {
  const data = keys.trust_data;
  if (!data) return;
  const pepper = process.env.RECOVERY_PEPPER || 'khelo-dev-recovery-pepper';
  const reporterKeys = new Set([...ids].map((d) => 'k_' + crypto.createHmac('sha256', pepper).update(`key:${d}`).digest('base64url').slice(0, 16)));
  for (const [hash, rec] of Object.entries(obj(data.rec))) if (ids.has(rec?.dev)) { delete data.rec[hash]; t.note('trust_data', 'recoveryCodes'); }
  for (const i of ids) {
    for (const k of ['devs', 'moved', 'blocks', 'sanction']) if (own(obj(data[k]), i)) { delete data[k][i]; t.note('trust_data', 'trustRecords'); }
  }
  for (const [by, list] of Object.entries(obj(data.blocks))) {
    const kept = (Array.isArray(list) ? list : []).filter((b) => !ids.has(b?.dev));
    t.note('trust_data', 'blocksByOthers', list.length - kept.length);
    data.blocks[by] = kept;
  }
  if (Array.isArray(data.reports)) {
    const kept = data.reports.filter((r) => !ids.has(r?.dev) && !reporterKeys.has(r?.by));
    t.note('trust_data', 'reports', data.reports.length - kept.length);
    data.reports = kept;
  }
}

// id: a device id, an analytics id (usr_...) or a 6-character friend code. A device id and a usr_
// id are only linked through a shared push subscription, so pass both when you have both.
export function erasePerson(keys, id) {
  const raw = String(id || '').trim();
  const profiles = obj(keys.friends_data?.profiles);
  const ids = new Set();
  if (CODE_RE.test(raw.toUpperCase()) && raw.length === 6) {
    const dev = Object.keys(profiles).find((d) => profiles[d]?.code === raw.toUpperCase());
    if (!dev) return { ids: [], removed: {}, changed: [], notFound: true };
    ids.add(dev);
  } else if (USER_ID_RE.test(raw) || (DEVICE_ID_RE.test(raw) && !raw.startsWith('usr_'))) {
    ids.add(raw);
  } else {
    throw new Error('Give a device id, a usr_ analytics id or a 6-character friend code.');
  }

  // Follow push subscriptions both ways between device profiles and analytics ids.
  const endpoints = new Set();
  const subs = obj(keys.push_subscriptions);
  for (let size = -1; size !== ids.size + endpoints.size;) {
    size = ids.size + endpoints.size;
    for (const i of ids) if (own(profiles, i)) for (const s of profiles[i]?.subs || []) endpoints.add(s.endpoint);
    for (const [endpoint, item] of Object.entries(subs)) {
      if (ids.has(item?.userId)) endpoints.add(endpoint);
      if (endpoints.has(endpoint) && USER_ID_RE.test(item?.userId || '')) ids.add(item.userId);
    }
    for (const [dev, p] of Object.entries(profiles)) if ((p?.subs || []).some((s) => endpoints.has(s.endpoint))) ids.add(dev);
  }

  const t = tracker();
  for (const i of ids) {
    if (own(obj(keys.users), i)) { delete keys.users[i]; t.note('users', 'userRecords'); }
    if (own(profiles, i)) {
      const { fid } = profiles[i];
      delete profiles[i];
      t.note('friends_data', 'friendProfiles');
      for (const p of Object.values(profiles)) {
        for (const list of ['friends', 'incoming', 'outgoing']) {
          if (!Array.isArray(p?.[list])) continue;
          const kept = p[list].filter((e) => (e?.fid ?? e) !== fid);
          t.note('friends_data', 'friendLinks', p[list].length - kept.length);
          p[list] = kept;
        }
      }
    }
    for (const week of Object.values(obj(keys.leaderboard_data?.weeks))) {
      if (own(obj(week), i)) { delete week[i]; t.note('leaderboard_data', 'leaderboardRows'); }
    }
    const invite = obj(keys.leaderboard_data?.invite);
    if (own(invite, i)) { delete invite[i]; t.note('leaderboard_data', 'inviteRewards'); }
    for (const week of Object.values(obj(keys.runnerBoard?.weeks))) {
      for (const [game, table] of Object.entries(obj(week))) {
        if (!own(obj(table), i)) continue;
        // A new object, because the runner board caches its sorted rows per table object.
        const next = Object.assign(Object.create(null), week[game]);
        delete next[i];
        week[game] = next;
        t.note('runnerBoard', 'runnerRows');
      }
    }
    if (own(obj(keys.ranked_data?.players), i)) {
      delete keys.ranked_data.players[i]; // ranked.js: ratings and season history
      if (own(obj(keys.ranked_data.daily), i)) delete keys.ranked_data.daily[i];
      t.note('ranked_data', 'rankedRecords');
    }
  }
  for (const [day, list] of Object.entries(obj(keys.daily_unique_users))) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter((u) => !ids.has(u));
    t.note('daily_unique_users', 'dailyVisitEntries', list.length - kept.length);
    keys.daily_unique_users[day] = kept;
  }
  dropPushSubscriptions(keys, t, (endpoint) => endpoints.has(endpoint));
  dropSoftLaunch(keys, t, endpoints);
  if (Array.isArray(keys.support_messages)) {
    const kept = keys.support_messages.filter((m) => !ids.has(m?.playerId));
    t.note('support_messages', 'supportMessagesAndReports', keys.support_messages.length - kept.length);
    keys.support_messages = kept;
  }
  eraseTrust(keys, t, ids);
  // social.js: the person's recent players and records, and their place in other people's lists.
  const social = keys.social_data;
  if (social && typeof social === 'object') {
    for (const [dev, list] of Object.entries(obj(social.recent))) {
      if (ids.has(dev)) { delete social.recent[dev]; t.note('social_data', 'recentPlayers'); continue; }
      if (!Array.isArray(list)) continue;
      const kept = list.filter((e) => !ids.has(e?.dev));
      if (kept.length !== list.length) { social.recent[dev] = kept; t.note('social_data', 'recentPlayerMentions', list.length - kept.length); }
    }
    for (const k of Object.keys(obj(social.h2h))) {
      const [a, b] = k.split('|');
      if (ids.has(a) || ids.has(b)) { delete social.h2h[k]; t.note('social_data', 'headToHead'); }
    }
  }
  // The room modules rebuild their indexes when the object changes.
  for (const k of ['friends_data', 'trust_data']) if (t.changed.has(k)) keys[k] = { ...keys[k] };
  // Live Bingo room snapshots: unlink the device, keep the seat so the round goes on.
  const unlink = (key, node, depth) => {
    if (!node || typeof node !== 'object' || depth > 6) return;
    for (const [k, v] of Object.entries(node)) {
      if ((k === 'deviceId' || k === 'pushDev') && ids.has(v)) { node[k] = null; t.note(key, 'roomSeatLinks'); }
      else unlink(key, v, depth + 1);
    }
  };
  unlink('rooms', keys.rooms, 0);
  unlink('game_rooms', keys.game_rooms, 0);
  return { ids: [...ids], removed: t.removed, changed: [...t.changed], notFound: t.changed.size === 0 };
}

// Days kept; 0 means keep forever.
export function retentionFromEnv(env = process.env) {
  const days = (name, fallback) => {
    const v = String(env[name] ?? '').trim();
    return /^\d+$/.test(v) ? Number(v) : fallback;
  };
  return {
    users: days('RETENTION_DAYS', 0),
    stats: days('STATS_RETENTION_DAYS', 400),
    push: days('PUSH_RETENTION_DAYS', 180),
    invite: days('INVITE_RETENTION_DAYS', 400),
    support: days('SUPPORT_RETENTION_DAYS', 365)
  };
}

export function expireRecords(keys, days, now = Date.now()) {
  const t = tracker();
  const before = (n) => now - n * DAY;
  if (days.stats > 0) {
    const cutoff = new Date(before(days.stats)).toISOString().slice(0, 10);
    for (const [key, label] of [['daily_unique_users', 'dailyVisitDays'], ['hourly_activity', 'hourlyDays']]) {
      for (const day of Object.keys(obj(keys[key]))) if (day < cutoff) { delete keys[key][day]; t.note(key, label); }
    }
  }
  if (days.push > 0) {
    const cutoff = before(days.push);
    const gone = dropPushSubscriptions(keys, t, (endpoint, item) => {
      const last = Math.max(item?.lastSeenAt || 0, item?.createdAt || 0, Number(item?.playedOther) || 0, keys.users?.[item?.userId]?.lastSeen || 0);
      return last > 0 && last < cutoff;
    });
    dropSoftLaunch(keys, t, gone);
    for (const p of Object.values(obj(keys.friends_data?.profiles))) {
      const last = p?.lastSeen || p?.createdAt || 0;
      if (p?.subs?.length && last > 0 && last < cutoff) {
        t.note('friends_data', 'friendPushSubscriptions', p.subs.length);
        p.subs = [];
      }
    }
  }
  if (days.invite > 0) {
    const invite = obj(keys.leaderboard_data?.invite);
    for (const [dev, at] of Object.entries(invite)) if (at < before(days.invite)) { delete invite[dev]; t.note('leaderboard_data', 'inviteRewards'); }
  }
  if (days.support > 0 && Array.isArray(keys.support_messages)) {
    const kept = keys.support_messages.filter((m) => !(m?.createdAt < before(days.support)));
    t.note('support_messages', 'supportMessages', keys.support_messages.length - kept.length);
    keys.support_messages = kept;
  }
  // Admins stay (their record is what keeps them out of the counts); undated records stay.
  if (days.users > 0) {
    for (const [id, u] of Object.entries(obj(keys.users))) {
      const last = u?.lastSeen || u?.firstSeen || 0;
      if (!u?.isAdmin && last > 0 && last < before(days.users)) { delete keys.users[id]; t.note('users', 'inactiveUsers'); }
    }
  }
  return { removed: t.removed, changed: [...t.changed] };
}
