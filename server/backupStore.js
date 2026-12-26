// The whole store as one { databaseKey: value } map, and the backup file format. Used by
// tools/backup, tools/privacy, the admin backup download and analyticsStore.js. No side effects on
// import: the tools must be able to read the store without starting the server's timers.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { initDatabase, loadAllFromDatabase, saveKeyToDatabase, closeDatabase } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const BACKUP_FORMAT = 'khelo-backup';

// memoryStore field (local analytics.json) -> bingo_store key (PostgreSQL). A new key in
// analyticsStore.js goes here too (test/backup.test.mjs checks).
export const FIELD_TO_KEY = {
  users: 'users',
  hourlyActivity: 'hourly_activity',
  dailyUniqueUsers: 'daily_unique_users',
  botStats: 'bot_stats',
  multiplayerStats: 'multiplayer_stats',
  pushSubscriptions: 'push_subscriptions',
  notificationsHistory: 'notifications_history',
  scheduledNotifications: 'scheduled_notifications',
  pushFunnel: 'push_funnel',
  aiAutoPilot: 'ai_auto_pilot',
  schedulingNotices: 'scheduling_notices',
  adminSecurity: 'admin_security',
  adminEvents: 'admin_events',
  funnelDaily: 'funnel_daily',
  roundStats: 'round_stats',
  rooms: 'rooms',
  supportMessages: 'support_messages',
  adminPushSubscriptions: 'admin_push_subscriptions',
  friendsData: 'friends_data',
  announcement: 'announcement',
  clientErrors: 'client_errors',
  leaderboardData: 'leaderboard_data',
  seasonalEvents: 'seasonal_events',
  gameStats: 'game_stats',
  progressData: 'progress_data',
  softLaunch: 'soft_launch',
  pushAlerts: 'push_alerts',
  gameRooms: 'game_rooms',
  runnerBoard: 'runnerBoard',
  trustData: 'trust_data',
  siteSettings: 'site_settings',
  rankedData: 'ranked_data',
  socialData: 'social_data'
};
export const KEY_TO_FIELD = Object.fromEntries(Object.entries(FIELD_TO_KEY).map(([f, k]) => [k, f]));

const rename = (obj, map) => Object.fromEntries(
  Object.entries(obj || {}).filter(([, v]) => v !== undefined).map(([k, v]) => [Object.hasOwn(map, k) ? map[k] : k, v])
);
export const keysFromState = (state) => rename(state, FIELD_TO_KEY);
export const stateFromKeys = (keys) => rename(keys, KEY_TO_FIELD);

// For a download through the browser: no password hash, VAPID private key or API key. A restore
// leaves keys that are not in the file as they are.
export function redactSecrets(keys) {
  const out = { ...keys };
  delete out.admin_security;
  if (out.ai_auto_pilot) out.ai_auto_pilot = { ...out.ai_auto_pilot, geminiApiKey: undefined };
  return out;
}

export function encodeBackup(keys, source) {
  return zlib.gzipSync(JSON.stringify({ format: BACKUP_FORMAT, version: 1, createdAt: new Date().toISOString(), source, keys }));
}

export function decodeBackup(buffer) {
  let parsed;
  try {
    parsed = JSON.parse(zlib.gunzipSync(buffer).toString('utf8'));
  } catch {
    throw new Error('Not a readable backup file (expected gzip JSON).');
  }
  if (parsed?.format !== BACKUP_FORMAT || !parsed.keys || typeof parsed.keys !== 'object' || Array.isArray(parsed.keys)) {
    throw new Error('Not a Khel Mandi backup file.');
  }
  return parsed;
}

export function backupFileName(prefix = 'khelo-backup', date = new Date()) {
  return `${prefix}-${date.toISOString().replace(/[:.]/g, '-')}.json.gz`;
}

export function writeBackupFile(folder, keys, source, prefix) {
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, backupFileName(prefix));
  fs.writeFileSync(file, encodeBackup(keys, source), { flag: 'wx', mode: 0o600 });
  return file;
}

// The store a command-line tool works on: PostgreSQL when DATABASE_URL is set (environment or
// .env), else the local analytics.json. --local or --data-dir never touch a database. A database
// that is configured but unreachable is an error, never a silent fall back to the disk copy.
export async function openStore({ local = false, dataDir } = {}) {
  if (!local && !dataDir) {
    const db = await initDatabase();
    if (db.connected) {
      return {
        source: 'postgres',
        async read() {
          const keys = await loadAllFromDatabase();
          if (!keys) throw new Error('Could not read the database.');
          return keys;
        },
        async write(changes) {
          for (const [key, value] of Object.entries(changes)) {
            if (!(await saveKeyToDatabase(key, value))) throw new Error(`Could not write key "${key}". Some keys may already be written.`);
          }
        },
        close: closeDatabase
      };
    }
    if (db.reason !== 'NO_DATABASE_URL') throw new Error(`DATABASE_URL is set but the database is unreachable: ${db.error}`);
  }
  const dir = path.resolve(dataDir || process.env.BINGO_DATA_DIR || path.join(here, 'data'));
  const file = path.join(dir, 'analytics.json');
  const readState = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  return {
    source: 'local',
    async read() {
      if (!fs.existsSync(file)) throw new Error(`No store found at ${file}`);
      return keysFromState(readState());
    },
    async write(changes) {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.tool.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ ...readState(), ...stateFromKeys(changes) }, null, 2), 'utf8');
      fs.renameSync(tmp, file);
    },
    async close() {}
  };
}
