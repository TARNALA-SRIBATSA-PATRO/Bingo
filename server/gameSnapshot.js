// Snapshots of Khelo game rooms (server/gameRooms.js), so a restart or deploy is a short pause
// instead of a lost game, as Bingo rooms already are (index.js). Pure helpers: gameRooms.js owns
// the timers, saving and restoring.
//
// A snapshot is { v, at, rooms: [room...] } stored under the store key 'game_rooms'. Each room
// carries `fp`, a fingerprint of its game's rules code: after a deploy that changed a game's rules
// its saved state may no longer fit, so those rooms are dropped (the players hear the game was
// updated) and every other room comes back.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const SNAPSHOT_VERSION = 1;
export const SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000; // an older snapshot is from another era: ignore
const MAX_ROOM_BYTES = 256 * 1024; // a room bigger than this is not saved

const GAMES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'games');
const fpCache = new Map();

function jsFiles(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isFile() && /\.(m?js|json)$/.test(e.name) && !/\.test\.m?js$/.test(e.name) && e.name !== 'policy.json')
      .map(e => path.join(dir, e.name))
      .sort();
  } catch {
    return [];
  }
}

// The game's folder plus every sibling folder its files import from ('../cards/deck.js'), followed
// recursively: a shared kit that changes drops the rooms of the games that use it.
function gameFolders(gameId) {
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name) || !/^[a-z0-9_-]{2,30}$/.test(name)) return;
    const dir = path.join(GAMES_DIR, name);
    const files = jsFiles(dir);
    if (!files.length) return;
    seen.add(name);
    for (const f of files) {
      let src = '';
      try { src = fs.readFileSync(f, 'utf8'); } catch {}
      for (const m of src.matchAll(/from\s+['"]\.\.\/([a-z0-9_-]+)\//g)) visit(m[1]);
    }
  };
  visit(gameId);
  return [...seen].sort();
}

// Fingerprint of a game's rules: `rules.stateVersion` when the module declares one (a module can
// keep old snapshots valid across edits that do not change the state shape), else a hash of the
// files in the game's folder and the shared kits it imports.
export function rulesFingerprint(gameId, rules) {
  if (rules && (typeof rules.stateVersion === 'string' || typeof rules.stateVersion === 'number')) return `v:${rules.stateVersion}`;
  if (fpCache.has(gameId)) return fpCache.get(gameId);
  const h = crypto.createHash('sha1');
  const folders = /^[a-z0-9]{2,20}$/.test(gameId) ? gameFolders(gameId) : [];
  if (folders.length) {
    for (const name of folders) {
      for (const f of jsFiles(path.join(GAMES_DIR, name))) {
        h.update(`${name}/${path.basename(f)}`);
        try { h.update(fs.readFileSync(f)); } catch {}
      }
    }
  } else {
    // A module outside games/ (the test game): its exported functions' source.
    for (const k of Object.keys(rules || {}).sort()) {
      const v = rules[k];
      h.update(k);
      h.update(typeof v === 'function' ? v.toString() : String(JSON.stringify(v) ?? ''));
    }
  }
  const fp = h.digest('base64url').slice(0, 16);
  fpCache.set(gameId, fp);
  return fp;
}

const SEAT_KEYS = ['id', 'name', 'token', 'deviceId', 'pushDev', 'isBot', 'disguised', 'difficulty', 'color', 'wins', 'left'];
const ROOM_KEYS = ['code', 'gameId', 'ip', 'mode', 'options', 'status', 'hostId', 'state', 'seq', 'round', 'result',
  'startedAt', 'createdAt', 'lastActive', 'errorCode', 'quickWaitMs', 'quickBot'];

// One room as plain JSON, or null when it should not be kept (closed, nobody human left, too big).
export function serializeRoom(room, fp) {
  if (!room || room.status === 'closed') return null;
  if (!room.players.some(p => !p.isBot && !p.left)) return null;
  const out = { fp };
  for (const k of ROOM_KEYS) out[k] = room[k] === undefined ? null : room[k];
  out.rematch = [...(room.rematch || [])];
  out.players = room.players.map((p) => {
    const s = {};
    for (const k of SEAT_KEYS) if (p[k] !== undefined) s[k] = p[k];
    return s;
  });
  try {
    if (JSON.stringify(out).length > MAX_ROOM_BYTES) return null;
  } catch {
    return null;
  }
  return out;
}

// The saved rooms worth restoring, or [] (wrong version, too old, malformed).
export function readSnapshot(saved, now = Date.now()) {
  if (!saved || typeof saved !== 'object' || saved.v !== SNAPSHOT_VERSION || !Array.isArray(saved.rooms)) return [];
  if (typeof saved.at !== 'number' || now - saved.at > SNAPSHOT_MAX_AGE_MS) return [];
  return saved.rooms.filter(r => r && typeof r === 'object' && typeof r.code === 'string' && typeof r.gameId === 'string'
    && Array.isArray(r.players) && ['waiting', 'playing', 'finished'].includes(r.status));
}
