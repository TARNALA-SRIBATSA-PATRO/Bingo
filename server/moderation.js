// Room chat moderation.
//   maskAbuse(text)        masks abusive words (list in data/blocked-words.json) with asterisks
//   isChatMuted(room, p)   true when the admin muted this player's chat in this room
//   registerModeration()   admin endpoints that act on a live room from a player report:
//     POST /api/admin/rooms/:id/mute    { playerId?, playerName?, muted?: boolean }
//     POST /api/admin/rooms/:id/remove  { playerId?, playerName? }
// Matching ignores case, repeated letters ("fuuuck"), look-alike digits and symbols ("f@ck",
// "ch00tiya"), separators inside a word ("bhen-chod", "f.u.c.k") and letters spaced out one by one
// ("f u c k").
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAdminAuth } from './adminAuth.js';
import { logEvent } from './adminEvents.js';
import { bumpCounter } from './adminCounters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORDS_FILE = path.join(__dirname, 'data', 'blocked-words.json');

const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

// Lower case, look-alikes to letters, drop everything that is not a Latin letter, and collapse
// repeated letters, so "F@@ck!" and "fuuck" both read "fack"/"fuck" consistently with the list.
export function normalizeWord(word) {
  // Punctuation around the word ("bc!", "(fuck)") is not part of it; inside it may be a look-alike.
  const lower = String(word || '').toLowerCase().replace(/^[^a-z0-9@$]+|[^a-z0-9@$]+$/g, '');
  let out = '';
  for (const ch of lower) out += LEET[ch] || ch;
  return out.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
}

function loadList() {
  try {
    const raw = JSON.parse(fs.readFileSync(WORDS_FILE, 'utf8'));
    const prep = (arr) => (Array.isArray(arr) ? arr : [])
      .map(w => String(w).trim().split(/\s+/).map(normalizeWord).filter(Boolean))
      .filter(parts => parts.length > 0);
    const contains = prep(raw.contains);
    const exact = prep(raw.exact);
    return {
      containsWords: contains.filter(p => p.length === 1).map(p => p[0]),
      exactWords: new Set(exact.filter(p => p.length === 1).map(p => p[0])),
      phrases: [...contains, ...exact].filter(p => p.length > 1)
    };
  } catch (err) {
    console.warn('[Moderation] Could not read blocked-words.json, chat filter is off:', err.message);
    return { containsWords: [], exactWords: new Set(), phrases: [] };
  }
}

let LIST = loadList();
export function reloadBlockedWords() { LIST = loadList(); return LIST; }

function isBlockedWord(norm) {
  if (!norm) return false;
  if (LIST.exactWords.has(norm)) return true;
  return LIST.containsWords.some(w => norm.includes(w));
}

function stars(s) {
  return '*'.repeat(Array.from(s).length);
}

// Returns { text, flagged }: the message with every abusive word replaced by asterisks.
export function maskAbuse(text) {
  const input = String(text || '');
  const tokens = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(input)) !== null) {
    tokens.push({ start: m.index, end: m.index + m[0].length, raw: m[0], norm: normalizeWord(m[0]), hit: false });
  }
  if (tokens.length === 0) return { text: input, flagged: false };

  // 1. Single words.
  for (const t of tokens) if (isBlockedWord(t.norm)) t.hit = true;

  // 2. Phrases ("teri maa ki").
  for (const phrase of LIST.phrases) {
    for (let i = 0; i + phrase.length <= tokens.length; i++) {
      let ok = true;
      for (let k = 0; k < phrase.length; k++) {
        if (tokens[i + k].norm !== phrase[k]) { ok = false; break; }
      }
      if (ok) for (let k = 0; k < phrase.length; k++) tokens[i + k].hit = true;
    }
  }

  // 3. Letters spaced out one by one ("f u c k", "b c"): join each run of one-letter tokens.
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].norm.length !== 1) { i++; continue; }
    let j = i;
    while (j < tokens.length && tokens[j].norm.length === 1) j++;
    if (j - i >= 2) {
      const joined = tokens.slice(i, j).map(t => t.norm).join('').replace(/(.)\1+/g, '$1');
      // Any blocked word inside the run masks the whole run.
      if (isBlockedWord(joined) || LIST.exactWords.has(joined)) {
        for (let k = i; k < j; k++) tokens[k].hit = true;
      }
    }
    i = j;
  }

  if (!tokens.some(t => t.hit)) return { text: input, flagged: false };
  let out = '';
  let pos = 0;
  for (const t of tokens) {
    out += input.slice(pos, t.start) + (t.hit ? stars(t.raw) : t.raw);
    pos = t.end;
  }
  out += input.slice(pos);
  bumpCounter('abuse-masked'); // admin Moderation: filter hits (chat, names, game text)
  return { text: out, flagged: true };
}

// Mutes live in memory for the life of the room (keyed by seat id and by name, so leaving and
// coming back under the same name stays muted).
const mutes = new Set();
const muteKeys = (roomId, player) => [
  `${roomId}:id:${player.id}`,
  `${roomId}:name:${String(player.name || '').toLowerCase()}`
];

export function isChatMuted(room, player) {
  if (!room || !player) return false;
  return muteKeys(room.id, player).some(k => mutes.has(k));
}

function setMuted(roomId, player, muted) {
  for (const k of muteKeys(roomId, player)) {
    if (muted) mutes.add(k);
    else mutes.delete(k);
  }
}

// Forget mutes of rooms that no longer exist.
function pruneMutes(getRoom) {
  for (const k of mutes) {
    const roomId = k.split(':')[0];
    if (!getRoom(roomId)) mutes.delete(k);
  }
}

// A player the admin removed cannot take a seat in that room again, by name or from the same
// install, for REMOVAL_MS or until the room ends (the list lives on the room record).
export const REMOVAL_MS = 30 * 60 * 1000;
export const REMOVED_MESSAGE = 'The admin removed you from this room, so you cannot join it again for now. You can join another room or start your own.';
const removalKeys = ({ name, deviceId }) => [
  name ? `name:${String(name).trim().toLowerCase()}` : null,
  deviceId ? `dev:${deviceId}` : null
].filter(Boolean);

export function isRemovedFrom(room, who) {
  if (!room || !room.removed) return false;
  const now = Date.now();
  for (const [k, until] of room.removed) if (until <= now) { room.removed.delete(k); room.removedKind?.delete(k); }
  return removalKeys(who || {}).some(k => room.removed.has(k));
}

function blockRejoin(room, player) {
  blockFromRoom(room, player, REMOVAL_MS, 'admin');
}

// The same list holds players the host kicked before a round (roomExtras.js, kind 'host'). A
// longer block is never shortened; room.removedKind remembers who blocked, for the message.
export function blockFromRoom(room, who, ms, kind = 'admin') {
  if (!room) return;
  if (!room.removed) room.removed = new Map();
  if (!room.removedKind) room.removedKind = new Map();
  const until = Date.now() + ms;
  for (const k of removalKeys(who || {})) {
    if ((room.removed.get(k) || 0) >= until) continue;
    room.removed.set(k, until);
    if (kind === 'admin') room.removedKind.delete(k);
    else room.removedKind.set(k, kind);
  }
}

// 'admin', 'host' or null: why this player may not take a seat in the room right now.
export function removalKind(room, who) {
  if (!isRemovedFrom(room, who)) return null;
  const kinds = removalKeys(who || {}).filter(k => room.removed.has(k)).map(k => room.removedKind?.get(k) || 'admin');
  return kinds.includes('admin') ? 'admin' : kinds[0] || 'admin';
}

const ROOM_CODE_RE = /^[A-Za-z0-9]{4,8}$/;

function findPlayer(room, { playerId, playerName }) {
  const players = Object.values(room.players || {});
  if (typeof playerId === 'string' && playerId && Object.hasOwn(room.players || {}, playerId)) return room.players[playerId];
  const name = typeof playerName === 'string' ? playerName.trim().toLowerCase() : '';
  if (!name) return null;
  return players.find(p => String(p.name || '').toLowerCase() === name) || null;
}

// getRoom(id) -> live room or undefined; removeSeat(room, playerId) gives up a seat the way the
// game does it (turn order, host hand-over, single-player win, broadcast).
export function registerModeration(app, io, { getRoom, removeSeat }) {
  setInterval(() => pruneMutes(getRoom), 10 * 60 * 1000).unref?.();

  const roomFrom = (req, res) => {
    const id = String(req.params.id || '').trim().toUpperCase();
    if (!ROOM_CODE_RE.test(id)) {
      res.status(400).json({ success: false, error: 'Room code must be 4-8 letters or digits.' });
      return null;
    }
    const room = getRoom(id);
    if (!room) {
      res.status(404).json({ success: false, gone: true, error: `Room ${id} has closed, so there is nothing to act on.` });
      return null;
    }
    return room;
  };

  app.post('/api/admin/rooms/:id/mute', requireAdminAuth, (req, res) => {
    const room = roomFrom(req, res);
    if (!room) return;
    const b = req.body || {};
    const muted = b.muted !== false;
    const player = findPlayer(room, b);
    if (!player) {
      // The player has gone; a mute by name still applies if they come back.
      const name = typeof b.playerName === 'string' ? b.playerName.trim().slice(0, 40) : '';
      if (!name) return res.status(404).json({ success: false, error: 'That player is no longer in the room.' });
      setMuted(room.id, { id: '-', name }, muted);
      return res.json({ success: true, inRoom: false, muted, message: `${name} is not in room ${room.id} right now. ${muted ? 'The mute applies if they come back.' : 'Mute removed.'}` });
    }
    setMuted(room.id, player, muted);
    if (player.socketId) {
      const target = io.sockets.sockets.get(player.socketId);
      if (target) target.emit('room:notice', { roomId: room.id, text: muted ? 'The admin muted your chat in this room.' : 'Your chat in this room is back on.' });
    }
    logEvent('warn', 'chat-mute', `Admin ${muted ? 'muted' : 'unmuted'} ${player.name} in ${room.id}`, { roomId: room.id, playerName: player.name, muted });
    res.json({ success: true, inRoom: true, muted, message: `${player.name} is ${muted ? 'muted' : 'no longer muted'} in room ${room.id}.` });
  });

  app.post('/api/admin/rooms/:id/remove', requireAdminAuth, (req, res) => {
    const room = roomFrom(req, res);
    if (!room) return;
    const player = findPlayer(room, req.body || {});
    if (!player) return res.status(404).json({ success: false, error: 'That player is no longer in the room.' });

    // Tell the player's own connection first and detach it, so it does not keep the seat alive.
    if (player.socketId) {
      const target = io.sockets.sockets.get(player.socketId);
      if (target) {
        target.emit('room:destroyed', { roomId: room.id, removed: true, message: 'The admin removed you from this room.' });
        target.leave(room.id);
        if (target.data) { target.data.roomId = null; target.data.playerId = null; }
      }
    }
    const name = player.name;
    blockRejoin(room, player);
    removeSeat(room, player.id);
    // A removed seat cannot be reclaimed with its old token.
    if (room.leftPlayers) delete room.leftPlayers[player.id];
    setMuted(room.id, player, true);
    logEvent('warn', 'room-remove', `Admin removed ${name} from ${room.id}`, { roomId: room.id, playerName: name });
    res.json({ success: true, message: `${name} was removed from room ${room.id}.`, roomOpen: Boolean(getRoom(room.id)) });
  });
}
