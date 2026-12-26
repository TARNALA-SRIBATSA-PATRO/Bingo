import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import webpush from 'web-push';
import { sendPush } from './pushSender.js';
import { fileURLToPath } from 'url';
import {
  initDatabase,
  isDbConnected,
  getDbError,
  loadAllFromDatabase,
  saveKeyToDatabase,
  saveMultipleKeysToDatabase
} from './db.js';
import { keysFromState, KEY_TO_FIELD } from './backupStore.js';
import { erasePerson, expireRecords, retentionFromEnv } from './privacy.js';
import {
  generateSmartNotificationCampaign,
  getContextualMatrix,
  formatTimeIST,
  formatDateIST,
  selectAutoPilotSlotKey,
  getMomentContext,
  composeNotificationForMoment,
  collectRecentSentCopy,
  assessCopyForMoment,
  identifyEngineCopy,
  evaluateScheduledDispatch,
  nextAllowedSendTime
} from './aiNotificationEngine.js';
import { logEvent } from './adminEvents.js';
import { safeEqual, resolveVapidKeys, resolveAdminPassword } from './security.js';
export { generateSmartNotificationCampaign, getContextualMatrix, formatTimeIST, formatDateIST };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// BINGO_DATA_DIR keeps test and scratch runs away from server/data.
const DATA_DIR = process.env.BINGO_DATA_DIR ? path.resolve(process.env.BINGO_DATA_DIR) : path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'analytics.json');

// VAPID keys come only from the environment (security.js resolveVapidKeys); they are kept in
// memory, never in the data file or the database.
let vapidKeys = null;

// Default initial state
const defaultState = {
  users: {}, // { [userId]: { id, firstSeen, lastSeen, isPwa, installedAt, visits } }
  hourlyActivity: {}, // { 'YYYY-MM-DD': [0..23 counts] }
  dailyUniqueUsers: {}, // { 'YYYY-MM-DD': [userIds] }
  botStats: {
    totalMatches: 0,
    totalDurationMs: 0,
    matchesWithDuration: 0,
    beginner: { total: 0, userWins: 0, botWins: 0, draws: 0 },
    intermediate: { total: 0, userWins: 0, botWins: 0, draws: 0 },
    pro: { total: 0, userWins: 0, botWins: 0, draws: 0 }
  },
  multiplayerStats: {
    roomsCreated: 0,
    matchesCompleted: 0,
    totalDurationMs: 0,
    matchesWithDuration: 0,
    totalPlayerSlots: 0,
    roomsSampledForSize: 0
  },
  pushSubscriptions: {}, // { [endpoint]: { subscription, userId, createdAt, lang: 'en'|'hi', playedOther?: number } }
  notificationsHistory: [], // [ { id, title, message, url, sentAt, deliveredCount, failedCount, clicksCount, conversionsCount } ]
  scheduledNotifications: [], // [ { id, title, message, url, scheduledAt, createdAt, status } ]
  aiAutoPilot: {
    enabled: false,
    lastScheduledDate: null,
    lastRunAt: null,
    geminiApiKey: null
  },
  schedulingNotices: [], // [ { id, campaignId, title, scheduledAt, scheduledAtDesc, message, advanceNoticeSent, createdAt } ]
  pushFunnel: {
    promptsShown: 0,
    promptsGranted: 0,
    promptsDenied: 0,
    totalClicks: 0,
    totalConversions: 0
  },
  adminSecurity: {
    passwordHash: null,
    passwordSalt: null
  },
  adminEvents: [], // last 200 admin log events (see adminEvents.js)
  funnelDaily: {}, // { 'YYYY-MM-DD' (IST): { roomsCreated, roomsJoined, cardsSubmitted, roundsStarted, roundsFinished, replays, botGamesStarted, lobbyOpens } }
  roundStats: [] // last 500 multiplayer rounds: { at, roomId, round, playerCount, calls, durationMs, draw, winnerName, loserMaxLines, avgTurnMs }
};

// Extra keys owned by other modules (support.js): database key -> memoryStore field. They are
// persisted like everything else (disk cache always, PostgreSQL when configured).
const EXTRA_DB_KEYS = {
  support_messages: 'supportMessages',
  admin_push_subscriptions: 'adminPushSubscriptions',
  friends_data: 'friendsData', // friends.js: friend profiles, requests, device push subscriptions
  announcement: 'announcement', // announcements.js: the current admin banner
  client_errors: 'clientErrors', // clientErrors.js: grouped browser errors for the admin dashboard
  leaderboard_data: 'leaderboardData', // leaderboard.js: weekly wins (this and last week), invite rewards
  seasonal_events: 'seasonalEvents', // seasonalEvents.js: festival event plans, on/off switch, Gemini call count
  progress_data: 'progressData', // progress.js: XP, levels, daily goals and challenge per device
  game_stats: 'gameStats', // gameRooms.js: per-day, per-game counters for the admin Games section
  soft_launch: 'softLaunch', // softLaunch.js: intro push campaign switch, rollout and per-subscriber sends
  push_alerts: 'pushAlerts', // friends.js: game alert pushes per day, game and kind
  game_rooms: 'gameRooms', // gameRooms.js: snapshot of open game rooms, restored after a restart
  runnerBoard: 'runnerBoard', // games/runner/leaderboard.js: weekly distance board
  trust_data: 'trustData', // trust.js: recovery codes, blocks, reports
  site_settings: 'siteSettings', // siteSettings.js: contact email set from the admin panel
  ranked_data: 'rankedData', // ranked.js: per-game ranked ratings, season history, daily pair counts
  social_data: 'socialData' // social.js: recent players and head-to-head records
};

let memoryStore = { ...defaultState };
let isDirty = false;
let flushTimer = null;
let lastFlushMs = 0; // how long the last disk write took (scheduleFlush spaces writes by it)
const dirtyDbKeys = new Set();
let allDbDirty = false; // a change with no key (visits, hourly activity) must still reach the database

// Health of persistence, read by the admin health endpoint
let lastFlushAt = null;
let lastFlushOk = null;
let diskWritable = true;

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err) {
    console.warn('[AnalyticsStore] Failed to create data directory:', err);
  }
}

// Load persisted state from disk and sync with PostgreSQL if available
async function loadStore() {
  // 1. Synchronously load local disk cache if available
  if (fs.existsSync(DATA_FILE)) {
    try {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      memoryStore = {
        ...defaultState,
        ...parsed,
        botStats: { ...defaultState.botStats, ...(parsed.botStats || {}) },
        multiplayerStats: { ...defaultState.multiplayerStats, ...(parsed.multiplayerStats || {}) },
        pushFunnel: { ...defaultState.pushFunnel, ...(parsed.pushFunnel || {}) },
        scheduledNotifications: Array.isArray(parsed.scheduledNotifications) ? parsed.scheduledNotifications : [],
        aiAutoPilot: { ...defaultState.aiAutoPilot, ...(parsed.aiAutoPilot || {}) },
        schedulingNotices: Array.isArray(parsed.schedulingNotices) ? parsed.schedulingNotices : [],
        adminSecurity: { ...defaultState.adminSecurity, ...(parsed.adminSecurity || {}) },
        adminEvents: Array.isArray(parsed.adminEvents) ? parsed.adminEvents : [],
        funnelDaily: parsed.funnelDaily && typeof parsed.funnelDaily === 'object' ? parsed.funnelDaily : {},
        roundStats: Array.isArray(parsed.roundStats) ? parsed.roundStats : []
      };
      recomputeAggregatedBotStats();
      normalizeScheduledItemsOnLoad();
      console.log('[AnalyticsStore] Local cache loaded from disk.');
    } catch (e) {
      console.warn('[AnalyticsStore] Error reading local analytics cache:', e);
      memoryStore = { ...defaultState };
    }
  } else {
    memoryStore = { ...defaultState };
  }

  // 2. VAPID keys from the environment (dev: throwaway keys for this run). Copies stored by older
  // versions are dropped so they are never written again.
  delete memoryStore.adminSecurity.vapidKeys;
  vapidKeys = resolveVapidKeys({ generate: () => webpush.generateVAPIDKeys() }).keys;

  // 3. Configure web-push
  if (vapidKeys) {
    try {
      webpush.setVapidDetails(
        'mailto:admin@bingo-online.app',
        vapidKeys.publicKey,
        vapidKeys.privateKey
      );
    } catch (err) {
      console.warn('[AnalyticsStore] Web push setup warning:', err.message);
    }
  }

  // 4. Ensure default admin password hash exists initially if absent
  // No default password in source: ADMIN_PASSWORD, a stored hash, or (dev) a throwaway one.
  {
    const admin = resolveAdminPassword({ hasStoredHash: Boolean(memoryStore.adminSecurity.passwordHash) });
    if (admin.password && !memoryStore.adminSecurity.passwordHash) setPassword(admin.password);
  }

  // 5. Connect and synchronize with PostgreSQL Cloud Database if DATABASE_URL is set
  try {
    const dbInit = await initDatabase();
    if (dbInit.connected) {
      const dbRows = await loadAllFromDatabase();
      if (dbRows && Object.keys(dbRows).length > 0) {
        if (dbRows.users) memoryStore.users = { ...memoryStore.users, ...dbRows.users };
        if (dbRows.hourly_activity) memoryStore.hourlyActivity = { ...memoryStore.hourlyActivity, ...dbRows.hourly_activity };
        if (dbRows.daily_unique_users) memoryStore.dailyUniqueUsers = { ...memoryStore.dailyUniqueUsers, ...dbRows.daily_unique_users };
        if (dbRows.bot_stats) memoryStore.botStats = { ...defaultState.botStats, ...dbRows.bot_stats };
        if (dbRows.multiplayer_stats) memoryStore.multiplayerStats = { ...defaultState.multiplayerStats, ...dbRows.multiplayer_stats };
        if (dbRows.push_subscriptions) memoryStore.pushSubscriptions = { ...memoryStore.pushSubscriptions, ...dbRows.push_subscriptions };
        if (dbRows.notifications_history) memoryStore.notificationsHistory = Array.isArray(dbRows.notifications_history) ? dbRows.notifications_history : [];
        if (dbRows.scheduled_notifications) memoryStore.scheduledNotifications = Array.isArray(dbRows.scheduled_notifications) ? dbRows.scheduled_notifications : [];
        if (dbRows.push_funnel) memoryStore.pushFunnel = { ...defaultState.pushFunnel, ...dbRows.push_funnel };
        if (dbRows.ai_auto_pilot) memoryStore.aiAutoPilot = { ...defaultState.aiAutoPilot, ...dbRows.ai_auto_pilot };
        if (dbRows.scheduling_notices) memoryStore.schedulingNotices = Array.isArray(dbRows.scheduling_notices) ? dbRows.scheduling_notices : [];
        if (dbRows.rooms && typeof dbRows.rooms === 'object') memoryStore.rooms = dbRows.rooms;
        if (Array.isArray(dbRows.admin_events)) memoryStore.adminEvents = dbRows.admin_events;
        if (dbRows.funnel_daily && typeof dbRows.funnel_daily === 'object') memoryStore.funnelDaily = { ...memoryStore.funnelDaily, ...dbRows.funnel_daily };
        if (Array.isArray(dbRows.round_stats)) memoryStore.roundStats = dbRows.round_stats;
        for (const [dbKey, field] of Object.entries(EXTRA_DB_KEYS)) {
          if (dbRows[dbKey] !== undefined && dbRows[dbKey] !== null) memoryStore[field] = dbRows[dbKey];
        }
        if (dbRows.admin_security && dbRows.admin_security.passwordHash) {
          memoryStore.adminSecurity = { ...defaultState.adminSecurity, ...dbRows.admin_security };
          delete memoryStore.adminSecurity.vapidKeys;
        }

        recomputeAggregatedBotStats();
        normalizeScheduledItemsOnLoad();
        flushToDisk();
        console.log('[AnalyticsStore] State successfully loaded and synced from PostgreSQL cloud database!');
      } else {
        console.log('[AnalyticsStore] Initializing fresh PostgreSQL store with current data...');
        await saveMultipleKeysToDatabase({
          users: memoryStore.users,
          hourly_activity: memoryStore.hourlyActivity,
          daily_unique_users: memoryStore.dailyUniqueUsers,
          bot_stats: memoryStore.botStats,
          multiplayer_stats: memoryStore.multiplayerStats,
          push_subscriptions: memoryStore.pushSubscriptions,
          notifications_history: memoryStore.notificationsHistory,
          scheduled_notifications: memoryStore.scheduledNotifications,
          push_funnel: memoryStore.pushFunnel,
          ai_auto_pilot: memoryStore.aiAutoPilot,
          scheduling_notices: memoryStore.schedulingNotices,
          admin_security: memoryStore.adminSecurity
        });
      }
    }
  } catch (err) {
    console.error('[AnalyticsStore] Error during PostgreSQL cloud sync:', err.message);
  }
}

// Atomic save to disk
function flushToDisk() {
  const startedAt = performance.now();
  try {
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(memoryStore, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
    lastFlushMs = performance.now() - startedAt;
    isDirty = false;
    diskWritable = true;
    lastFlushAt = Date.now();
    lastFlushOk = true;
  } catch (err) {
    diskWritable = false;
    lastFlushAt = Date.now();
    lastFlushOk = false;
    console.error('[AnalyticsStore] Error flushing to disk:', err);
  }
}

// Save dirty keys to PostgreSQL cloud database
async function flushStore() {
  flushToDisk();
  if (isDbConnected()) {
    try {
      const keys = dirtyDbKeys.size > 0 && !allDbDirty
        ? Array.from(dirtyDbKeys)
        : ['users', 'hourly_activity', 'daily_unique_users', 'bot_stats', 'multiplayer_stats', 'push_subscriptions', 'notifications_history', 'scheduled_notifications', 'push_funnel', 'ai_auto_pilot', 'scheduling_notices', 'admin_security', 'admin_events', 'funnel_daily', 'round_stats'];
      dirtyDbKeys.clear();
      allDbDirty = false;

      let allOk = true;
      for (const k of keys) {
        let ok = true;
        if (k === 'admin_events') ok = await saveKeyToDatabase('admin_events', memoryStore.adminEvents || []);
        else if (k === 'funnel_daily') ok = await saveKeyToDatabase('funnel_daily', memoryStore.funnelDaily || {});
        else if (k === 'round_stats') ok = await saveKeyToDatabase('round_stats', memoryStore.roundStats || []);
        else if (k === 'users') await saveKeyToDatabase('users', memoryStore.users);
        else if (k === 'hourly_activity') await saveKeyToDatabase('hourly_activity', memoryStore.hourlyActivity);
        else if (k === 'daily_unique_users') await saveKeyToDatabase('daily_unique_users', memoryStore.dailyUniqueUsers);
        else if (k === 'bot_stats') await saveKeyToDatabase('bot_stats', memoryStore.botStats);
        else if (k === 'multiplayer_stats') await saveKeyToDatabase('multiplayer_stats', memoryStore.multiplayerStats);
        else if (k === 'push_subscriptions') await saveKeyToDatabase('push_subscriptions', memoryStore.pushSubscriptions);
        else if (k === 'notifications_history') await saveKeyToDatabase('notifications_history', memoryStore.notificationsHistory);
        else if (k === 'scheduled_notifications') await saveKeyToDatabase('scheduled_notifications', memoryStore.scheduledNotifications);
        else if (k === 'push_funnel') await saveKeyToDatabase('push_funnel', memoryStore.pushFunnel);
        else if (k === 'ai_auto_pilot') await saveKeyToDatabase('ai_auto_pilot', memoryStore.aiAutoPilot);
        else if (k === 'scheduling_notices') await saveKeyToDatabase('scheduling_notices', memoryStore.schedulingNotices);
        else if (k === 'admin_security') await saveKeyToDatabase('admin_security', memoryStore.adminSecurity);
        else if (k === 'rooms') await saveKeyToDatabase('rooms', memoryStore.rooms || {});
        else if (EXTRA_DB_KEYS[k]) ok = await saveKeyToDatabase(k, memoryStore[EXTRA_DB_KEYS[k]] ?? null);
        if (ok === false) allOk = false;
      }
      lastFlushAt = Date.now();
      lastFlushOk = allOk;
    } catch (err) {
      lastFlushAt = Date.now();
      lastFlushOk = false;
      console.error('[AnalyticsStore] Error saving dirty keys to PostgreSQL:', err.message);
    }
  }
}

// Debounced save
function scheduleFlush(dbKey) {
  isDirty = true;
  if (dbKey) {
    dirtyDbKeys.add(dbKey);
  } else {
    allDbDirty = true;
  }
  if (!flushTimer) {
    // The write is synchronous and grows with the store (about 0.5 s at 50,000 users), so the
    // next one waits at least 20 times as long as the last took: writing never takes more than
    // about 5% of the event loop. 3 s while the store is small. docs/SCALING.md.
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushStore();
    }, Math.min(5 * 60 * 1000, Math.max(3000, Math.round(lastFlushMs * 20))));
  }
}

// Password hashing with scrypt & salt
export function setPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  memoryStore.adminSecurity.passwordSalt = salt;
  memoryStore.adminSecurity.passwordHash = hash;
  flushToDisk();
  if (isDbConnected()) {
    saveKeyToDatabase('admin_security', memoryStore.adminSecurity).catch(err => {
      console.error('[AnalyticsStore] Error saving new password to database:', err);
    });
  } else {
    scheduleFlush('admin_security');
  }
  return true;
}


export function verifyPassword(plainPassword) {
  if (!plainPassword || typeof plainPassword !== 'string') return false;

  // 1. If ADMIN_PASSWORD is set in Render environment, it has highest authority and survives all rebuilds
  if (process.env.ADMIN_PASSWORD && safeEqual(plainPassword, process.env.ADMIN_PASSWORD)) {
    return true;
  }

  // 2. Otherwise verify using salted scrypt hash
  const { passwordHash, passwordSalt } = memoryStore.adminSecurity;
  if (!passwordHash || !passwordSalt) return false;
  try {
    const testHash = crypto.scryptSync(plainPassword, passwordSalt, 64).toString('hex');
    const hashBuffer = Buffer.from(passwordHash, 'hex');
    const testBuffer = Buffer.from(testHash, 'hex');
    return crypto.timingSafeEqual(hashBuffer, testBuffer);
  } catch {
    return false;
  }
}

export function getVapidPublicKey() {
  return vapidKeys?.publicKey || '';
}

// Get YYYY-MM-DD in UTC
function getTodayKey(date = new Date()) {
  return date.toISOString().split('T')[0];
}

// Re-aggregate global bot stats from all users' persistent lifetime profiles
export function recomputeAggregatedBotStats() {
  const aggregated = {
    beginner: { total: 0, userWins: 0, botWins: 0, draws: 0 },
    intermediate: { total: 0, userWins: 0, botWins: 0, draws: 0 },
    pro: { total: 0, userWins: 0, botWins: 0, draws: 0 }
  };

  for (const user of Object.values(memoryStore.users || {})) {
    if (user && user.botStats) {
      for (const diff of ['beginner', 'intermediate', 'pro']) {
        const d = user.botStats[diff];
        if (d) {
          const tot = d.total || 0;
          const uW = d.userWins || 0;
          const bW = d.botWins || 0;
          const drw = d.draws !== undefined ? d.draws : Math.max(0, tot - uW - bW);

          aggregated[diff].total += tot;
          aggregated[diff].userWins += uW;
          aggregated[diff].botWins += bW;
          aggregated[diff].draws += drw;
        }
      }
    }
  }

  for (const diff of ['beginner', 'intermediate', 'pro']) {
    if (!memoryStore.botStats[diff]) {
      memoryStore.botStats[diff] = { total: 0, userWins: 0, botWins: 0, draws: 0 };
    }
    const curTot = Math.max(memoryStore.botStats[diff].total || 0, aggregated[diff].total);
    const curU = Math.max(memoryStore.botStats[diff].userWins || 0, aggregated[diff].userWins);
    const curB = Math.max(memoryStore.botStats[diff].botWins || 0, aggregated[diff].botWins);
    const rawDraws = Math.max(memoryStore.botStats[diff].draws || 0, aggregated[diff].draws);
    const curDraws = Math.max(rawDraws, Math.max(0, curTot - curU - curB));

    memoryStore.botStats[diff].total = curTot;
    memoryStore.botStats[diff].userWins = curU;
    memoryStore.botStats[diff].botWins = curB;
    memoryStore.botStats[diff].draws = curDraws;
  }

  const computedTotal = (memoryStore.botStats.beginner?.total || 0) + (memoryStore.botStats.intermediate?.total || 0) + (memoryStore.botStats.pro?.total || 0);
  memoryStore.botStats.totalMatches = Math.max(memoryStore.botStats.totalMatches || 0, computedTotal);
}

// Exclude admin user device from player counts and statistics
export function excludeAdminUser(userId) {
  if (!userId) return;
  let changed = false;
  if (memoryStore.users[userId]) {
    delete memoryStore.users[userId];
    changed = true;
  }
  const todayKey = getTodayKey();
  if (memoryStore.dailyUniqueUsers[todayKey]) {
    const initLen = memoryStore.dailyUniqueUsers[todayKey].length;
    memoryStore.dailyUniqueUsers[todayKey] = memoryStore.dailyUniqueUsers[todayKey].filter(id => id !== userId);
    if (memoryStore.dailyUniqueUsers[todayKey].length !== initLen) {
      changed = true;
    }
  }
  if (changed) {
    flushToDisk();
    if (isDbConnected()) {
      saveKeyToDatabase('users', memoryStore.users);
      saveKeyToDatabase('daily_unique_users', memoryStore.dailyUniqueUsers);
    }
    console.log(`[AnalyticsStore] Successfully purged admin device ${userId} from player metrics.`);
  }
}

// Record User Heartbeat / Visit
export function recordHeartbeat({ userId, isPwa, userAgent, lifetimeBotStats }) {
  if (!userId) return;
  if (memoryStore.users[userId]?.isAdmin) return;
  const now = Date.now();
  const todayKey = getTodayKey();
  // Hourly activity is bucketed in IST (day key and hour must agree)
  const hourlyDayKey = getTodayKeyIST();
  const currentHour = getHourIST();

  let user = memoryStore.users[userId];
  if (!user) {
    user = {
      id: userId,
      firstSeen: now,
      lastSeen: now,
      isPwa: Boolean(isPwa),
      installedAt: isPwa ? now : null,
      userAgent: userAgent ? userAgent.substring(0, 150) : '',
      visits: 1,
      botStats: lifetimeBotStats || null
    };
    memoryStore.users[userId] = user;
  } else {
    user.lastSeen = now;
    user.visits = (user.visits || 0) + 1;
    if (isPwa && !user.isPwa) {
      user.isPwa = true;
      if (!user.installedAt) user.installedAt = now;
    }
    if (lifetimeBotStats) {
      user.botStats = lifetimeBotStats;
    }
  }

  if (lifetimeBotStats) {
    recomputeAggregatedBotStats();
  }

  // Update hourly activity (IST day key + IST hour)
  if (!memoryStore.hourlyActivity[hourlyDayKey]) {
    memoryStore.hourlyActivity[hourlyDayKey] = new Array(24).fill(0);
  }
  memoryStore.hourlyActivity[hourlyDayKey][currentHour] = (memoryStore.hourlyActivity[hourlyDayKey][currentHour] || 0) + 1;

  // Track daily unique users
  if (!memoryStore.dailyUniqueUsers[todayKey]) {
    memoryStore.dailyUniqueUsers[todayKey] = [];
  }
  if (!memoryStore.dailyUniqueUsers[todayKey].includes(userId)) {
    memoryStore.dailyUniqueUsers[todayKey].push(userId);
  }

  scheduleFlush();
}

// Record User Installed PWA
export function recordInstall({ userId }) {
  if (!userId) return;
  const now = Date.now();
  let user = memoryStore.users[userId];
  if (user) {
    user.isPwa = true;
    user.installedAt = now;
  } else {
    memoryStore.users[userId] = {
      id: userId,
      firstSeen: now,
      lastSeen: now,
      isPwa: true,
      installedAt: now,
      visits: 1
    };
  }
  scheduleFlush();
}

// Record Bot Match
export function recordBotGame({ userId, difficulty, winner, lifetimeStats, durationMs }) {
  const diffKey = ['beginner', 'intermediate', 'pro'].includes(difficulty) ? difficulty : 'pro';
  incrementFunnel('botGamesStarted');

  if (typeof durationMs === 'number' && durationMs > 1000 && durationMs < 3600000) {
    memoryStore.botStats.totalDurationMs = (memoryStore.botStats.totalDurationMs || 0) + durationMs;
    memoryStore.botStats.matchesWithDuration = (memoryStore.botStats.matchesWithDuration || 0) + 1;
  }

  if (lifetimeStats && userId) {
    if (!memoryStore.users[userId]) {
      memoryStore.users[userId] = {
        id: userId,
        firstSeen: Date.now(),
        lastSeen: Date.now(),
        isPwa: false,
        visits: 1,
        botStats: lifetimeStats
      };
    } else {
      memoryStore.users[userId].botStats = lifetimeStats;
      memoryStore.users[userId].lastSeen = Date.now();
    }
    recomputeAggregatedBotStats();
  } else {
    memoryStore.botStats.totalMatches = (memoryStore.botStats.totalMatches || 0) + 1;
    const diffStats = memoryStore.botStats[diffKey] || { total: 0, userWins: 0, botWins: 0, draws: 0 };
    diffStats.total = (diffStats.total || 0) + 1;

    if (winner === 'user') {
      diffStats.userWins = (diffStats.userWins || 0) + 1;
    } else if (winner === 'bot') {
      diffStats.botWins = (diffStats.botWins || 0) + 1;
    } else if (winner === 'tie' || winner === 'draw') {
      diffStats.draws = (diffStats.draws || 0) + 1;
    }

    const dTot = diffStats.total || 0;
    const dU = diffStats.userWins || 0;
    const dB = diffStats.botWins || 0;
    diffStats.draws = diffStats.draws !== undefined
      ? Math.max(diffStats.draws, Math.max(0, dTot - dU - dB))
      : Math.max(0, dTot - dU - dB);

    memoryStore.botStats[diffKey] = diffStats;

    if (userId && memoryStore.users[userId]) {
      memoryStore.users[userId].lastSeen = Date.now();
    }
  }

  scheduleFlush('bot_stats');
}

// Batch Sync Offline Events
export function syncOfflineEvents(events = []) {
  if (!Array.isArray(events) || events.length === 0) return 0;
  let count = 0;
  for (const ev of events) {
    if (!ev || !ev.type) continue;
    if (ev.type === 'bot_game') {
      recordBotGame({
        userId: ev.userId,
        difficulty: ev.difficulty,
        winner: ev.winner,
        durationMs: ev.durationMs
      });
      count++;
    } else if (ev.type === 'install') {
      recordInstall({ userId: ev.userId });
      count++;
    } else if (ev.type === 'heartbeat') {
      recordHeartbeat({ userId: ev.userId, isPwa: ev.isPwa, userAgent: ev.userAgent });
      count++;
    }
  }
  return count;
}

// Record Multiplayer Event
export function recordMultiplayerRoomCreated() {
  memoryStore.multiplayerStats.roomsCreated = (memoryStore.multiplayerStats.roomsCreated || 0) + 1;
  scheduleFlush('multiplayer_stats');
}

export function recordMultiplayerGameCompleted({ durationMs, playerCount } = {}) {
  memoryStore.multiplayerStats.matchesCompleted = (memoryStore.multiplayerStats.matchesCompleted || 0) + 1;
  if (typeof durationMs === 'number' && durationMs > 1000 && durationMs < 3600000) {
    memoryStore.multiplayerStats.totalDurationMs = (memoryStore.multiplayerStats.totalDurationMs || 0) + durationMs;
    memoryStore.multiplayerStats.matchesWithDuration = (memoryStore.multiplayerStats.matchesWithDuration || 0) + 1;
  }
  if (typeof playerCount === 'number' && playerCount >= 2 && playerCount <= 4) {
    memoryStore.multiplayerStats.totalPlayerSlots = (memoryStore.multiplayerStats.totalPlayerSlots || 0) + playerCount;
    memoryStore.multiplayerStats.roomsSampledForSize = (memoryStore.multiplayerStats.roomsSampledForSize || 0) + 1;
  }
  scheduleFlush('multiplayer_stats');
}

// Push Subscriptions
// lang: the app language the device uses ('en' | 'hi'); every push to it is written in it.
// A repeat subscribe of the same endpoint keeps when it was first seen and what is known about it.
export function savePushSubscription({ userId, subscription, lang, playedOther }) {
  if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.endpoint) return false;
  const prev = memoryStore.pushSubscriptions[subscription.endpoint];
  memoryStore.pushSubscriptions[subscription.endpoint] = {
    ...(prev || {}),
    subscription,
    userId: userId || prev?.userId || null,
    createdAt: prev?.createdAt || Date.now(),
    lastSeenAt: Date.now(),
    lang: lang === 'hi' || lang === 'en' ? lang : (prev?.lang || 'en'),
    ...(playedOther === true && !prev?.playedOther ? { playedOther: Date.now() } : {})
  };
  scheduleFlush('push_subscriptions');
  return true;
}

// Language switch or a first game other than Bingo, for a subscription the server already has.
// Only known endpoints change; returns whether one did.
export function updatePushSubscription({ endpoint, lang, playedOther }) {
  if (typeof endpoint !== 'string' || !endpoint) return false;
  const item = memoryStore.pushSubscriptions[endpoint];
  if (!item) return false;
  let changed = false;
  if (Date.now() - (item.lastSeenAt || 0) > 24 * 60 * 60 * 1000) { item.lastSeenAt = Date.now(); scheduleFlush('push_subscriptions'); }
  if ((lang === 'en' || lang === 'hi') && item.lang !== lang) { item.lang = lang; changed = true; }
  if (playedOther === true && !item.playedOther) { item.playedOther = Date.now(); changed = true; }
  if (changed) scheduleFlush('push_subscriptions');
  return changed;
}

export function getPushSubscription(endpoint) {
  return typeof endpoint === 'string' ? memoryStore.pushSubscriptions[endpoint] || null : null;
}

// Subscribers per language, for the admin Notifications section.
export function pushLanguageCounts() {
  const out = { en: 0, hi: 0, playedOther: 0, total: 0 };
  for (const item of Object.values(memoryStore.pushSubscriptions || {})) {
    out.total += 1;
    if (item?.lang === 'hi') out.hi += 1; else out.en += 1;
    if (item?.playedOther) out.playedOther += 1;
  }
  return out;
}

export function removePushSubscription(endpoint) {
  if (endpoint && memoryStore.pushSubscriptions[endpoint]) {
    delete memoryStore.pushSubscriptions[endpoint];
    scheduleFlush('push_subscriptions');
  }
}

export function getPushSubscriptionsList() {
  return Object.values(memoryStore.pushSubscriptions || {});
}

// Push Prompt Funnel Tracker (shown / granted / denied)
export function recordPushPrompt({ status }) {
  if (!memoryStore.pushFunnel) {
    memoryStore.pushFunnel = { ...defaultState.pushFunnel };
  }
  if (status === 'shown') {
    memoryStore.pushFunnel.promptsShown = (memoryStore.pushFunnel.promptsShown || 0) + 1;
  } else if (status === 'granted') {
    memoryStore.pushFunnel.promptsGranted = (memoryStore.pushFunnel.promptsGranted || 0) + 1;
  } else if (status === 'denied') {
    memoryStore.pushFunnel.promptsDenied = (memoryStore.pushFunnel.promptsDenied || 0) + 1;
  }
  scheduleFlush('push_funnel');
}

// Push Click Tracker (tracks when recipient clicks notification)
export function recordPushClick({ pushId, userId }) {
  if (!memoryStore.pushFunnel) {
    memoryStore.pushFunnel = { ...defaultState.pushFunnel };
  }
  memoryStore.pushFunnel.totalClicks = (memoryStore.pushFunnel.totalClicks || 0) + 1;
  if (pushId && Array.isArray(memoryStore.notificationsHistory)) {
    const item = memoryStore.notificationsHistory.find(n => n.id === pushId);
    if (item) {
      item.clicksCount = (item.clicksCount || 0) + 1;
    }
  }
  scheduleFlush('push_funnel');
  scheduleFlush('notifications_history');
}

// Push Conversion Tracker (tracks when push clicker actually plays a game)
export function recordPushConvert({ pushId, userId }) {
  if (!memoryStore.pushFunnel) {
    memoryStore.pushFunnel = { ...defaultState.pushFunnel };
  }
  memoryStore.pushFunnel.totalConversions = (memoryStore.pushFunnel.totalConversions || 0) + 1;
  if (pushId && Array.isArray(memoryStore.notificationsHistory)) {
    const item = memoryStore.notificationsHistory.find(n => n.id === pushId);
    if (item) {
      item.conversionsCount = (item.conversionsCount || 0) + 1;
    }
  }
  scheduleFlush('push_funnel');
  scheduleFlush('notifications_history');
}

// Record Sent Notification
export function recordSentNotification({ id, title, message, url, deliveredCount, failedCount, hi = null, byLang = null }) {
  const record = {
    id: id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    title,
    message,
    ...(hi ? { hi } : {}),
    ...(byLang ? { byLang } : {}),
    url: url || '/',
    sentAt: Date.now(),
    deliveredCount: deliveredCount || 0,
    failedCount: failedCount || 0,
    clicksCount: 0,
    conversionsCount: 0
  };
  memoryStore.notificationsHistory.unshift(record);
  if (memoryStore.notificationsHistory.length > 100) {
    memoryStore.notificationsHistory = memoryStore.notificationsHistory.slice(0, 100);
  }
  scheduleFlush('notifications_history');
  return record;
}

export function getNotificationsHistory() {
  const history = memoryStore.notificationsHistory || [];
  // Exclude legacy reminder notices so the table strictly displays real delivered messages
  const clean = history.filter(item => {
    if (!item || !item.title) return false;
    if (item.title.startsWith('📅 Scheduled:')) return false;
    return true;
  });
  // Strictly sort descending by sentAt so the latest is always on top (upper)
  return clean.sort((a, b) => {
    const timeA = a.sentAt ? new Date(a.sentAt).getTime() : 0;
    const timeB = b.sentAt ? new Date(b.sentAt).getTime() : 0;
    return timeB - timeA;
  });
}

// Get YYYY-MM-DD in Indian Standard Time (IST)
export function getTodayKeyIST(date = new Date()) {
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(date.getTime() + istOffset);
  const y = istDate.getUTCFullYear();
  const m = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Get the 0-23 hour in Indian Standard Time (IST / Asia/Kolkata)
// One formatter for the process: building an Intl.DateTimeFormat costs milliseconds, and this runs
// on every heartbeat.
const IST_HOUR_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hour12: false,
  hourCycle: 'h23'
});
export function getHourIST(date = new Date()) {
  const formatted = IST_HOUR_FORMAT.format(date);
  const hour = parseInt(formatted, 10);
  // Some engines return "24" for midnight even with h23; normalise to 0
  if (!Number.isFinite(hour) || hour >= 24 || hour < 0) return 0;
  return hour;
}

// Retrieve notifications sent today + recent history for AI anti-repetition memory
export function getSentTodayAndRecent() {
  const todayKeyIST = getTodayKeyIST();
  const rawHistory = memoryStore.notificationsHistory || [];
  const history = rawHistory.filter(item => {
    if (!item || !item.title) return false;
    if (item.title.startsWith('📅 Scheduled:')) return false;
    return true;
  });
  const scheduled = memoryStore.scheduledNotifications || [];

  const sentTodayList = history.filter(item => {
    if (!item.sentAt) return false;
    return getTodayKeyIST(new Date(item.sentAt)) === todayKeyIST;
  });

  const pendingScheduledList = scheduled.filter(item => {
    return item.status === 'pending' && item.scheduledAt > Date.now();
  });

  return {
    sentTodayCount: sentTodayList.length,
    sentTodayList: sentTodayList.map(h => ({
      id: h.id,
      title: h.title,
      message: h.message,
      sentAt: h.sentAt,
      clicksCount: h.clicksCount || 0,
      conversionsCount: h.conversionsCount || 0
    })),
    recentList: history.slice(0, 10).map(h => ({
      id: h.id,
      title: h.title,
      message: h.message,
      sentAt: h.sentAt
    })),
    pendingScheduledCount: pendingScheduledList.length,
    pendingScheduledList: pendingScheduledList.map(s => ({
      id: s.id,
      title: s.title,
      message: s.message,
      scheduledAt: s.scheduledAt
    }))
  };
}

// -------------------------------------------------------------
// SCHEDULED PUSH NOTIFICATIONS (DIRECT DISPATCH)
// -------------------------------------------------------------
/**
 * Stamp the slot / date the item's text is written for. Always derived from the
 * item's own scheduledAt (IST), which is the single source of truth for its copy.
 */
function stampScheduledMoment(item) {
  const m = getMomentContext(item.scheduledAt);
  item.slotKey = m.slotKey;
  item.slotTitle = m.slotTitle;
  item.targetDateKey = m.dateKey;
  item.targetDayName = m.dayName;
  return m;
}

/** 'engine' when the text comes from the copy engine (pools / festival greeting), else 'admin'. */
function detectCopyOrigin(item) {
  if (item.source === 'ai_autopilot') return 'engine';
  return identifyEngineCopy(item.title, item.message) ? 'engine' : 'admin';
}

/** Anti-repeat memory for re-texting, without the item's own current text. */
function recentCopyExcluding(item) {
  const historyData = getSentTodayAndRecent();
  historyData.pendingScheduledList = (historyData.pendingScheduledList || []).filter(s => s.id !== item.id);
  return collectRecentSentCopy(historyData);
}

/** Replace the item's text with a fresh variant composed for `ms` (same anti-repeat memory). */
function recomposeScheduledCopy(item, ms, reason) {
  const composed = composeNotificationForMoment({ ms, recent: recentCopyExcluding(item) });
  item.previousTitle = item.title;
  item.previousMessage = item.message;
  item.title = composed.title;
  item.message = composed.message;
  item.url = composed.url || item.url || '/lobby';
  item.copyKind = composed.copyKind;
  item.festivalKey = composed.festivalKey;
  item.textSlotKey = composed.slotKey; // slot the final text belongs to (slotKey stays the scheduled one)
  item.copyOrigin = 'engine';
  item.retextReason = reason;
  item.retextedAt = Date.now();
  return composed;
}

/**
 * Make sure engine copy fits the moment the item is scheduled for (slot, weekday,
 * weekend, festival status of THAT date). Admin-written text is left alone.
 */
function ensureCopyFitsScheduledMoment(item, why) {
  const m = stampScheduledMoment(item);
  if (item.copyOrigin !== 'engine') return false;
  const fit = assessCopyForMoment(item.title, item.message, m);
  const festivalExpected = item.copyKind === 'festival_eve' ? m.nextDateKey : m.dateKey;
  const festivalMismatch = item.festivalKey && item.festivalKey !== festivalExpected;
  // Engine text we cannot recognise comes from an older pool (no day/time tags): rewrite it for the moment
  const legacyEngineText = fit.origin === 'admin';
  if (fit.fits && !festivalMismatch && !legacyEngineText) {
    if (fit.kind) item.copyKind = fit.kind;
    if (!item.festivalKey && (fit.kind === 'festival_greeting' || fit.kind === 'festive')) item.festivalKey = m.dateKey;
    if (!item.festivalKey && fit.kind === 'festival_eve') item.festivalKey = m.nextDateKey;
    return false;
  }
  const reason = `${why}: ${fit.reason || (legacyEngineText ? 'text came from an older copy pool' : 'festival text for another date')}; re-texted for ${m.slotTitle} on ${m.dayName}`;
  recomposeScheduledCopy(item, item.scheduledAt, reason);
  console.log(`[PushScheduler] ${reason} ("${item.previousTitle}" -> "${item.title}")`);
  return true;
}

/**
 * Called once after the store is loaded (disk and database):
 * - an item caught mid-dispatch by a restart ('processing') is never sent again
 * - legacy pending items get their slot/date stamp and, when engine-written, text that fits
 * - pending items inside the quiet hours move to the next 08:30 IST
 */
function normalizeScheduledItemsOnLoad() {
  const list = memoryStore.scheduledNotifications;
  if (!Array.isArray(list) || list.length === 0) return;
  let changed = false;
  for (const item of list) {
    if (!item) continue;
    if (item.status === 'processing') {
      item.status = 'sent';
      item.sentAt = item.sentAt || item.dispatchStartedAt || Date.now();
      item.note = 'Dispatch was interrupted by a restart; not sent again.';
      changed = true;
      continue;
    }
    if (item.status !== 'pending') continue;
    const allowed = nextAllowedSendTime(item.scheduledAt);
    if (allowed !== item.scheduledAt) {
      item.deferReason = `Quiet hours (23:00-08:00 IST): moved from ${formatTimeIST(item.scheduledAt, true)} to ${formatDateIST(allowed)} at ${formatTimeIST(allowed, true)}.`;
      item.scheduledAt = allowed;
      changed = true;
    }
    if (!item.copyOrigin) {
      item.copyOrigin = detectCopyOrigin(item);
      changed = true;
    }
    if (!item.slotKey || !item.targetDateKey) {
      ensureCopyFitsScheduledMoment(item, 'Migrated pending item');
      changed = true;
    }
  }
  if (changed) {
    list.sort((a, b) => a.scheduledAt - b.scheduledAt);
    scheduleFlush('scheduled_notifications');
  }
}

export async function schedulePushNotification({
  title,
  message,
  url,
  scheduledAt,
  source = 'manual',
  hi = null
}) {
  if (!title || !message) {
    throw new Error('Title and message are required.');
  }

  let time = typeof scheduledAt === 'number' ? scheduledAt : new Date(scheduledAt).getTime();
  if (isNaN(time) || time <= Date.now()) {
    throw new Error('Scheduled date and time must be set in the future.');
  }

  // If scheduled automatically via AI Auto-Pilot, strictly enforce minimum 2 hours review buffer
  if (source === 'ai_autopilot') {
    const minBuffer = Date.now() + 2 * 60 * 60 * 1000;
    if (time < minBuffer) {
      time = minBuffer + 15 * 60 * 1000;
    }
  }

  // Never land in the quiet hours (23:00-08:00 IST): move to the next 08:30 IST
  const requestedTime = time;
  time = nextAllowedSendTime(time);

  const schedId = `sched_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const item = {
    id: schedId,
    title: title.trim(),
    message: message.trim(),
    url: (url && url.trim()) || '/lobby',
    ...(hi && typeof hi.title === 'string' && typeof hi.message === 'string' && hi.title.trim() && hi.message.trim()
      ? { hi: { title: hi.title.trim().slice(0, 120), message: hi.message.trim().slice(0, 300) } } : {}),
    scheduledAt: time,
    createdAt: Date.now(),
    source, // 'manual' | 'ai_studio' | 'ai_autopilot'
    status: 'pending' // 'pending' | 'processing' | 'sent' | 'skipped' | 'failed' | 'cancelled'
  };
  if (time !== requestedTime) {
    item.deferReason = `Quiet hours (23:00-08:00 IST): moved from ${formatDateIST(requestedTime)} ${formatTimeIST(requestedTime, true)} to ${formatDateIST(time)} ${formatTimeIST(time, true)}.`;
  }
  item.copyOrigin = detectCopyOrigin(item);
  // Slot / date the text is written for, always from the final send time; engine copy is re-fitted if the time moved
  ensureCopyFitsScheduledMoment(item, 'Scheduled time differs from the moment the text was written for');

  if (!memoryStore.scheduledNotifications) {
    memoryStore.scheduledNotifications = [];
  }

  memoryStore.scheduledNotifications.push(item);
  memoryStore.scheduledNotifications.sort((a, b) => a.scheduledAt - b.scheduledAt);

  scheduleFlush('scheduled_notifications');
  return { scheduledItem: item };
}

export function getSchedulingNotices() {
  return [];
}

export function getAiAutoPilotConfig() {
  const cfg = memoryStore.aiAutoPilot || defaultState.aiAutoPilot;
  return {
    ...cfg,
    hasEnvKey: Boolean(process.env.GEMINI_API_KEY)
  };
}

export function updateAiAutoPilotConfig({ enabled, geminiApiKey }) {
  if (!memoryStore.aiAutoPilot) {
    memoryStore.aiAutoPilot = { ...defaultState.aiAutoPilot };
  }
  if (enabled !== undefined) {
    memoryStore.aiAutoPilot.enabled = Boolean(enabled);
  }
  if (geminiApiKey !== undefined) {
    memoryStore.aiAutoPilot.geminiApiKey = (typeof geminiApiKey === 'string' && geminiApiKey.trim())
      ? geminiApiKey.trim()
      : null;
  }
  scheduleFlush('ai_auto_pilot');
  return memoryStore.aiAutoPilot;
}

// The tick runs often; one run at a time, and after a run that failed or found nothing to send
// the next try waits AUTOPILOT_RETRY_MS (memory only: a restart may try once more).
const AUTOPILOT_RETRY_MS = 30 * 60 * 1000;
let autoPilotInFlight = false;
let autoPilotFailedAt = 0;

export async function processAiAutoPilotTick() {
  if (!memoryStore.aiAutoPilot || !memoryStore.aiAutoPilot.enabled) return;
  if (autoPilotInFlight) return;
  if (autoPilotFailedAt && Date.now() - autoPilotFailedAt < AUTOPILOT_RETRY_MS) return;

  const todayKey = getTodayKeyIST();
  if (memoryStore.aiAutoPilot.lastScheduledDate === todayKey) return;

  const now = Date.now();
  const hasPending = (memoryStore.scheduledNotifications || []).some(
    n => n.status === 'pending' && n.scheduledAt > now
  );
  if (hasPending) {
    return;
  }

  autoPilotInFlight = true;
  let scheduled = false;
  try {
    const stats = getAdminDashboardStats();
    const historyData = getSentTodayAndRecent();
    const effectiveKey = memoryStore.aiAutoPilot.geminiApiKey || process.env.GEMINI_API_KEY;
    // Rotate the daily send window: weighted by per-slot CTR when there is delivery data, else day-of-year rotation
    const preferredSlotKey = selectAutoPilotSlotKey(getNotificationsHistory(), now);
    const campaign = await generateSmartNotificationCampaign({
      stats,
      historyData,
      apiKey: effectiveKey,
      preferredSlotKey
    });

    if (campaign && campaign.suggestions && campaign.suggestions.length > 0) {
      const topPick = campaign.suggestions[0];
      let triggerTime = topPick.scheduledAt;
      // Strictly enforce minimum 2 hours advance buffer (and never the quiet hours).
      // schedulePushNotification re-fits the text if the time ends up in another slot/date.
      if (!triggerTime || triggerTime < now + 2 * 60 * 60 * 1000) {
        triggerTime = nextAllowedSendTime(now + 2 * 60 * 60 * 1000 + 15 * 60 * 1000);
      }

      await schedulePushNotification({
        title: topPick.title,
        message: topPick.message,
        url: topPick.url || '/lobby',
        scheduledAt: triggerTime,
        source: 'ai_autopilot'
      });

      memoryStore.aiAutoPilot.lastScheduledDate = todayKey;
      memoryStore.aiAutoPilot.lastRunAt = Date.now();
      scheduleFlush('ai_auto_pilot');
      scheduled = true;
      console.log(`[AI Auto-Pilot] Auto-scheduled daily campaign (2hr+ buffer, preferred slot: ${preferredSlotKey}): "${topPick.title}" for ${formatTimeIST(triggerTime, true)}`);
    }
  } catch (err) {
    console.error('[AI Auto-Pilot] Error in auto-pilot tick:', err);
  } finally {
    autoPilotInFlight = false;
    autoPilotFailedAt = scheduled ? 0 : Date.now();
  }
}

export function getScheduledNotifications() {
  if (!memoryStore.scheduledNotifications) {
    memoryStore.scheduledNotifications = [];
  }
  return memoryStore.scheduledNotifications.filter(item => item.status === 'pending');
}

export function cancelScheduledNotification(id) {
  if (!id || !memoryStore.scheduledNotifications) return false;
  const item = memoryStore.scheduledNotifications.find(n => n.id === id);
  if (item && item.status === 'pending') {
    item.status = 'cancelled';
    scheduleFlush();
    return true;
  }
  return false;
}

export function updateScheduledNotification(id, { title, message, url, scheduledAt, hi }) {
  if (!id || !memoryStore.scheduledNotifications) return null;
  const item = memoryStore.scheduledNotifications.find(n => n.id === id);
  if (!item || item.status !== 'pending') return null;

  let textChanged = false;
  if (title !== undefined && typeof title === 'string' && title.trim() && title.trim() !== item.title) {
    item.title = title.trim();
    textChanged = true;
  }
  if (message !== undefined && typeof message === 'string' && message.trim() && message.trim() !== item.message) {
    item.message = message.trim();
    textChanged = true;
  }
  if (url !== undefined && typeof url === 'string') {
    item.url = url.trim() || '/lobby';
  }
  if (hi !== undefined) {
    const ok = hi && typeof hi.title === 'string' && typeof hi.message === 'string' && hi.title.trim() && hi.message.trim();
    if (ok) item.hi = { title: hi.title.trim().slice(0, 120), message: hi.message.trim().slice(0, 300) };
    else delete item.hi;
  }
  if (textChanged) {
    // Text typed by the admin is theirs; engine text pasted back in is still engine text
    item.copyOrigin = identifyEngineCopy(item.title, item.message) ? 'engine' : 'admin';
    item.copyKind = undefined;
    item.festivalKey = null;
  }
  let timeChanged = false;
  if (scheduledAt !== undefined) {
    const timeMs = new Date(scheduledAt).getTime();
    if (!isNaN(timeMs) && timeMs > Date.now()) {
      const allowed = nextAllowedSendTime(timeMs);
      if (allowed !== timeMs) {
        item.deferReason = `Quiet hours (23:00-08:00 IST): moved from ${formatDateIST(timeMs)} ${formatTimeIST(timeMs, true)} to ${formatDateIST(allowed)} ${formatTimeIST(allowed, true)}.`;
      }
      timeChanged = allowed !== item.scheduledAt;
      item.scheduledAt = allowed;
    }
  }
  // A moved scheduledAt must not keep text written for the old slot/date
  ensureCopyFitsScheduledMoment(item, timeChanged ? 'Scheduled time was edited' : 'Scheduled text was edited');

  item.updatedAt = Date.now();
  memoryStore.scheduledNotifications.sort((a, b) => a.scheduledAt - b.scheduledAt);
  scheduleFlush();
  return item;
}

/** Persist the scheduled list right now (disk synchronously, database awaited) so a restart cannot lose a sent flag. */
async function persistScheduledNow() {
  flushToDisk();
  if (isDbConnected()) {
    try {
      await saveKeyToDatabase('scheduled_notifications', memoryStore.scheduledNotifications);
    } catch (err) {
      console.error('[PushScheduler] Error persisting scheduled notifications:', err.message);
    }
  }
}

/** Put a skipped scheduled item into the admin history (0 devices) with the reason. */
function recordSkippedNotification(item, reason) {
  const record = {
    id: `skip_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    title: `Skipped: ${item.title}`,
    message: `Not sent. ${reason}`,
    url: item.url || '/',
    sentAt: Date.now(),
    deliveredCount: 0,
    failedCount: 0,
    clicksCount: 0,
    conversionsCount: 0,
    status: 'skipped',
    skipReason: reason,
    scheduledId: item.id,
    scheduledAt: item.scheduledAt,
    originalMessage: item.message
  };
  memoryStore.notificationsHistory.unshift(record);
  if (memoryStore.notificationsHistory.length > 100) {
    memoryStore.notificationsHistory = memoryStore.notificationsHistory.slice(0, 100);
  }
  scheduleFlush('notifications_history');
  return record;
}

// In-flight guard: two overlapping ticks (slow push round-trips) must never double-send
let dispatchInFlight = false;

// Process any pending scheduled push notifications that have become due.
// Just before each send the ACTUAL current IST moment is re-evaluated (see evaluateScheduledDispatch):
// late items are skipped, quiet-hour items are deferred, engine copy for another slot/date is re-texted.
export async function processDueScheduledNotifications() {
  if (dispatchInFlight) return;
  if (!memoryStore.scheduledNotifications || memoryStore.scheduledNotifications.length === 0) return;
  dispatchInFlight = true;
  let touched = 0;
  try {
    const now = Date.now();
    const due = memoryStore.scheduledNotifications.filter(
      n => n.status === 'pending' && n.scheduledAt <= now
    );

    for (const item of due) {
      if (item.status !== 'pending') continue; // changed by an admin action meanwhile
      const decision = evaluateScheduledDispatch(item, Date.now());
      if (decision.action === 'wait' || decision.action === 'ignore') continue;
      touched++;

      if (decision.action === 'skip') {
        item.status = 'skipped';
        item.skippedAt = Date.now();
        item.skipReason = decision.reason;
        recordSkippedNotification(item, decision.reason);
        logEvent('warn', 'push-skipped', `Scheduled push "${item.title}" skipped: ${decision.reason}`, { reason: decision.reason, scheduledId: item.id, title: item.title });
        console.warn(`[PushScheduler] ${decision.reason} ("${item.title}")`);
        continue;
      }

      if (decision.action === 'defer') {
        item.scheduledAt = decision.deferToMs;
        item.deferReason = decision.reason;
        ensureCopyFitsScheduledMoment(item, 'Deferred out of the quiet hours');
        console.log(`[PushScheduler] ${decision.reason} ("${item.title}")`);
        continue;
      }

      if (decision.action === 'retext') {
        recomposeScheduledCopy(item, decision.moment.ms, decision.reason);
        console.log(`[PushScheduler] ${decision.reason} ("${item.previousTitle}" -> "${item.title}")`);
      } else if (decision.note) {
        item.note = decision.note;
        console.warn(`[PushScheduler] ${decision.note} ("${item.title}")`);
      }

      // Idempotency: mark + persist BEFORE the push goes out, so a restart mid-send cannot send it twice
      item.status = 'processing';
      item.sentAt = Date.now();
      item.dispatchStartedAt = item.sentAt;
      item.lateMinutes = decision.lateMinutes || 0;
      await persistScheduledNow();

      try {
        const result = await sendBroadcastPushNotification({
          title: item.title,
          message: item.message,
          url: item.url,
          hi: item.hi || null
        });
        item.status = 'sent';
        item.sentAt = Date.now();
        item.deliveredCount = result.deliveredCount || 0;
        item.failedCount = result.failedCount || 0;
        console.log(`[PushScheduler] Dispatched scheduled broadcast "${item.title}" to ${result.deliveredCount} devices (${item.slotKey || 'no slot'}, ${formatTimeIST(item.sentAt, true)}).`);
      } catch (err) {
        console.error(`[PushScheduler] Error dispatching scheduled notification "${item.id}":`, err);
        logEvent('error', 'push-failed', `Scheduled push "${item.title}" failed: ${err.message}`, { scheduledId: item.id, title: item.title, error: err.message });
        item.status = 'failed';
        item.error = err.message;
      }
    }
  } finally {
    dispatchInFlight = false;
  }

  if (touched > 0) {
    // Retain pending items and last 30 completed/cancelled items
    const pending = memoryStore.scheduledNotifications.filter(n => n.status === 'pending');
    const past = memoryStore.scheduledNotifications.filter(n => n.status !== 'pending').slice(-30);
    memoryStore.scheduledNotifications = [...pending, ...past];
    scheduleFlush();
  }
}

// Compute Statistics for Admin Dashboard
export function getAdminDashboardStats({ startDate, endDate } = {}) {
  const now = Date.now();
  const fiveMinutesAgo = now - 5 * 60 * 1000;
  const todayKey = getTodayKey();

  const allUsersList = Object.values(memoryStore.users).filter(u => u && !u.isAdmin);
  const totalUsers = allUsersList.length;

  // Active right now (heartbeat within 5 minutes)
  const currentlyActiveUsers = allUsersList.filter(u => u.lastSeen >= fiveMinutesAgo).length;

  // Installed PWA users vs Web browser users
  const pwaInstalledUsers = allUsersList.filter(u => u.isPwa).length;
  const webBrowserUsers = totalUsers - pwaInstalledUsers;

  // Today's active unique users
  const todayUniqueUsersList = memoryStore.dailyUniqueUsers[todayKey] || [];
  const todayActiveUsers = todayUniqueUsersList.length;

  // Peak activity of today (24-hour histogram, bucketed in IST)
  const todayHourly = memoryStore.hourlyActivity[getTodayKeyIST()] || new Array(24).fill(0);
  let peakHour = 0;
  let peakHourCount = 0;
  todayHourly.forEach((count, hour) => {
    if (count > peakHourCount) {
      peakHourCount = count;
      peakHour = hour;
    }
  });

  // Calculate Date-to-Date filtered range
  let filteredStartDate = startDate ? new Date(startDate) : new Date(now - 7 * 24 * 60 * 60 * 1000);
  let filteredEndDate = endDate ? new Date(endDate) : new Date(now);

  const startMs = filteredStartDate.getTime();
  const endMs = filteredEndDate.getTime() + 24 * 60 * 60 * 1000; // inclusive end of day

  // Users active in range
  const activeInRangeUsers = allUsersList.filter(u => u.lastSeen >= startMs && u.lastSeen <= endMs).length;

  // Previous comparison period of equal duration
  const periodDuration = endMs - startMs;
  const prevPeriodStart = startMs - periodDuration;
  const prevPeriodEnd = startMs;
  const activeInPrevRangeUsers = allUsersList.filter(u => u.lastSeen >= prevPeriodStart && u.lastSeen < prevPeriodEnd).length;

  let percentageChange = 0;
  if (activeInPrevRangeUsers > 0) {
    percentageChange = Math.round(((activeInRangeUsers - activeInPrevRangeUsers) / activeInPrevRangeUsers) * 1000) / 10;
  } else if (activeInRangeUsers > 0) {
    percentageChange = 100;
  }

  // Daily timeline for charts (last 14 days or selected range)
  const timelineDays = [];
  const timelineDates = Object.keys(memoryStore.dailyUniqueUsers).sort();
  const targetDays = timelineDates.slice(-14);
  for (const d of targetDays) {
    timelineDays.push({
      date: d,
      activeUsers: (memoryStore.dailyUniqueUsers[d] || []).length,
      pings: (memoryStore.hourlyActivity[d] || []).reduce((a, b) => a + b, 0)
    });
  }

  // Bot Statistics & Win Ratios
  const botStats = memoryStore.botStats;
  const calcRate = (count, total) => {
    if (!total || total === 0) return 0;
    return Math.round((count / total) * 1000) / 10;
  };

  const getDiffStats = (diff) => {
    const total = botStats[diff]?.total || 0;
    const userWins = botStats[diff]?.userWins || 0;
    const botWins = botStats[diff]?.botWins || 0;
    const rawDraws = botStats[diff]?.draws !== undefined
      ? botStats[diff].draws
      : Math.max(0, total - userWins - botWins);
    const draws = Math.max(rawDraws, Math.max(0, total - userWins - botWins));

    return {
      total,
      userWins,
      botWins,
      draws,
      userWinRate: calcRate(userWins, total),
      botWinRate: calcRate(botWins, total),
      drawRate: calcRate(draws, total)
    };
  };

  const botOverview = {
    totalMatches: botStats.totalMatches || 0,
    beginner: getDiffStats('beginner'),
    intermediate: getDiffStats('intermediate'),
    pro: getDiffStats('pro')
  };

  // Match durations and room size
  const avgBotDurationSeconds = (botStats.matchesWithDuration && botStats.matchesWithDuration > 0)
    ? Math.round((botStats.totalDurationMs || 0) / botStats.matchesWithDuration / 1000)
    : 0;

  const avgMultiplayerDurationSeconds = (memoryStore.multiplayerStats?.matchesWithDuration && memoryStore.multiplayerStats.matchesWithDuration > 0)
    ? Math.round((memoryStore.multiplayerStats.totalDurationMs || 0) / memoryStore.multiplayerStats.matchesWithDuration / 1000)
    : 0;

  const avgRoomSize = (memoryStore.multiplayerStats?.roomsSampledForSize && memoryStore.multiplayerStats.roomsSampledForSize > 0)
    ? Math.round(((memoryStore.multiplayerStats.totalPlayerSlots || 0) / memoryStore.multiplayerStats.roomsSampledForSize) * 10) / 10
    : (memoryStore.multiplayerStats?.roomsCreated > 0 ? 2.0 : 0);

  // Push funnel analytics
  const funnel = memoryStore.pushFunnel || {
    promptsShown: 0,
    promptsGranted: 0,
    promptsDenied: 0,
    totalClicks: 0,
    totalConversions: 0
  };

  const totalPushSubscribers = Object.keys(memoryStore.pushSubscriptions || {}).length;
  const optInRate = funnel.promptsShown > 0
    ? Math.round((funnel.promptsGranted / funnel.promptsShown) * 1000) / 10
    : (totalPushSubscribers > 0 ? 100 : 0);

  const totalDeliveredAcrossHistory = (memoryStore.notificationsHistory || []).reduce(
    (acc, item) => acc + (item.deliveredCount || 0),
    0
  );

  const overallCtr = totalDeliveredAcrossHistory > 0
    ? Math.round((funnel.totalClicks / totalDeliveredAcrossHistory) * 1000) / 10
    : 0;

  const overallConversionRate = funnel.totalClicks > 0
    ? Math.round((funnel.totalConversions / funnel.totalClicks) * 1000) / 10
    : 0;

  const pushFunnelStats = {
    promptsShown: funnel.promptsShown || 0,
    promptsGranted: funnel.promptsGranted || 0,
    promptsDenied: funnel.promptsDenied || 0,
    optInRate,
    totalClicks: funnel.totalClicks || 0,
    totalConversions: funnel.totalConversions || 0,
    overallCtr,
    overallConversionRate,
    totalDelivered: totalDeliveredAcrossHistory
  };

  return {
    overview: {
      totalUsers,
      currentlyActiveUsers,
      todayActiveUsers,
      pwaInstalledUsers,
      webBrowserUsers,
      peakHour: `${String(peakHour).padStart(2, '0')}:00 - ${String((peakHour + 1) % 24).padStart(2, '0')}:00`,
      peakHourPings: peakHourCount,
      activeInRangeUsers,
      percentageChange,
      totalPushSubscribers,
      totalRoomsCreated: memoryStore.multiplayerStats?.roomsCreated || 0,
      totalMatchesCompleted: memoryStore.multiplayerStats?.matchesCompleted || 0,
      avgBotDurationSeconds,
      avgMultiplayerDurationSeconds,
      avgRoomSize,
      pushFunnel: pushFunnelStats
    },
    todayHourlyActivity: todayHourly,
    activityTimeline: timelineDays,
    botOverview,
    multiplayerStats: memoryStore.multiplayerStats,
    pushFunnel: pushFunnelStats,
    persistenceStatus: {
      type: isDbConnected() ? 'postgres' : 'ephemeral',
      isConnected: isDbConnected(),
      databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
      dbError: getDbError()
    }
  };
}

// Broadcast Web Push to all subscribed users. `hi` ({ title, message }) is the Hindi text: Hindi
// subscribers get it when both fields are set, everyone else (and Hindi without it) the English.
export async function sendBroadcastPushNotification({ title, message, url, hi = null }) {
  const subscriptions = getPushSubscriptionsList();
  if (subscriptions.length === 0) {
    logEvent('warn', 'push-skipped', `Push "${title || 'Khel Mandi'}" not sent: no subscribers`, { reason: 'no-subscribers', title: title || null });
    return {
      success: true,
      deliveredCount: 0,
      failedCount: 0,
      message: 'No push subscribers registered yet.'
    };
  }

  const pushId = `push_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const hiTitle = hi && typeof hi.title === 'string' ? hi.title.trim() : '';
  const hiMessage = hi && typeof hi.message === 'string' ? hi.message.trim() : '';
  const hasHindi = Boolean(hiTitle && hiMessage);
  const payloadFor = (lang) => JSON.stringify({
    id: pushId,
    pushId,
    title: lang === 'hi' ? hiTitle : (title || 'Khel Mandi'),
    body: lang === 'hi' ? hiMessage : (message || 'See what is new in Khel Mandi.'),
    icon: '/icons/icon-v5-192.png',
    badge: '/icons/icon-v5-monochrome-512.png',
    url: url || '/',
    lang,
    timestamp: Date.now()
  });
  const payloads = { en: payloadFor('en'), hi: hasHindi ? payloadFor('hi') : null };

  let deliveredCount = 0;
  let failedCount = 0;
  const byLang = { en: 0, hi: 0 };

  const pushPromises = subscriptions.map(async (item) => {
    const lang = item.lang === 'hi' && payloads.hi ? 'hi' : 'en';
    try {
      await sendPush(item.subscription, payloads[lang], { timeout: 10000 });
      deliveredCount++;
      byLang[lang]++;
    } catch (err) {
      failedCount++;
      // If subscription expired or unsubscribed (404/410), prune from store
      if (err.statusCode === 404 || err.statusCode === 410) {
        removePushSubscription(item.subscription.endpoint);
      }
    }
  });

  await Promise.allSettled(pushPromises);

  const historyRecord = recordSentNotification({
    id: pushId,
    title,
    message,
    url,
    deliveredCount,
    failedCount,
    hi: hasHindi ? { title: hiTitle, message: hiMessage } : null,
    byLang
  });
  logEvent(failedCount && !deliveredCount ? 'warn' : 'info', 'push-sent', `Push "${title || 'Khel Mandi'}" sent: ${deliveredCount} delivered, ${failedCount} failed`, { pushId, title: title || null, delivered: deliveredCount, failed: failedCount });

  return {
    success: true,
    deliveredCount,
    failedCount,
    byLang,
    totalSubscribers: subscriptions.length,
    historyRecord
  };
}

// Export complete store payload for Admin backup
export function getBackupPayload() {
  return {
    version: '2.5.7',
    timestamp: Date.now(),
    users: memoryStore.users,
    hourlyActivity: memoryStore.hourlyActivity,
    dailyUniqueUsers: memoryStore.dailyUniqueUsers,
    botStats: memoryStore.botStats,
    multiplayerStats: memoryStore.multiplayerStats,
    pushSubscriptions: memoryStore.pushSubscriptions,
    notificationsHistory: memoryStore.notificationsHistory,
    scheduledNotifications: memoryStore.scheduledNotifications || [],
    schedulingNotices: memoryStore.schedulingNotices || [],
    aiAutoPilot: memoryStore.aiAutoPilot || defaultState.aiAutoPilot,
    pushFunnel: memoryStore.pushFunnel || defaultState.pushFunnel
  };
}

// Restore & merge backup snapshot to memory store and disk
export function restoreBackupData(backupData) {
  if (!backupData || typeof backupData !== 'object') return false;

  // 1. Merge users
  if (backupData.users && typeof backupData.users === 'object') {
    memoryStore.users = {
      ...memoryStore.users,
      ...backupData.users
    };
  }

  // 2. Merge bot stats with maximums so no counts are ever reduced
  if (backupData.botStats && typeof backupData.botStats === 'object') {
    for (const diff of ['beginner', 'intermediate', 'pro']) {
      const src = backupData.botStats[diff];
      if (src) {
        if (!memoryStore.botStats[diff]) {
          memoryStore.botStats[diff] = { total: 0, userWins: 0, botWins: 0, draws: 0 };
        }
        memoryStore.botStats[diff].total = Math.max(memoryStore.botStats[diff].total || 0, src.total || 0);
        memoryStore.botStats[diff].userWins = Math.max(memoryStore.botStats[diff].userWins || 0, src.userWins || 0);
        memoryStore.botStats[diff].botWins = Math.max(memoryStore.botStats[diff].botWins || 0, src.botWins || 0);
        const srcDraws = src.draws !== undefined ? src.draws : Math.max(0, (src.total || 0) - (src.userWins || 0) - (src.botWins || 0));
        const curDraws = Math.max(memoryStore.botStats[diff].draws || 0, srcDraws);
        memoryStore.botStats[diff].draws = Math.max(curDraws, Math.max(0, memoryStore.botStats[diff].total - memoryStore.botStats[diff].userWins - memoryStore.botStats[diff].botWins));
      }
    }
    const computedTotal = (memoryStore.botStats.beginner?.total || 0) + (memoryStore.botStats.intermediate?.total || 0) + (memoryStore.botStats.pro?.total || 0);
    memoryStore.botStats.totalMatches = Math.max(
      memoryStore.botStats.totalMatches || 0,
      backupData.botStats.totalMatches || 0,
      computedTotal
    );
  }

  // 3. Merge push subscriptions
  if (backupData.pushSubscriptions && typeof backupData.pushSubscriptions === 'object') {
    memoryStore.pushSubscriptions = {
      ...memoryStore.pushSubscriptions,
      ...backupData.pushSubscriptions
    };
  }

  // 4. Merge notifications history
  if (Array.isArray(backupData.notificationsHistory)) {
    const existingIds = new Set(memoryStore.notificationsHistory.map(n => n.id));
    for (const notif of backupData.notificationsHistory) {
      if (notif && notif.id && !existingIds.has(notif.id)) {
        memoryStore.notificationsHistory.push(notif);
        existingIds.add(notif.id);
      }
    }
    memoryStore.notificationsHistory.sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0));
  }

  // 5. Merge scheduled notifications
  if (Array.isArray(backupData.scheduledNotifications)) {
    if (!memoryStore.scheduledNotifications) memoryStore.scheduledNotifications = [];
    const existingSchedIds = new Set(memoryStore.scheduledNotifications.map(s => s.id));
    for (const sched of backupData.scheduledNotifications) {
      if (sched && sched.id && !existingSchedIds.has(sched.id)) {
        memoryStore.scheduledNotifications.push(sched);
        existingSchedIds.add(sched.id);
      }
    }
    memoryStore.scheduledNotifications.sort((a, b) => a.scheduledAt - b.scheduledAt);
  }

  // 6. Merge multiplayer stats
  if (backupData.multiplayerStats) {
    memoryStore.multiplayerStats.roomsCreated = Math.max(
      memoryStore.multiplayerStats.roomsCreated || 0,
      backupData.multiplayerStats.roomsCreated || 0
    );
    memoryStore.multiplayerStats.matchesCompleted = Math.max(
      memoryStore.multiplayerStats.matchesCompleted || 0,
      backupData.multiplayerStats.matchesCompleted || 0
    );
  }

  // 7. Merge push funnel
  if (backupData.pushFunnel && typeof backupData.pushFunnel === 'object') {
    if (!memoryStore.pushFunnel) memoryStore.pushFunnel = { ...defaultState.pushFunnel };
    memoryStore.pushFunnel.promptsShown = Math.max(memoryStore.pushFunnel.promptsShown || 0, backupData.pushFunnel.promptsShown || 0);
    memoryStore.pushFunnel.promptsGranted = Math.max(memoryStore.pushFunnel.promptsGranted || 0, backupData.pushFunnel.promptsGranted || 0);
    memoryStore.pushFunnel.promptsDenied = Math.max(memoryStore.pushFunnel.promptsDenied || 0, backupData.pushFunnel.promptsDenied || 0);
    memoryStore.pushFunnel.totalClicks = Math.max(memoryStore.pushFunnel.totalClicks || 0, backupData.pushFunnel.totalClicks || 0);
    memoryStore.pushFunnel.totalConversions = Math.max(memoryStore.pushFunnel.totalConversions || 0, backupData.pushFunnel.totalConversions || 0);
  }

  // 8. Merge AI Auto-Pilot & Scheduling Notices
  if (backupData.aiAutoPilot && typeof backupData.aiAutoPilot === 'object') {
    memoryStore.aiAutoPilot = {
      ...defaultState.aiAutoPilot,
      ...(memoryStore.aiAutoPilot || {}),
      ...backupData.aiAutoPilot
    };
  }
  if (Array.isArray(backupData.schedulingNotices)) {
    if (!memoryStore.schedulingNotices) memoryStore.schedulingNotices = [];
    const existingNoticeIds = new Set(memoryStore.schedulingNotices.map(n => n.id));
    for (const notice of backupData.schedulingNotices) {
      if (notice && notice.id && !existingNoticeIds.has(notice.id)) {
        memoryStore.schedulingNotices.push(notice);
        existingNoticeIds.add(notice.id);
      }
    }
  }

  // Re-aggregate and flush to disk
  recomputeAggregatedBotStats();
  flushToDisk();

  // Also sync all restored data to PostgreSQL cloud database
  if (isDbConnected()) {
    saveMultipleKeysToDatabase({
      users: memoryStore.users,
      hourly_activity: memoryStore.hourlyActivity,
      daily_unique_users: memoryStore.dailyUniqueUsers,
      bot_stats: memoryStore.botStats,
      multiplayer_stats: memoryStore.multiplayerStats,
      push_subscriptions: memoryStore.pushSubscriptions,
      notifications_history: memoryStore.notificationsHistory,
      scheduled_notifications: memoryStore.scheduledNotifications,
      scheduling_notices: memoryStore.schedulingNotices,
      ai_auto_pilot: memoryStore.aiAutoPilot,
      push_funnel: memoryStore.pushFunnel,
      admin_security: memoryStore.adminSecurity
    }).catch(err => console.error('[Restore] PostgreSQL sync error:', err.message));
  }
  return true;
}

// Initialize on module import
// Generic accessors for the extra keys above (support inbox, admin push subscriptions).
export function saveStoreKey(dbKey, value) {
  const field = EXTRA_DB_KEYS[dbKey];
  if (!field) return false;
  memoryStore[field] = value;
  scheduleFlush(dbKey);
  return true;
}

export function loadStoreKey(dbKey) {
  const field = EXTRA_DB_KEYS[dbKey];
  return field ? memoryStore[field] : undefined;
}

// Room snapshots live in the store too, so a restart becomes a short pause for the players in a room.
export function saveRoomsSnapshot(snapshot) {
  memoryStore.rooms = snapshot || {};
  scheduleFlush('rooms');
}

export function loadRoomsSnapshot() {
  return memoryStore.rooms && typeof memoryStore.rooms === 'object' ? memoryStore.rooms : {};
}

// ---------------------------------------------------------------------------------------------
// Admin: event log persistence, per-day funnel counters, round statistics, retention, health.
// Every write here is best-effort; a failure is logged and never reaches the game handlers.
// ---------------------------------------------------------------------------------------------
const DAY_MS = 24 * 60 * 60 * 1000;
const FUNNEL_COUNTERS = ['lobbyOpens', 'roomsCreated', 'roomsJoined', 'cardsSubmitted', 'roundsStarted', 'roundsFinished', 'replays', 'botGamesStarted'];
const FUNNEL_KEEP_DAYS = 120;
const ROUND_STATS_CAP = 500;

export function saveAdminEvents(list) {
  try {
    memoryStore.adminEvents = Array.isArray(list) ? list.slice(-200) : [];
    scheduleFlush('admin_events');
  } catch (err) {
    console.warn('[AnalyticsStore] Could not save admin events:', err.message);
  }
}

export function loadAdminEvents() {
  return Array.isArray(memoryStore.adminEvents) ? memoryStore.adminEvents : [];
}

function istDayKeyDaysAgo(daysAgo) {
  return getTodayKeyIST(new Date(Date.now() - daysAgo * DAY_MS));
}

export function incrementFunnel(counter, n = 1) {
  try {
    if (!FUNNEL_COUNTERS.includes(counter)) return;
    if (!memoryStore.funnelDaily || typeof memoryStore.funnelDaily !== 'object') memoryStore.funnelDaily = {};
    const key = getTodayKeyIST();
    const day = memoryStore.funnelDaily[key] || (memoryStore.funnelDaily[key] = {});
    day[counter] = (day[counter] || 0) + n;
    const keys = Object.keys(memoryStore.funnelDaily).sort();
    while (keys.length > FUNNEL_KEEP_DAYS) delete memoryStore.funnelDaily[keys.shift()];
    scheduleFlush('funnel_daily');
  } catch (err) {
    console.warn('[AnalyticsStore] Could not count funnel step:', err.message);
  }
}

export function appendRoundStat(stat) {
  try {
    if (!stat || typeof stat !== 'object') return;
    if (!Array.isArray(memoryStore.roundStats)) memoryStore.roundStats = [];
    memoryStore.roundStats.push(stat);
    if (memoryStore.roundStats.length > ROUND_STATS_CAP) {
      memoryStore.roundStats.splice(0, memoryStore.roundStats.length - ROUND_STATS_CAP);
    }
    scheduleFlush('round_stats');
  } catch (err) {
    console.warn('[AnalyticsStore] Could not record round stat:', err.message);
  }
}

function clampDays(days, fallback = 7) {
  const n = parseInt(days, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(90, Math.max(1, n));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function avg1(values) {
  const nums = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return round1(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function percent1(part, base) {
  if (!base) return null;
  return round1((part / base) * 100);
}

// Retention is measured against dailyUniqueUsers, which is keyed by UTC day (see recordHeartbeat),
// so cohort days are built with the same key function. Only completed days count, and a cohort
// is used only if its day N falls inside the days the activity log covers.
function computeRetention() {
  const daily = memoryStore.dailyUniqueUsers || {};
  const dayKeys = Object.keys(daily).sort();
  const earliestKey = dayKeys[0] || null;
  const todayKey = getTodayKey();
  const daySets = new Map();
  const setFor = (key) => {
    if (!daySets.has(key)) daySets.set(key, new Set(daily[key] || []));
    return daySets.get(key);
  };
  const users = Object.values(memoryStore.users || {}).filter(u => u && u.id && !u.isAdmin && typeof u.firstSeen === 'number');

  const rateFor = (n) => {
    if (!earliestKey) return null;
    let base = 0;
    let retained = 0;
    for (const u of users) {
      const dayN = getTodayKey(new Date(u.firstSeen + n * DAY_MS));
      if (dayN >= todayKey || dayN < earliestKey) continue;
      base++;
      if (setFor(dayN).has(u.id)) retained++;
    }
    return base < 5 ? null : percent1(retained, base);
  };

  const unionDays = (from, to) => {
    const set = new Set();
    for (let d = from; d <= to; d++) {
      for (const id of daily[getTodayKey(new Date(Date.now() - d * DAY_MS))] || []) set.add(id);
    }
    return set;
  };
  const thisWeek = unionDays(0, 6);
  const prevWeek = unionDays(7, 13);
  let both = 0;
  for (const id of thisWeek) if (prevWeek.has(id)) both++;

  return {
    d1: rateFor(1),
    d7: rateFor(7),
    d30: rateFor(30),
    returningShare7d: thisWeek.size < 5 ? null : percent1(both, thisWeek.size)
  };
}

export function getFunnelReport({ days } = {}) {
  const span = clampDays(days);
  const stored = memoryStore.funnelDaily || {};
  const rows = [];
  const totals = {};
  for (const c of FUNNEL_COUNTERS) totals[c] = 0;
  for (let i = span - 1; i >= 0; i--) {
    const date = istDayKeyDaysAgo(i);
    const row = { date };
    const day = stored[date] || {};
    for (const c of FUNNEL_COUNTERS) {
      row[c] = day[c] || 0;
      totals[c] += row[c];
    }
    rows.push(row);
  }

  const cutoff = Date.now() - span * DAY_MS;
  const recentRounds = (memoryStore.roundStats || []).filter(r => r && r.at >= cutoff);
  const roomIds = new Set(recentRounds.map(r => r.roomId).filter(Boolean));
  const retention = computeRetention();
  retention.avgRoundsPerRoom = roomIds.size ? round1(recentRounds.length / roomIds.size) : null;

  return { days: rows, totals, retention };
}

export function getBalanceReport({ days } = {}) {
  const span = clampDays(days);
  const cutoff = Date.now() - span * DAY_MS;
  const rounds = (memoryStore.roundStats || []).filter(r => r && typeof r.at === 'number' && r.at >= cutoff);

  const byPlayerCount = {};
  for (const n of [2, 3, 4]) {
    const subset = rounds.filter(r => r.playerCount === n);
    byPlayerCount[n] = { rounds: subset.length, avgCalls: avg1(subset.map(r => r.calls)) };
  }

  const daily = [];
  for (let i = span - 1; i >= 0; i--) {
    const date = istDayKeyDaysAgo(i);
    const subset = rounds.filter(r => getTodayKeyIST(new Date(r.at)) === date);
    daily.push({ date, rounds: subset.length, avgCalls: avg1(subset.map(r => r.calls)) });
  }

  const durations = rounds.map(r => (typeof r.durationMs === 'number' ? r.durationMs / 1000 : null));
  const turns = rounds.map(r => (typeof r.avgTurnMs === 'number' ? r.avgTurnMs / 1000 : null));
  return {
    rounds: rounds.length,
    avgCalls: avg1(rounds.map(r => r.calls)),
    avgDurationSec: avg1(durations),
    avgTurnSec: avg1(turns),
    drawRate: rounds.length >= 5 ? percent1(rounds.filter(r => r.draw).length, rounds.length) : null,
    avgLoserLines: avg1(rounds.map(r => r.loserMaxLines)),
    byPlayerCount,
    daily
  };
}

export function getStoreHealth() {
  const postgres = isDbConnected();
  return {
    mode: postgres ? 'postgres' : (diskWritable ? 'disk' : 'memory'),
    connected: postgres ? true : diskWritable,
    lastFlushAt,
    lastFlushOk,
    dbError: postgres ? null : (getDbError() || null)
  };
}

// Write everything that is pending right now (used on shutdown).
export function flushStoreNow() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  flushToDisk();
}

// Every store key with its current value, for the admin backup download.
export function getStoreKeys() {
  return keysFromState(memoryStore);
}

// Apply a privacy.js change to the live store and write the changed keys now.
async function mutateStore(change) {
  await storeReady;
  const keys = keysFromState(memoryStore);
  const result = change(keys);
  if (!result.changed.length) return result;
  for (const k of result.changed) memoryStore[KEY_TO_FIELD[k]] = keys[k];
  flushToDisk();
  if (isDbConnected()) {
    for (const k of result.changed) {
      if (!(await saveKeyToDatabase(k, keys[k]))) {
        scheduleFlush(k); // try again with the next flush
        result.pending = true;
      }
    }
  }
  return result;
}

// Delete one person's records (privacy.js). dryRun works on a copy and writes nothing.
export async function eraseStorePerson(id, { dryRun = false } = {}) {
  if (!dryRun) return mutateStore((keys) => erasePerson(keys, id));
  await storeReady;
  return erasePerson(structuredClone(keysFromState(memoryStore)), id);
}

// Expiry of old records: once at start, then daily. Limits come from the environment (privacy.js).
export function pruneExpiredRecords(now = Date.now()) {
  return mutateStore((keys) => expireRecords(keys, retentionFromEnv(), now));
}

// Resolves once the local cache and, when configured, the database have been read.
export const storeReady = loadStore();

// Start recurring background scheduler (checks every 20 seconds for due notifications & auto-pilot tick)
setInterval(() => {
  processDueScheduledNotifications().catch(err => {
    console.error('[PushScheduler] Background job error:', err);
  });
  processAiAutoPilotTick().catch(err => {
    console.error('[AiAutoPilot] Background ticker error:', err);
  });
}, 20000);

const prune = () => pruneExpiredRecords()
  .then((r) => { if (r.changed.length) console.log('[Retention] Removed expired records:', JSON.stringify(r.removed)); })
  .catch((err) => console.warn('[Retention] Prune failed:', err.message));
storeReady.then(prune);
setInterval(prune, 24 * 60 * 60 * 1000).unref?.();
