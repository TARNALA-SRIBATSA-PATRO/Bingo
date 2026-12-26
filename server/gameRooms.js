// Khel Mandi: one room engine for every game module in games/ (contract: games/README.md).
// Bingo keeps its own rooms in index.js; this file never touches them.
//
// Hook used by index.js (one line):
//   registerGameRooms(app, io, { ready, logEvent, requireAdminAuth, inviteFriend, alerts })
//
// alerts (friends.js, optional): { notify(kind, { gameId, code, seat, name }), onHidden(fn),
// onPlayed(deviceId) }. Pushes for a seat whose player is not looking at the app: their turn
// (only to the seats in rules.actors; with privateActors nobody else is ever told, and games with
// private turns never name who moved), a rematch request, a quick match found, and someone joining
// a room that is waiting for them. Throttling and the player's settings live in friends.js.
//
// Socket events (client -> server, every one answers through its ack):
//   g:create      { gameId, options, name, deviceId }   -> { success, code, playerId, token, gameId }
//   g:join        { code, name, deviceId }               -> same as g:create
//   g:rejoin      { code, playerId, token }              -> same as g:create
//   g:leave       {}                                     -> { success }
//   g:start       { fillBots }                           -> { success }   host, while waiting
//   g:addBot      { difficulty }                         -> { success }   host, while waiting
//   g:kick        { playerId }                           -> { success }   host, while waiting; that
//                                                          install cannot join again (g:kicked to it)
//   g:move        { move, seq, mid?, retry? }            -> { success } | { success:false, code }
//                 mid: idempotency key; a resend with the same mid gets the first answer (dup: true)
//   g:sync        {}                                     -> { success }   a fresh frame for this seat
//   g:rematch     {}                                     -> { success }   after a game ends
//   g:undo        {}                                     -> { success }   back to before your last move
//                                                          (bot-only rooms, games/undoable.js)
//   g:quick       { gameId, name, deviceId, lang? }      -> { success, waiting }
//   g:quickCancel {}                                     -> { success, wasQueued }
//   g:chat        { kind: 'text'|'reaction', text, to }  -> { success }
//   g:invite      { friendId }                           -> friends.js answer
//   g:botResult   { gameId, difficulty, outcome, durationMs } -> { success }  offline bot game
//
// Server -> client:
//   g:room     a room frame for this seat (see frameFor); the only place game state is sent, and
//              only ever as the module's view(state, playerId), never the raw state
//   g:chat     { id, fromId, fromName, kind, text, to, toName, at }
//   g:matched  { gameId, code, playerId, token }    quick match seated you
//   g:queue    { gameId, waiting }                   quick match queue size
//   g:elsewhere {}                                   your seat moved to another tab
//   g:closed   { code, reason }                      the room is gone
//
// Errors carry a short kebab `code` (the client maps it to copy) and an English `error`.
// Every call into a game module is wrapped: a throwing module ends that room with 'game-error'
// and never reaches the process.
import crypto from 'crypto';
import path from 'path';
import { pathToFileURL } from 'url';
import { loadGames, GAME_IDS } from '../games/registry.js';
import { gameAllowsUndo, soloWithBots, UNDO_DEPTH } from '../games/undoable.js';
import { createBotPool } from './botPool.js';
import { maskSecrets } from './chatSecrets.js';
import { normalizeName, pickBotName } from './names.js';
import { maskAbuse } from './moderation.js';
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';
import { socketIp } from './clientIp.js';
import { bumpCounter } from './adminCounters.js';
import { isBlockedBy, eitherBlocked, chatMuted, forcedName, noteChatLine, setGameSeatResolver } from './trust.js';
import { rulesFingerprint, serializeRoom, readSnapshot, SNAPSHOT_VERSION } from './gameSnapshot.js';
import { pickRankedGroup } from './ranked.js';

const envMs = (name, fallback) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback);

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;
const CODE_RE = /^[A-Z0-9]{4,8}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const GAME_ID_RE = /^[a-z0-9]{2,20}$/;
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const MAX_ROOMS = 4000;
// Open rooms plus quick-match places per client address, so one machine cannot fill MAX_ROOMS.
// Generous, since many phones can share one carrier address.
const MAX_ROOMS_PER_IP = envMs('KHELO_ROOMS_PER_IP', 30);
const MAX_MOVE_BYTES = 2048;
const MOVE_WINDOW_MS = 1000;
const MOVE_MAX_PER_WINDOW = 8;
const MOVE_ID_RE = /^[A-Za-z0-9_-]{6,32}$/; // g:move `mid`, the client's idempotency key
const MOVE_IDS_KEEP = 16; // answers remembered per seat for resent moves
// Room snapshots (server/gameSnapshot.js): written while rooms change, restored on boot.
const SNAPSHOT_EVERY_MS = envMs('KHELO_ROOM_SNAPSHOT_MS', 5000);
const RESUME_GRACE_MS = envMs('KHELO_RESUME_GRACE_MS', 20 * 1000);   // no turn timeout right after a restart
const RESTORE_AWAY_MS = envMs('KHELO_RESTORE_AWAY_MS', 60 * 1000);   // extra seat grace after a restart
const QUICK_BOT_MS = envMs('KHELO_QUICK_BOT_MS', 12000);
const QUICK_MAX_AGE_MS = 2 * 60 * 1000;
const RANKED_FALLBACK_MS = envMs('KHELO_RANKED_FALLBACK_MS', 45000); // ranked queue: casual game with a bot after this
const RANKED_TICK_MS = 2000; // the rating window widens: look again this often
const AWAY_WAITING_MS = envMs('KHELO_AWAY_MS', 60 * 1000);     // seat kept between games
const AWAY_PLAYING_MS = envMs('KHELO_AWAY_PLAYING_MS', 90 * 1000); // seat kept during a game
const IDLE_ROOM_MS = 2 * 60 * 60 * 1000;
const MAX_DEADLINE_MS = 24 * 60 * 60 * 1000;
const BOT_THINK_MIN = 150;
const BOT_THINK_MAX = 6000;
const VIEW_WARN_BYTES = 48 * 1024;
const CHAT_MAX_LENGTH = 140;
const CHAT_WINDOW_MS = 5000;
const CHAT_MAX_PER_WINDOW = 5;
const CHAT_REACTIONS = new Set(['👍', '😂', '😮', '🔥', '👏', '😢']);
const BOT_RESULT_WINDOW_MS = 10 * 60 * 1000;
const BOT_RESULT_MAX = 40;
const STATS_KEY = 'game_stats';
const ROOMS_KEY = 'game_rooms';
const STATS_KEEP_DAYS = 120;
const REPORT_CACHE_MS = 30 * 1000;
const SEAT_COLORS = 6;
const EMIT_GAP_MS = 100;

const ERR = Symbol('module-error');
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Uniform [0, 1) from the OS generator, 48 bits.
export function cryptoRng() {
  return crypto.randomInt(0, 2 ** 48 - 1) / 2 ** 48;
}

function newToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function newPlayerId() {
  return 'p' + crypto.randomBytes(6).toString('base64url');
}

function sameToken(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

function fail(code, error) {
  return { success: false, code, error };
}

// ---------------------------------------------------------------------------------------------
// Analytics: per IST day, per game. Kept small and written through the analytics store.
// ---------------------------------------------------------------------------------------------
function istDay(t = Date.now()) {
  return new Date(t + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function emptyCounters() {
  return {
    started: 0, finished: 0, abandoned: 0,
    friends: 0, quick: 0, bot: 0,
    durMs: 0, durN: 0,
    qmN: 0, qmWaitMs: 0, qmBot: 0,
    rematches: 0,
    solo: 0, quitLobby: 0, quitSetup: 0, quitMid: 0,
    botN: {}, botW: {},
    errors: {}
  };
}

let statsCache = null;
let statsSaveTimer = null;

function statsData() {
  if (!statsCache) {
    const stored = loadStoreKey(STATS_KEY);
    statsCache = stored && typeof stored === 'object' && stored.days && typeof stored.days === 'object' ? stored : { days: {} };
  }
  return statsCache;
}

function bump(gameId, fn) {
  try {
    const data = statsData();
    const day = istDay();
    if (!data.days[day]) {
      data.days[day] = {};
      const keys = Object.keys(data.days).sort();
      while (keys.length > STATS_KEEP_DAYS) delete data.days[keys.shift()];
    }
    const c = data.days[day][gameId] || (data.days[day][gameId] = emptyCounters());
    fn(c);
    reportCache.clear();
    if (!statsSaveTimer) {
      statsSaveTimer = setTimeout(() => {
        statsSaveTimer = null;
        saveStoreKey(STATS_KEY, statsData());
      }, 5000);
      statsSaveTimer.unref?.();
    }
  } catch (err) {
    console.warn('[games] stats write failed:', err.message);
  }
}

function countError(c, code) {
  const key = String(code || 'unknown').slice(0, 40);
  if (!hasOwn(c.errors, key) && Object.keys(c.errors).length >= 30) return;
  c.errors[key] = (c.errors[key] || 0) + 1;
}

const reportCache = new Map();

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------
export function registerGameRooms(app, io, { ready, logEvent = () => {}, requireAdminAuth, inviteFriend, alerts = null, onFinished = null, onBotResult = null, ranked = null, social = null } = {}) {
  const extra = [];
  if (process.env.NODE_ENV === 'test' && process.env.KHELO_TEST_GAME) {
    const file = pathToFileURL(path.resolve(process.env.KHELO_TEST_GAME)).href;
    extra.push({ id: 'fake', rules: () => import(file), bot: () => import(file) });
  }
  let games = new Map();
  // Bot moves and bot memory run in worker threads (server/botPool.js), never on this loop.
  const botPool = createBotPool({ workerIds: new Set(GAME_IDS) });
  const gamesReady = loadGames({ extra, warn: (m) => console.warn(m) }).then((m) => {
    games = m;
    console.log(`[games] loaded: ${[...m.keys()].join(', ') || 'none'}`);
  });
  // Rooms saved before a restart come back before the first event is handled, so a reconnecting
  // client never hears that its room is gone a moment before it is restored.
  const whenReady = Promise.all([gamesReady, ready && typeof ready.then === 'function' ? ready : Promise.resolve()])
    .then(() => { try { restoreRooms(); } catch (err) { console.warn('[games] room restore failed:', err?.message || err); } });

  const rooms = new Map(); // code -> room
  const queues = new Map(); // gameId -> Map(socketId -> { socket, name, deviceId, since })
  // Rules with carry(state) (quiz, math) keep what the last match used, so a new room with the same
  // people (a rematch invite) does not repeat it. Keyed by game and the people's devices; 30 minutes.
  const carried = new Map(); // key -> { value, at }
  const CARRY_MS = 30 * 60 * 1000;
  const carryKey = (room) => {
    const devs = room.players.filter(p => !p.isBot).map(p => p.deviceId || socketOf(p)?.data?.deviceId || null);
    if (!devs.length || devs.some(d => !d)) return null;
    return `${room.gameId}:${devs.sort().join(',')}`;
  };
  const carriedFor = (room) => {
    const key = carryKey(room);
    const hit = key && carried.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > CARRY_MS) { carried.delete(key); return null; }
    return hit.value;
  };
  let queueTimer = null;

  const log = (level, type, message, details) => {
    try { logEvent(level, type, message, details); } catch {}
  };

  const gameOf = (room) => games.get(room.gameId);

  // Runs one module call; a throw ends the room (once) and returns ERR.
  function guard(room, label, fn) {
    try {
      return fn();
    } catch (err) {
      console.error(`[games] ${room.gameId} ${label} threw in ${room.code}:`, err);
      log('error', 'game-module-error', `${room.gameId} ${label} failed in ${room.code}: ${err?.message || err}`, {
        roomId: room.code, gameId: room.gameId, fn: label,
        stack: err?.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : undefined
      });
      abortRoom(room, 'game-error');
      return ERR;
    }
  }

  // Free text in a move (a guess, a word) is masked like chat before the module sees it.
  function moderateMove(room, game, move) {
    const m = game.moderate;
    if (!m || !move || typeof move !== 'object' || Array.isArray(move)) return move;
    const mask = (text) => maskAbuse(String(text)).text;
    if (Array.isArray(m)) {
      // Field names, or dotted paths into nested objects ('guess.text').
      const out = { ...move };
      for (const field of m) {
        const parts = String(field).split('.');
        let node = out;
        for (let i = 0; i < parts.length - 1 && node; i++) {
          const k = parts[i];
          node = node[k] && typeof node[k] === 'object' && !Array.isArray(node[k]) ? (node[k] = { ...node[k] }) : null;
        }
        const last = parts[parts.length - 1];
        if (node && typeof node[last] === 'string') node[last] = mask(node[last]);
      }
      return out;
    }
    if (typeof m === 'function') return guard(room, 'moderateFields', () => m(move, mask));
    return move;
  }

  function ctx() {
    return { rng: cryptoRng, now: Date.now() };
  }

  function freshCode() {
    for (let i = 0; i < 50; i++) {
      let code = '';
      for (let k = 0; k < CODE_LEN; k++) code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
    throw new Error('no free room code');
  }

  // Options from the client checked against the module's `options`: unknown keys are ignored,
  // a known key with a value outside its list is refused.
  function cleanOptions(game, input) {
    const spec = game.rules.options && typeof game.rules.options === 'object' ? game.rules.options : {};
    const out = {};
    const given = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    for (const [key, o] of Object.entries(spec)) {
      if (!o || !Array.isArray(o.values)) continue;
      if (hasOwn(given, key) && given[key] !== undefined && given[key] !== null) {
        if (!o.values.includes(given[key])) return { error: key };
        out[key] = given[key];
      } else {
        out[key] = o.default !== undefined ? o.default : o.values[0];
      }
    }
    return { options: out };
  }

  function seats(room) {
    return room.players.filter(p => !p.left);
  }
  function humans(room) {
    return seats(room).filter(p => !p.isBot);
  }

  function freeColor(room) {
    const used = new Set(seats(room).map(p => p.color));
    for (let i = 0; i < SEAT_COLORS; i++) if (!used.has(i)) return i;
    return seats(room).length % SEAT_COLORS;
  }

  function uniqueName(room, name) {
    const taken = new Set(seats(room).map(p => p.name.toLowerCase()));
    let out = name;
    let n = 2;
    while (taken.has(out.toLowerCase())) {
      const suffix = ` ${n++}`;
      out = name.slice(0, 20 - suffix.length) + suffix;
    }
    return out;
  }

  function makeSeat(room, { name, socketId = null, deviceId = null, isBot = false, disguised = false, difficulty = null }) {
    return {
      // Bots get ids shaped like everyone else's (48 random bits, unique across rooms, so bot
      // memory in botObserve is never shared): a quick-match bot shown as a player must not be
      // given away by its id.
      id: newPlayerId(),
      name: uniqueName(room, (deviceId && forcedName(deviceId)) || name), // trust.js: admin rename
      token: isBot ? null : newToken(),
      socketId,
      deviceId,
      connected: isBot ? true : Boolean(socketId),
      isBot,
      disguised,
      difficulty,
      color: freeColor(room),
      wins: 0,
      left: false,
      awaySince: null,
      moveTimes: [],
      chatTimes: []
    };
  }

  function addBot(room, difficulty, disguised) {
    const game = gameOf(room);
    if (!game?.botMove) return null;
    const name = pickBotName(cryptoRng, room.players.map(p => p.name));
    const bot = makeSeat(room, { name, isBot: true, disguised, difficulty: DIFFICULTIES.includes(difficulty) ? difficulty : 'medium' });
    room.players.push(bot);
    return bot;
  }

  function newRoom(gameId, mode, options, ip = null) {
    const room = {
      code: freshCode(),
      gameId,
      ip, // the creating client's address (MAX_ROOMS_PER_IP)
      mode, // 'friends' | 'quick'
      options,
      status: 'waiting', // waiting | playing | finished | closed
      hostId: null,
      players: [],
      state: null,
      seq: 0,
      round: 0,
      result: null,
      startedAt: null,
      createdAt: Date.now(),
      lastActive: Date.now(),
      rematch: new Set(),
      timers: { deadline: null, bots: new Map(), away: new Map() },
      deadlineBurst: { at: 0, n: 0 },
      lastEmit: 0,
      emitTimer: null,
      quickWaitMs: null,
      quickBot: false,
      errorCode: null
    };
    rooms.set(room.code, room);
    return room;
  }

  function socketOf(p) {
    return p && p.socketId ? io.sockets.sockets.get(p.socketId) || null : null;
  }

  // ---- alerts (pushes through friends.js) ---------------------------------------------------
  function alertSeat(p) {
    const live = socketOf(p);
    return {
      id: p.id,
      isBot: p.isBot,
      deviceId: live?.data?.deviceId || p.pushDev || p.deviceId || null,
      socketId: p.socketId,
      connected: p.connected
    };
  }

  function alert(kind, room, p, name = null) {
    if (!alerts || typeof alerts.notify !== 'function' || !p || p.isBot || p.left) return false;
    try {
      return alerts.notify(kind, { gameId: room.gameId, code: room.code, seat: alertSeat(p), name });
    } catch (err) {
      console.warn('[games] alert failed:', err?.message || err);
      return false;
    }
  }

  // Seats that just became able to move hear about it. Only seats in rules.actors are ever
  // considered, so a private turn (privateActors) is told to nobody else; a game with private
  // turns never names who moved last.
  function turnAlerts(room) {
    if (!alerts || room.status !== 'playing' || !room.state) return;
    const game = gameOf(room);
    const a = guard(room, 'actors', () => game.rules.actors(room.state));
    if (a === ERR) return;
    const actors = new Set(Array.isArray(a) ? a.filter(x => typeof x === 'string') : []);
    const prev = room.alertActors;
    room.alertActors = actors;
    const secretTurns = typeof game.rules.privateActors === 'function';
    const name = secretTurns ? null : room.lastMover || null;
    for (const p of room.players) {
      if (p.isBot || p.left || !actors.has(p.id)) continue;
      if (prev && prev.has(p.id)) continue;
      alert(prev ? 'turn' : 'turnStart', room, p, prev ? name : null);
    }
  }

  // ---- frames -------------------------------------------------------------------------------
  function publicPlayers(room) {
    return room.players.map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot && !p.disguised,
      connected: p.isBot ? true : p.connected,
      wins: p.wins,
      left: p.left || undefined,
      difficulty: p.isBot && !p.disguised ? p.difficulty : undefined
    }));
  }

  function frameFor(room, player, shared) {
    let view = null;
    if (room.state) {
      view = guard(room, 'view', () => gameOf(room).rules.view(room.state, player ? player.id : null));
      if (view === ERR) return null;
    }
    return { ...shared, you: player ? player.id : null, view };
  }

  // Frames go out at most every EMIT_GAP_MS per room: a burst of changes (strokes in Draw and
  // Guess, a fast simultaneous round) is coalesced into the latest state.
  function broadcast(room) {
    if (room.status === 'closed') return;
    snapDirty = true;
    const wait = room.lastEmit + EMIT_GAP_MS - Date.now();
    if (wait > 0) {
      if (!room.emitTimer) room.emitTimer = setTimeout(() => { room.emitTimer = null; broadcast(room); }, wait);
      return;
    }
    clearTimeout(room.emitTimer);
    room.emitTimer = null;
    room.lastEmit = Date.now();
    emitFrames(room);
  }

  function emitFrames(room, only = null) {
    const game = gameOf(room);
    let actors = [];
    let deadline = null;
    let privateActors = false;
    if (room.status === 'playing' && room.state) {
      const a = guard(room, 'actors', () => game.rules.actors(room.state));
      if (a === ERR) return;
      actors = Array.isArray(a) ? a.filter(x => typeof x === 'string') : [];
      deadline = room.deadlineAt || null;
      // Who may move can itself be secret (Mafia's night roles): then each seat hears only
      // whether it is one of them.
      if (typeof game.rules.privateActors === 'function') {
        const hide = guard(room, 'privateActors', () => game.rules.privateActors(room.state));
        if (hide === ERR) return;
        privateActors = Boolean(hide);
      }
    }
    const shared = {
      code: room.code,
      gameId: room.gameId,
      status: room.status,
      mode: room.mode,
      options: room.options,
      hostId: room.hostId,
      round: room.round,
      seq: room.seq,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      canBot: Boolean(game.botMove),
      players: publicPlayers(room),
      actors,
      deadline,
      serverNow: Date.now(),
      result: room.result,
      rematch: [...room.rematch],
      errorCode: room.errorCode,
      canUndo: room.status === 'playing' && undoAllowed(room) && room.undo.length > 0,
      watchers: social ? social.count(room.code) : 0 // social.js: friends watching
    };
    for (const p of room.players) {
      if (p.isBot || p.left || !p.connected || (only && p !== only)) continue;
      const s = socketOf(p);
      if (!s) continue;
      const frame = frameFor(room, p, shared);
      if (!frame) return; // the module failed; abortRoom has broadcast already
      if (privateActors) frame.actors = actors.includes(p.id) ? [p.id] : [];
      if (room.state && room.seq % 25 === 1) {
        const size = JSON.stringify(frame.view ?? null).length;
        if (size > VIEW_WARN_BYTES) console.warn(`[games] ${room.gameId} view is ${size} bytes in ${room.code}`);
      }
      s.emit('g:room', frame);
    }
    // Watchers (social.js) get the spectator view, view(state, null); secret turns stay secret.
    if (!only && social) social.frame(room, () => {
      const f = frameFor(room, null, shared);
      return f && { ...f, actors: privateActors ? [] : f.actors, rematch: [], canUndo: false };
    });
  }

  // ---- undo (bot-only rooms) ----------------------------------------------------------------
  // The room keeps the states from before each of its one person's moves; Undo puts the latest
  // back, which also takes back the bots' replies. Never offered with another person seated.
  function undoAllowed(room, player) {
    if (!room.undo || !gameAllowsUndo(room.gameId, gameOf(room)?.rules)) return false;
    const human = room.players.find(p => !p.isBot);
    return soloWithBots(room.players, player ? player.id : human?.id);
  }

  // ---- lifecycle ----------------------------------------------------------------------------
  function clearTimers(room) {
    clearTimeout(room.emitTimer);
    room.emitTimer = null;
    clearTimeout(room.timers.deadline);
    room.timers.deadline = null;
    for (const t of room.timers.bots.values()) clearTimeout(t.timer);
    room.timers.bots.clear();
  }

  function closeRoom(room, reason) {
    if (room.status === 'closed') return;
    if (room.status === 'playing') recordAbandon(room, reason === 'empty' ? 'all-left' : reason);
    clearTimers(room);
    for (const t of room.timers.away.values()) clearTimeout(t);
    room.timers.away.clear();
    if (room.status === 'playing') recordAbandon(room); // everyone left or the room went idle mid-game
    room.status = 'closed';
    snapDirty = true;
    rooms.delete(room.code);
    forgetBots(room, room.players);
    for (const p of room.players) {
      const s = socketOf(p);
      if (s && s.data.g?.code === room.code) {
        s.data.g = null;
        s.emit('g:closed', { code: room.code, reason });
      }
    }
    if (social) social.closed(room.code, reason);
    log('info', 'game-room-closed', `${room.gameId} room ${room.code} closed (${reason})`, { roomId: room.code, gameId: room.gameId, reason });
  }

  function countQuit(gameId, stage) {
    const key = { lobby: 'quitLobby', setup: 'quitSetup', mid: 'quitMid' }[stage];
    if (key) bump(gameId, (c) => { c[key] = (c[key] || 0) + 1; });
  }

  function recordAbandon(room, code) {
    bump(room.gameId, (c) => {
      c.abandoned += 1;
      if (code) countError(c, code);
    });
  }

  function abortRoom(room, code) {
    if (room.status === 'closed') return;
    const wasPlaying = room.status === 'playing';
    clearTimers(room);
    room.errorCode = code;
    snapDirty = true;
    room.result = { winners: [], draw: true, scores: {}, reason: 'error' };
    room.status = 'finished';
    room.state = null;
    room.rematch.clear();
    if (wasPlaying) recordAbandon(room, code);
    // A frame without calling the module again.
    const shared = {
      code: room.code, gameId: room.gameId, status: room.status, mode: room.mode, options: room.options,
      hostId: room.hostId, round: room.round, seq: ++room.seq,
      minPlayers: gameOf(room)?.minPlayers, maxPlayers: gameOf(room)?.maxPlayers, canBot: false,
      players: publicPlayers(room), actors: [], deadline: null, serverNow: Date.now(),
      result: room.result, rematch: [], errorCode: code
    };
    for (const p of room.players) {
      const s = !p.isBot && !p.left ? socketOf(p) : null;
      if (s) s.emit('g:room', { ...shared, you: p.id, view: null });
    }
    if (social) social.frame(room, () => ({ ...shared, you: null, view: null }));
  }

  function startGame(room) {
    const game = gameOf(room);
    const ids = seats(room).map(p => p.id);
    forgetBots(room, room.players.filter(p => p.left));
    room.players = seats(room); // seats that left during the last game are gone now
    const state = guard(room, 'setup', () => game.rules.setup({ players: ids, options: room.options, rng: cryptoRng, now: Date.now(), previous: room.state || carriedFor(room) }));
    if (state === ERR) return;
    room.round += 1;
    room.status = 'playing';
    room.result = null;
    room.errorCode = null;
    room.rematch.clear();
    room.startedAt = Date.now();
    room.alertActors = null;
    room.lastMover = null;
    room.undo = [];
    const hasBot = room.players.some(p => p.isBot);
    bump(room.gameId, (c) => {
      c.started += 1;
      if (room.mode === 'quick') c.quick += 1; else c.friends += 1;
      if (room.round > 1) c.rematches += 1;
      if (room.round === 1 && room.mode === 'quick' && room.quickWaitMs !== null) {
        c.qmN += 1;
        c.qmWaitMs += room.quickWaitMs;
        if (room.quickBot) c.qmBot += 1;
      }
    });
    log('info', 'game-started', `${room.gameId} game ${room.round} started in ${room.code}`, {
      roomId: room.code, gameId: room.gameId, players: ids.length, bots: hasBot ? room.players.filter(p => p.isBot).length : 0, mode: room.mode
    });
    commit(room, state);
  }

  // A new state: check for a result, re-arm the clock and the bots, send frames.
  function commit(room, state) {
    if (room.status !== 'playing') return;
    room.state = state;
    room.seq += 1;
    room.lastActive = Date.now();
    const game = gameOf(room);
    observeBots(room);
    if (room.status !== 'playing') return;
    const res = guard(room, 'result', () => game.rules.result(state));
    if (res === ERR) return;
    if (res) { finish(room, res); return; }
    armDeadline(room);
    if (room.status !== 'playing') return;
    turnAlerts(room);
    room.lastMover = null;
    if (room.status !== 'playing') return;
    broadcast(room);
    if (room.status === 'playing') scheduleBots(room);
  }

  // Bots with memory see every state change through their own view. A failing observer is logged
  // and ignored: it only makes that bot forget.
  function observeBots(room) {
    const game = gameOf(room);
    if (!game.botObserve || !room.state) return;
    for (const bot of room.players) {
      if (!bot.isBot || bot.left) continue;
      const view = guard(room, 'view', () => game.rules.view(room.state, bot.id));
      if (view === ERR) return;
      botPool.observe(game, view, bot.id);
    }
  }

  function forgetBots(room, list) {
    const game = gameOf(room);
    if (!game?.botForget) return;
    for (const bot of list) {
      if (!bot.isBot) continue;
      botPool.forget(game, bot.id);
    }
  }

  function finish(room, res) {
    clearTimers(room);
    const ids = new Set(room.players.map(p => p.id));
    const winners = Array.isArray(res.winners) ? res.winners.filter(id => ids.has(id)) : [];
    const draw = Boolean(res.draw) || (winners.length === 0 && room.players.length > 1);
    const scores = res.scores && typeof res.scores === 'object' ? res.scores : {};
    room.result = { winners, draw, scores, reason: typeof res.reason === 'string' ? res.reason.slice(0, 30) : undefined };
    room.status = 'finished';
    room.deadlineAt = null;
    const rules = gameOf(room)?.rules;
    if (typeof rules?.carry === 'function' && room.state) {
      const key = carryKey(room);
      if (key) {
        try {
          carried.delete(key); // re-inserted last, so the map stays oldest first
          carried.set(key, { value: rules.carry(room.state), at: Date.now() });
          for (const k of carried.keys()) { if (carried.size <= 2000) break; carried.delete(k); }
        } catch { /* nothing to carry */ }
      }
    }
    if (!draw) for (const p of room.players) if (winners.includes(p.id)) p.wins += 1;
    const durMs = Date.now() - (room.startedAt || Date.now());
    const bots = room.players.filter(p => p.isBot);
    bump(room.gameId, (c) => {
      c.finished += 1;
      c.durMs += durMs;
      c.durN += 1;
      for (const b of bots) {
        const d = b.difficulty || 'medium';
        c.botN[d] = (c.botN[d] || 0) + 1;
        if (!draw && winners.includes(b.id)) c.botW[d] = (c.botW[d] || 0) + 1;
      }
    });
    log('info', 'game-finished', `${room.gameId} game ${room.round} in ${room.code}: ${draw ? 'draw' : winners.map(id => room.players.find(p => p.id === id)?.name).join(', ') + ' won'}`, {
      roomId: room.code, gameId: room.gameId, durationMs: durMs, draw
    });
    broadcast(room);
    if (onFinished) { try { onFinished(room); } catch (err) { console.warn('[games] onFinished failed:', err?.message); } }
    if (room.ranked && ranked) {
      // Ranked play (ranked.js): the server's own result, rated once, sent to each seat.
      try {
        const ups = ranked.recordRoom(room, durMs);
        for (const p of room.players) if (ups[p.id] && !p.left) socketOf(p)?.emit('rank:update', ups[p.id]);
      } catch (err) { console.warn('[games] ranked failed:', err?.message); }
    }
    // Bots are always ready for another game.
    for (const b of bots) room.rematch.add(b.id);
  }

  function armDeadline(room) {
    clearTimeout(room.timers.deadline);
    room.timers.deadline = null;
    room.deadlineAt = null;
    const game = gameOf(room);
    if (typeof game.rules.deadline !== 'function' || typeof game.rules.onDeadline !== 'function') return;
    const d = guard(room, 'deadline', () => game.rules.deadline(room.state));
    if (d === ERR || typeof d !== 'number' || !Number.isFinite(d)) return;
    // Right after a restart the players are still reconnecting: no turn times out before the
    // resume grace is over (the shown deadline moves with it).
    const resumeAt = room.resumeAt && room.resumeAt > Date.now() ? room.resumeAt : 0;
    room.deadlineAt = Math.max(d, resumeAt);
    const delay = Math.min(Math.max(0, room.deadlineAt - Date.now()), MAX_DEADLINE_MS);
    room.timers.deadline = setTimeout(() => onDeadlineFire(room), delay + 5);
  }

  function onDeadlineFire(room) {
    room.timers.deadline = null;
    if (room.status !== 'playing') return;
    // A module whose deadline stays in the past would spin; stop it.
    const now = Date.now();
    if (now - room.deadlineBurst.at > 1000) room.deadlineBurst = { at: now, n: 0 };
    if (++room.deadlineBurst.n > 40) {
      guard(room, 'onDeadline', () => { throw new Error('deadline loop'); });
      return;
    }
    const next = guard(room, 'onDeadline', () => gameOf(room).rules.onDeadline(room.state, ctx()));
    if (next === ERR) return;
    commit(room, next);
  }

  // Optional module hook chatSecrets(state, playerId) -> strings. A failing hook only logs: chat
  // goes out unmasked rather than ending the game.
  function chatSecretsFor(room, playerId) {
    const fn = gameOf(room)?.rules?.chatSecrets;
    if (typeof fn !== 'function' || room.status !== 'playing' || !room.state) return [];
    try {
      const out = fn(room.state, playerId);
      return Array.isArray(out) ? out.filter(s => typeof s === 'string' && s.trim()).slice(0, 20) : [];
    } catch (err) {
      console.warn(`[games] ${room.gameId} chatSecrets failed:`, err?.message || err);
      return [];
    }
  }

  // ---- bots ---------------------------------------------------------------------------------
  function scheduleBots(room) {
    const game = gameOf(room);
    if (!game.botMove || room.status !== 'playing') return;
    const actors = guard(room, 'actors', () => game.rules.actors(room.state));
    if (actors === ERR) return;
    const list = Array.isArray(actors) ? actors : [];
    for (const bot of room.players) {
      if (!bot.isBot || bot.left) continue;
      const pending = room.timers.bots.get(bot.id);
      if (!list.includes(bot.id)) {
        if (pending) { clearTimeout(pending.timer); room.timers.bots.delete(bot.id); }
        continue;
      }
      if (pending) continue;
      const view = guard(room, 'view', () => game.rules.view(room.state, bot.id));
      if (view === ERR) return;
      // The move is computed in a worker while the think delay runs: the delay left after the
      // answer is thinkMs minus the time the computation took.
      const seqAt = room.seq;
      const startedAt = Date.now();
      const entry = { timer: null, seq: seqAt };
      room.timers.bots.set(bot.id, entry);
      botPool.move(game, view, bot.id, bot.difficulty || 'medium').then(({ out, error }) => {
        // Cancelled meanwhile (no longer its turn, room finished or closed, bot left).
        if (room.timers.bots.get(bot.id) !== entry) return;
        if (room.status !== 'playing' || bot.left) { room.timers.bots.delete(bot.id); return; }
        if (error) {
          room.timers.bots.delete(bot.id);
          guard(room, 'botMove', () => { throw error; });
          return;
        }
        // No move (null) means the bot waits: the module's deadline moves the game on.
        if (!out || typeof out !== 'object' || out.move === null || out.move === undefined) {
          room.timers.bots.delete(bot.id);
          if (room.seq !== seqAt) scheduleBots(room); // the game moved on while it thought
          return;
        }
        const think = Math.min(BOT_THINK_MAX, Math.max(BOT_THINK_MIN, Number(out.thinkMs) || 800));
        entry.timer = setTimeout(() => botFire(room, bot, out.move, seqAt), Math.max(0, think - (Date.now() - startedAt)));
      });
    }
  }

  function botFire(room, bot, move, seqAt) {
    room.timers.bots.delete(bot.id);
    if (room.status !== 'playing' || bot.left) return;
    const game = gameOf(room);
    const err = guard(room, 'validate', () => game.rules.validate(room.state, bot.id, move));
    if (err === ERR) return;
    if (err) {
      if (room.seq !== seqAt) { scheduleBots(room); return; } // the game moved on while it thought
      bump(room.gameId, (c) => countError(c, `bot:${err}`));
      guard(room, 'botMove', () => { throw new Error(`bot move refused: ${err}`); });
      return;
    }
    const next = guard(room, 'apply', () => game.rules.apply(room.state, bot.id, move, ctx()));
    if (next === ERR) return;
    room.lastMover = bot.name;
    commit(room, next);
  }

  // ---- seats --------------------------------------------------------------------------------
  function attach(socket, room, player) {
    // One seat per connection: leave any other game room first.
    const prev = socket.data.g;
    if (prev && (prev.code !== room.code || prev.playerId !== player.id)) leaveSeat(socket, 'switched');
    const old = player.socketId && player.socketId !== socket.id ? io.sockets.sockets.get(player.socketId) : null;
    if (old) {
      old.data.g = null;
      old.emit('g:elsewhere', { code: room.code });
    }
    player.socketId = socket.id;
    player.connected = true;
    player.awaySince = null;
    const away = room.timers.away.get(player.id);
    if (away) { clearTimeout(away); room.timers.away.delete(player.id); }
    socket.data.g = { code: room.code, playerId: player.id };
    dequeue(socket.id);
    room.lastActive = Date.now();
    // The install behind this seat (presence:hello), for pushes while it is away.
    const dev = socket.data.deviceId || player.deviceId || null;
    if (dev) player.pushDev = dev;
    if (dev && alerts && typeof alerts.onPlayed === 'function') {
      try { alerts.onPlayed(dev, room.gameId); } catch {}
    }
  }

  function seatReply(room, player) {
    return { success: true, code: room.code, playerId: player.id, token: player.token, gameId: room.gameId };
  }

  // Removes a seat for good. During a game the module decides whether the game goes on.
  function removeSeat(room, player, reason) {
    const away = room.timers.away.get(player.id);
    if (away) { clearTimeout(away); room.timers.away.delete(player.id); }
    const s = socketOf(player);
    if (s && s.data.g?.code === room.code) s.data.g = null;
    player.socketId = null;
    player.connected = false;
    room.rematch.delete(player.id);
    // Admin funnel: where people quit (counts only).
    if (room.status === 'waiting') countQuit(room.gameId, 'lobby');
    else if (room.status === 'playing') countQuit(room.gameId, player.movedRound === room.round ? 'mid' : 'setup');
    log('info', 'game-left', `${player.name} left ${room.gameId} room ${room.code} (${reason})`, { roomId: room.code, gameId: room.gameId, reason });
    if (room.ranked && ranked && room.status === 'playing') {
      // Leaving or going away mid-game in ranked play is a loss (ranked.js).
      try {
        const up = ranked.noteLeave(room, player, Date.now() - (room.startedAt || Date.now()));
        if (up && s) s.emit('rank:update', up);
      } catch (err) { console.warn('[games] ranked leave failed:', err?.message); }
    }

    if (humans(room).filter(p => p.id !== player.id).length === 0) {
      player.left = true;
      closeRoom(room, 'empty');
      return;
    }
    if (room.status === 'playing') {
      player.left = true;
      const pending = room.timers.bots.get(player.id);
      if (pending) { clearTimeout(pending.timer); room.timers.bots.delete(player.id); }
      const game = gameOf(room);
      if (typeof game.rules.removePlayer === 'function') {
        const next = guard(room, 'removePlayer', () => game.rules.removePlayer(room.state, player.id, ctx()));
        if (next === ERR) return;
        commit(room, next);
      } else if (seats(room).length === 1) {
        // A module that cannot drop a seat: the one player still here wins by abandonment (as
        // on chess sites), instead of the game ending with no result.
        finish(room, { winners: [seats(room)[0].id], draw: false, scores: {}, reason: 'left' });
      } else {
        abortRoom(room, 'player-left');
      }
    } else {
      room.players = room.players.filter(p => p.id !== player.id);
    }
    if (room.hostId === player.id) room.hostId = humans(room)[0]?.id || null;
    if (room.status !== 'closed') {
      broadcast(room);
      maybeRematch(room);
    }
  }

  function leaveSeat(socket, reason = 'left') {
    const g = socket.data.g;
    if (!g) return;
    socket.data.g = null;
    const room = rooms.get(g.code);
    const player = room?.players.find(p => p.id === g.playerId);
    if (!room || !player || player.socketId !== socket.id) return;
    removeSeat(room, player, reason);
  }

  function markAway(room, player) {
    player.connected = false;
    player.socketId = null;
    player.awaySince = Date.now();
    const ms = room.status === 'playing' ? AWAY_PLAYING_MS : AWAY_WAITING_MS;
    clearTimeout(room.timers.away.get(player.id));
    room.timers.away.set(player.id, setTimeout(() => {
      room.timers.away.delete(player.id);
      if (room.status === 'closed' || player.connected) return;
      removeSeat(room, player, 'away');
    }, ms));
    broadcast(room);
    maybeRematch(room);
    // Dropped out while the game waits for this seat.
    if (room.status === 'playing' && room.alertActors && room.alertActors.has(player.id)) alert('turn', room, player);
  }

  function maybeRematch(room) {
    if (room.status !== 'finished') return;
    const present = humans(room).filter(p => p.connected);
    if (present.length === 0 || !present.every(p => room.rematch.has(p.id))) return;
    if (!present.some(p => room.rematch.has(p.id))) return;
    const game = gameOf(room);
    // The table turns: whoever went first goes last.
    const list = seats(room);
    if (list.length > 1) room.players = [...list.slice(1), list[0]];
    if (seats(room).length < game.minPlayers) {
      // Not enough players left for another game: back to the waiting room.
      room.status = 'waiting';
      room.state = null;
      room.result = null;
      room.rematch.clear();
      broadcast(room);
      return;
    }
    startGame(room);
  }

  function maybeAutoStart(room) {
    if (room.status === 'waiting' && seats(room).length >= gameOf(room).maxPlayers) startGame(room);
  }

  // ---- quick match --------------------------------------------------------------------------
  function dequeue(socketId) {
    let had = false;
    for (const [gameId, q] of queues) {
      if (q.delete(socketId)) {
        had = true;
        broadcastQueue(gameId);
      }
    }
    return had;
  }

  function queueList(gameId) {
    const q = queues.get(gameId);
    if (!q) return [];
    const now = Date.now();
    for (const [id, e] of q) {
      if (!e.socket.connected || now - e.since > QUICK_MAX_AGE_MS) q.delete(id);
    }
    return [...q.values()].sort((a, b) => a.since - b.since);
  }

  function broadcastQueue(gameId) {
    const list = queueList(gameId);
    for (const e of list) e.socket.emit('g:queue', { gameId, waiting: list.length });
  }

  // Word and question games have a language option; quick match seats players of one language
  // together and starts the room in it.
  function langKeyOf(game) {
    const o = game?.rules?.options || {};
    return ['lang', 'language'].find((k) => Array.isArray(o[k]?.values)) || null;
  }

  function seatQuick(gameId, group, botsNeeded, isRanked = false) {
    const game = games.get(gameId);
    const q = queues.get(gameId);
    for (const e of group) q?.delete(e.socket.id);
    const lk = langKeyOf(game);
    const want = lk && group[0]?.lang && game.rules.options[lk].values.includes(group[0].lang) ? { [lk]: group[0].lang } : {};
    const opts = cleanOptions(game, want).options || {};
    const room = newRoom(gameId, 'quick', opts, group[0]?.ip || null);
    const now = Date.now();
    room.quickWaitMs = Math.round(group.reduce((a, e) => a + (now - e.since), 0) / group.length);
    room.quickBot = botsNeeded > 0;
    for (const e of group) {
      const p = makeSeat(room, { name: e.name, socketId: e.socket.id, deviceId: e.deviceId });
      room.players.push(p);
      attach(e.socket, room, p);
      e.playerId = p.id;
    }
    if (isRanked && ranked && botsNeeded === 0) room.ranked = ranked.roomInfo(group);
    room.hostId = room.players[0].id;
    for (let i = 0; i < botsNeeded; i++) addBot(room, 'medium', true);
    for (const p of room.players) {
      if (p.isBot) continue;
      socketOf(p)?.emit('g:matched', { gameId, code: room.code, playerId: p.id, token: p.token, ranked: Boolean(room.ranked), casualFallback: Boolean(group[0]?.ranked && !room.ranked) });
      alert('match', room, p);
    }
    log('info', 'game-quick-match', `Quick ${gameId} room ${room.code}: ${group.length} player(s), ${botsNeeded} bot(s)`, {
      roomId: room.code, gameId, players: group.length, bots: botsNeeded
    });
    startGame(room);
  }

  // The longest waiting player first, then everyone in order who has not blocked (or been blocked
  // by) anyone already picked (trust.js). Best effort: devices without an id are never kept apart.
  function pickGroup(list, max) {
    const group = [];
    for (const e of list) {
      if (group.length >= max) break;
      if (group.some(g => e.deviceId && g.deviceId && eitherBlocked(e.deviceId, g.deviceId))) continue;
      group.push(e);
    }
    return group;
  }

  function tryMatch() {
    clearTimeout(queueTimer);
    queueTimer = null;
    let next = Infinity;
    for (const gameId of queues.keys()) {
      const game = games.get(gameId);
      if (!game) continue;
      const lk = langKeyOf(game);
      const langs = lk ? [...new Set(queueList(gameId).map((e) => e.lang || 'en'))] : [null];
      for (const lg of langs) {
        const pick = () => queueList(gameId).filter((e) => !e.ranked && (lg === null || (e.lang || 'en') === lg));
        // Ranked queue (ranked.js): people only, paired by rating in a window that widens with the
        // wait; after RANKED_FALLBACK_MS the oldest gets a casual game with a bot instead.
        const pickRk = () => queueList(gameId).filter((e) => e.ranked && (lg === null || (e.lang || 'en') === lg));
        if (ranked && pickRk().length > 0) {
          const rkMin = Math.max(2, game.minPlayers);
          let rk = pickRk();
          for (let guard = 0; rk.length >= rkMin && guard < 100; guard++) {
            const group = pickRankedGroup(rk, { min: rkMin, max: game.maxPlayers, canPair: (a, b) => ranked.canPair(a, b, gameId) });
            if (!group) break;
            try { seatQuick(gameId, group, 0, true); } catch (err) { console.error('[games] ranked seat failed:', err); break; }
            rk = pickRk();
          }
          if (rk.length > 0 && rk[0].since + RANKED_FALLBACK_MS <= Date.now() && game.botMove) {
            const group = [rk[0]];
            try { seatQuick(gameId, group, Math.max(1, Math.max(2, Number(game.rules?.defaultPlayers) || game.minPlayers) - 1)); } catch (err) { console.error('[games] ranked fallback failed:', err); }
            rk = pickRk();
          }
          if (rk.length > 0) next = Math.min(next, Date.now() + RANKED_TICK_MS);
        }
        let list = pick();
        // As many as the table holds, as soon as there are enough.
        // Quick match always seats at least two (a solo game such as solitaire still races someone).
        const quickMin = Math.max(2, Number(game.rules?.defaultPlayers) || game.minPlayers);
        while (list.length >= quickMin) {
          const group = pickGroup(list, game.maxPlayers);
          if (group.length < quickMin) break; // a block keeps the first in line apart; bots fill later
          try { seatQuick(gameId, group, 0); } catch (err) { console.error('[games] quick seat failed:', err); break; }
          list = pick();
        }
        // A 2-4 player game with one person waiting: after the wait, fill with bots.
        if (list.length > 0) {
          const due = list[0].since + QUICK_BOT_MS;
          if (due <= Date.now() && game.botMove) {
            const group = pickGroup(list, game.maxPlayers);
            try { seatQuick(gameId, group, Math.max(0, quickMin - group.length)); } catch (err) { console.error('[games] quick seat failed:', err); }
            list = pick();
          }
          if (list.length > 0) next = Math.min(next, list[0].since + QUICK_BOT_MS);
        }
      }
      if (queueList(gameId).length === 0) queues.delete(gameId);
      else broadcastQueue(gameId);
    }
    if (next !== Infinity) queueTimer = setTimeout(tryMatch, Math.max(50, next - Date.now() + 10));
  }

  // trust.js finds a seat's device for block and report: (code, playerId) -> { dev, name, isBot,
  // gameId, devs (every seated device, so only someone in the room can act), seats }.
  setGameSeatResolver((code, playerId) => {
    const room = rooms.get(code);
    if (!room) return null;
    const devOf = (p) => p.deviceId || socketOf(p)?.data?.deviceId || null;
    const list = room.players.filter(p => !p.isBot);
    const seatsMap = new Map(list.map(p => [p.id, devOf(p)]).filter(([, d]) => d));
    const p = playerId ? room.players.find(x => x.id === playerId) : null;
    if (playerId && !p) return null;
    return {
      dev: p && !p.isBot ? devOf(p) : null, name: p?.name || '', isBot: Boolean(p?.isBot), gameId: room.gameId,
      devs: [...seatsMap.values()], seats: seatsMap
    };
  });

  // ---- housekeeping -------------------------------------------------------------------------
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.values()]) {
      if (now - room.lastActive > IDLE_ROOM_MS) closeRoom(room, 'idle');
    }
  }, 60 * 1000);
  sweep.unref?.();

  // ---- snapshots (server/gameSnapshot.js) ----------------------------------------------------
  // Every room is saved to the store while rooms change (at most every SNAPSHOT_EVERY_MS) and on
  // graceful shutdown, and restored on boot: a deploy or a crash is a short pause, not a lost game.
  let snapDirty = false;
  const droppedRooms = new Set(); // codes whose saved game no longer fits the deployed rules
  function saveRooms() {
    snapDirty = false;
    const list = [];
    for (const room of rooms.values()) {
      const game = gameOf(room);
      if (!game) continue;
      const out = serializeRoom(room, rulesFingerprint(room.gameId, game.rules));
      if (out) list.push(out);
    }
    try { saveStoreKey(ROOMS_KEY, { v: SNAPSHOT_VERSION, at: Date.now(), rooms: list }); } catch (err) {
      console.warn('[games] room snapshot failed:', err?.message || err);
    }
  }
  const snapTimer = setInterval(() => { if (snapDirty) saveRooms(); }, SNAPSHOT_EVERY_MS);
  snapTimer.unref?.();

  function restoreRooms() {
    const saved = readSnapshot(loadStoreKey(ROOMS_KEY));
    const now = Date.now();
    let restored = 0;
    for (const s of saved) {
      const game = games.get(s.gameId);
      if (!CODE_RE.test(s.code) || rooms.has(s.code)) continue;
      if (!game || s.fp !== rulesFingerprint(s.gameId, game.rules)) { droppedRooms.add(s.code); continue; }
      const room = newRoom(s.gameId, s.mode === 'quick' ? 'quick' : 'friends', s.options || {}, s.ip || null);
      rooms.delete(room.code);
      Object.assign(room, {
        code: s.code, status: s.status, hostId: s.hostId, state: s.state ?? null,
        // Ahead of anything a client saw from a slightly older snapshot, so no frame looks stale.
        seq: (Number(s.seq) || 0) + 1000,
        round: Number(s.round) || 0, result: s.result ?? null, startedAt: s.startedAt ?? null,
        createdAt: s.createdAt || now, lastActive: now, errorCode: s.errorCode ?? null,
        quickWaitMs: s.quickWaitMs ?? null, quickBot: Boolean(s.quickBot),
        rematch: new Set(Array.isArray(s.rematch) ? s.rematch : []), undo: [], resumeAt: now + RESUME_GRACE_MS
      });
      room.players = s.players.filter(p => p && typeof p.id === 'string').map(p => ({
        id: p.id, name: String(p.name || 'Player').slice(0, 20), token: p.isBot ? null : p.token || null,
        socketId: null, deviceId: p.deviceId || null, pushDev: p.pushDev || undefined,
        connected: Boolean(p.isBot), isBot: Boolean(p.isBot), disguised: Boolean(p.disguised),
        difficulty: p.difficulty || null, color: Number(p.color) || 0, wins: Number(p.wins) || 0,
        left: Boolean(p.left), awaySince: p.isBot ? null : now, moveTimes: [], chatTimes: [], moveIds: []
      }));
      // The saved state must still work with these rules: one call each, or the room is dropped.
      if (room.status === 'playing') {
        try {
          if (!room.state) throw new Error('no state');
          game.rules.view(room.state, null);
          if (!Array.isArray(game.rules.actors(room.state))) throw new Error('bad actors');
        } catch (err) {
          console.warn(`[games] saved ${room.gameId} room ${room.code} does not fit the rules: ${err?.message || err}`);
          droppedRooms.add(room.code);
          continue;
        }
      }
      rooms.set(room.code, room);
      restored += 1;
      // Everyone is away until their client comes back, with extra time for the restart itself.
      for (const p of humans(room)) {
        const ms = (room.status === 'playing' ? AWAY_PLAYING_MS : AWAY_WAITING_MS) + RESTORE_AWAY_MS;
        room.timers.away.set(p.id, setTimeout(() => {
          room.timers.away.delete(p.id);
          if (room.status === 'closed' || p.connected) return;
          removeSeat(room, p, 'away');
        }, ms));
      }
      if (room.status === 'playing') {
        armDeadline(room);
        scheduleBots(room);
      }
    }
    if (restored || droppedRooms.size) {
      console.log(`[games] restored ${restored} room(s) from the last snapshot${droppedRooms.size ? `, ${droppedRooms.size} dropped after a rules update` : ''}`);
      log('info', 'game-rooms-restored', `Restored ${restored} game room(s)`, { rooms: restored, dropped: droppedRooms.size });
    }
  }

  // A seat's app went to the background while the game waits for that seat alone.
  if (alerts && typeof alerts.onHidden === 'function') {
    alerts.onHidden((socket) => {
      const g = socket?.data?.g;
      const room = g ? rooms.get(g.code) : null;
      const p = room?.players.find(x => x.id === g.playerId && !x.left);
      if (!room || !p || p.socketId !== socket.id || room.status !== 'playing') return;
      if (room.alertActors && room.alertActors.size === 1 && room.alertActors.has(p.id)) alert('turn', room, p);
    });
  }

  // ---- sockets ------------------------------------------------------------------------------
  io.on('connection', (socket) => {
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') { cb = payload; payload = {}; }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = {};
        const reply = typeof cb === 'function' ? cb : () => {};
        whenReady.then(() => handler(payload, reply)).catch((err) => {
          console.error(`[games] ${event} failed:`, err);
          reply(fail('server', 'Something went wrong on the server. Try again.'));
        });
      });
    };

    const mySeat = () => {
      const g = socket.data.g;
      const room = g ? rooms.get(g.code) : null;
      const player = room?.players.find(p => p.id === g.playerId && !p.left) || null;
      if (!room || !player || player.socketId !== socket.id) return { room: null, player: null };
      return { room, player };
    };

    const noteDevice = (deviceId) => {
      if (typeof deviceId === 'string' && DEVICE_ID_RE.test(deviceId)) return deviceId;
      return null;
    };

    // Open rooms made from this address plus its quick-match places (other than this socket's).
    const ip = socketIp(socket);
    const heldByIp = () => {
      let n = 0;
      for (const room of rooms.values()) if (room.ip === ip) n += 1;
      for (const q of queues.values()) for (const [sid, e] of q) if (sid !== socket.id && e.ip === ip) n += 1;
      return n;
    };

    on('g:create', ({ gameId, options, name, deviceId }, cb) => {
      const game = typeof gameId === 'string' && GAME_ID_RE.test(gameId) ? games.get(gameId) : null;
      if (!game) return cb(fail('no-game', 'That game is not available right now.'));
      name = normalizeName(name);
      if (!name) return cb(fail('no-name', 'Enter a name first.'));
      if (rooms.size >= MAX_ROOMS) return cb(fail('busy', 'The server is busy. Try again in a minute.'));
      const opts = cleanOptions(game, options);
      if (opts.error) return cb(fail('bad-option', `Unknown value for ${opts.error}.`));
      leaveSeat(socket, 'switched');
      dequeue(socket.id);
      if (heldByIp() >= MAX_ROOMS_PER_IP) return cb(fail('busy', 'Too many rooms from this network. Close one and try again.'));
      const room = newRoom(game.id, 'friends', opts.options, ip);
      const player = makeSeat(room, { name, socketId: socket.id, deviceId: noteDevice(deviceId) });
      room.players.push(player);
      room.hostId = player.id;
      attach(socket, room, player);
      log('info', 'game-room-created', `${name} created ${game.id} room ${room.code}`, { roomId: room.code, gameId: game.id });
      cb(seatReply(room, player));
      broadcast(room);
    });

    on('g:join', ({ code, name, deviceId }, cb) => {
      code = String(code || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) return cb(fail('bad-code', 'Room code must be 4-8 letters or digits.'));
      const room = rooms.get(code);
      if (!room) return cb(droppedRooms.has(code) ? fail('room-updated', 'This game was updated. Start a new room.') : fail('no-room', 'Room not found.'));
      const dev = noteDevice(deviceId);
      // The same install opening the invite link again takes its own seat back.
      const mine = dev ? seats(room).find(p => !p.isBot && p.deviceId === dev) : null;
      if (mine) {
        attach(socket, room, mine);
        cb(seatReply(room, mine));
        broadcast(room);
        maybeRematch(room);
        return;
      }
      if (dev && room.kicked && room.kicked.includes(dev)) return cb(fail('kicked', 'The host removed you from this room.'));
      name = normalizeName(name);
      if (!name) return cb(fail('no-name', 'Enter a name first.'));
      if (room.status === 'playing') return cb(fail('in-progress', 'A game is in progress in that room.'));
      const game = gameOf(room);
      if (seats(room).length >= game.maxPlayers) return cb(fail('room-full', 'The room is full.'));
      leaveSeat(socket, 'switched');
      const player = makeSeat(room, { name, socketId: socket.id, deviceId: dev });
      room.players.push(player);
      attach(socket, room, player);
      log('info', 'game-room-joined', `${player.name} joined ${room.gameId} room ${room.code}`, { roomId: room.code, gameId: room.gameId });
      // Whoever is already seated but not looking hears that the room is waiting for them.
      for (const other of humans(room)) if (other.id !== player.id) alert('waiting', room, other, player.name);
      cb(seatReply(room, player));
      broadcast(room);
      if (room.status === 'waiting') maybeAutoStart(room);
    });

    on('g:rejoin', ({ code, playerId, token }, cb) => {
      code = String(code || '').trim().toUpperCase();
      const room = CODE_RE.test(code) ? rooms.get(code) : null;
      if (!room) return cb(droppedRooms.has(code) ? fail('room-updated', 'This game was updated. Start a new room.') : fail('no-room', 'Room not found.'));
      if (typeof playerId !== 'string' || !ID_RE.test(playerId)) return cb(fail('no-seat', 'Seat not found.'));
      const player = room.players.find(p => p.id === playerId && !p.isBot && !p.left);
      if (!player || !sameToken(player.token, token)) return cb(fail('no-seat', 'Seat not found.'));
      attach(socket, room, player);
      cb(seatReply(room, player));
      broadcast(room);
      maybeRematch(room);
    });

    on('g:leave', (_p, cb) => {
      dequeue(socket.id);
      leaveSeat(socket, 'left');
      cb({ success: true });
    });

    on('g:start', ({ fillBots }, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found.'));
      if (room.hostId !== player.id) return cb(fail('not-host', 'Only the host can start.'));
      if (room.status !== 'waiting') return cb({ success: true });
      const game = gameOf(room);
      const missing = ((fillBots && Number(game.rules?.defaultPlayers)) || game.minPlayers) - seats(room).length;
      if (missing > 0) {
        if (!fillBots || !game.botMove) return cb(fail('need-players', `This game needs ${game.minPlayers} players.`));
        for (let i = 0; i < missing; i++) addBot(room, 'medium', false);
      }
      startGame(room);
      cb({ success: true });
    });

    // The host removes a player or bot from the waiting room; that install cannot join again.
    on('g:kick', ({ playerId }, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found.'));
      if (room.hostId !== player.id) return cb(fail('not-host', 'Only the host can remove players.'));
      if (room.status !== 'waiting') return cb(fail('in-progress', 'Players can be removed before the game starts.'));
      const target = typeof playerId === 'string' && ID_RE.test(playerId) ? seats(room).find(p => p.id === playerId) : null;
      if (!target) return cb(fail('no-seat', 'Seat not found.'));
      if (target.id === player.id) return cb(fail('no-seat', 'You cannot remove yourself.'));
      if (!target.isBot) {
        const dev = target.deviceId || target.pushDev || null;
        if (dev) room.kicked = [...(room.kicked || []).filter(d => d !== dev), dev].slice(-20);
        const ts = socketOf(target);
        if (ts) ts.emit('g:kicked', { code: room.code });
      }
      removeSeat(room, target, 'kicked');
      cb({ success: true });
    });

    on('g:addBot', ({ difficulty }, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found.'));
      if (room.hostId !== player.id) return cb(fail('not-host', 'Only the host can add a bot.'));
      if (room.status !== 'waiting') return cb(fail('in-progress', 'Wait for this game to end.'));
      const game = gameOf(room);
      if (!game.botMove) return cb(fail('no-bot', 'This game has no bot yet.'));
      if (seats(room).length >= game.maxPlayers) return cb(fail('room-full', 'The room is full.'));
      addBot(room, DIFFICULTIES.includes(difficulty) ? difficulty : 'medium', false);
      cb({ success: true });
      broadcast(room);
      maybeAutoStart(room);
    });

    on('g:move', ({ move, seq, mid, retry }, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found.'));
      // Idempotency: a move resent after a lost ack (same mid) gets the first answer and is never
      // applied twice. A resend the server never saw only counts if nothing changed meanwhile.
      const moveId = typeof mid === 'string' && MOVE_ID_RE.test(mid) ? mid : null;
      if (moveId) {
        const seen = (player.moveIds || []).find(e => e.mid === moveId);
        if (seen) return cb({ ...seen.res, dup: true });
        if (retry && Number.isInteger(seq) && seq !== room.seq) return cb({ success: false, code: 'stale', error: 'The game moved on. Try again.', seq: room.seq, stale: true });
      }
      const answer = (res) => {
        if (moveId) player.moveIds = [...(player.moveIds || []), { mid: moveId, res }].slice(-MOVE_IDS_KEEP);
        cb(res);
      };
      if (room.status !== 'playing') return cb(fail('not-playing', 'The game is not running.'));
      const now = Date.now();
      player.moveTimes = player.moveTimes.filter(t => now - t < MOVE_WINDOW_MS);
      if (player.moveTimes.length >= MOVE_MAX_PER_WINDOW) { bumpCounter('limit-game-move'); return cb(fail('too-fast', 'Slow down a little.')); }
      player.moveTimes.push(now);
      let size;
      try { size = JSON.stringify(move ?? null).length; } catch { size = Infinity; }
      if (size > MAX_MOVE_BYTES) return cb(fail('bad-move', 'That move is not allowed.'));
      const game = gameOf(room);
      move = moderateMove(room, game, move);
      if (move === ERR) return cb(fail('game-error', 'This game hit a problem and was stopped.'));
      const err = guard(room, 'validate', () => game.rules.validate(room.state, player.id, move));
      if (err === ERR) return cb(fail('game-error', 'This game hit a problem and was stopped.'));
      if (err) {
        bump(room.gameId, (c) => countError(c, err));
        return answer({ success: false, code: String(err).slice(0, 40), error: 'That move is not allowed.', seq: room.seq, stale: Number.isInteger(seq) && seq !== room.seq });
      }
      const next = guard(room, 'apply', () => game.rules.apply(room.state, player.id, move, ctx()));
      if (next === ERR) return cb(fail('game-error', 'This game hit a problem and was stopped.'));
      room.lastMover = player.name;
      player.movedRound = room.round; // for the admin quit stages
      if (undoAllowed(room, player)) {
        room.undo.push(room.state);
        if (room.undo.length > UNDO_DEPTH) room.undo.shift();
      }
      commit(room, next);
      answer({ success: true, seq: room.seq });
    });

    // The app came back to the foreground: a fresh frame for this seat only.
    on('g:sync', (_p, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-seat', 'Seat not found.'));
      cb({ success: true, seq: room.seq });
      if (room.status !== 'closed') emitFrames(room, player);
    });

    on('g:undo', (_p, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found.'));
      if (room.status !== 'playing') return cb(fail('not-playing', 'The game is not running.'));
      if (!undoAllowed(room, player)) return cb(fail('no-undo', 'Undo is only for games against the computer.'));
      if (!room.undo.length) return cb(fail('no-undo', 'Nothing to undo.'));
      const back = room.undo.pop();
      // Cancel the bots' pending replies; commit schedules them again for the restored turn.
      for (const t of room.timers.bots.values()) clearTimeout(t.timer);
      room.timers.bots.clear();
      room.lastMover = null;
      commit(room, back);
      cb({ success: true, seq: room.seq });
    });

    on('g:rematch', (_p, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found.'));
      if (room.status !== 'finished') return cb({ success: true });
      const asked = room.rematch.has(player.id);
      room.rematch.add(player.id);
      cb({ success: true });
      broadcast(room);
      maybeRematch(room);
      // The others who have not said yes yet and are not looking hear about it.
      if (!asked && room.status === 'finished') {
        for (const other of humans(room)) if (other.id !== player.id && !room.rematch.has(other.id)) alert('rematch', room, other, player.name);
      }
    });

    on('g:quick', ({ gameId, name, deviceId, lang, ranked: wantRanked }, cb) => {
      const game = typeof gameId === 'string' && GAME_ID_RE.test(gameId) ? games.get(gameId) : null;
      if (!game) return cb(fail('no-game', 'That game is not available right now.'));
      name = normalizeName(name);
      if (!name) return cb(fail('no-name', 'Enter a name first.'));
      if (rooms.size >= MAX_ROOMS) return cb(fail('busy', 'The server is busy. Try again in a minute.'));
      leaveSeat(socket, 'switched');
      if (heldByIp() >= MAX_ROOMS_PER_IP) return cb(fail('busy', 'Too many rooms from this network. Close one and try again.'));
      const dev = noteDevice(deviceId);
      // One place per install and per socket, across every game's queue.
      for (const [gid, q] of queues) {
        for (const [sid, e] of q) {
          if (sid === socket.id && gid !== game.id) q.delete(sid);
          else if (dev && sid !== socket.id && e.deviceId === dev) {
            q.delete(sid);
            e.socket.emit('g:queue', { gameId: gid, waiting: 0, cancelled: 'elsewhere' });
          }
        }
      }
      if (!queues.has(game.id)) queues.set(game.id, new Map());
      const q = queues.get(game.id);
      const existing = q.get(socket.id);
      const qLang = lang === 'hi' ? 'hi' : 'en';
      let rk = null;
      if (wantRanked === true) {
        // Ranked: a skill game, a device id, no leave cooldown or daily limit (ranked.js).
        if (!ranked || !ranked.rankable(game.id)) { q.delete(socket.id); return cb(fail('not-ranked', 'Ranked play is not open for this game.')); }
        const blocked = ranked.queueCheck(dev);
        if (blocked) { q.delete(socket.id); return cb({ ...fail(blocked.code, 'Ranked play is not open for you right now.'), until: blocked.until || null }); }
        rk = ranked.queueRating(dev, game.id);
      }
      const same = existing && Boolean(existing.ranked) === Boolean(rk);
      q.set(socket.id, { socket, name, deviceId: dev, ip, lang: qLang, since: same ? existing.since : Date.now(), ranked: Boolean(rk), r: rk ? rk.r : undefined });
      cb({ success: true, waiting: queueList(game.id).length, botAfterMs: game.botMove ? (rk ? RANKED_FALLBACK_MS : QUICK_BOT_MS) : null, ranked: Boolean(rk) });
      tryMatch();
    });

    on('g:quickCancel', (_p, cb) => {
      cb({ success: true, wasQueued: dequeue(socket.id) });
    });

    on('g:chat', ({ kind, text, to }, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Room not found'));
      const fromDev = player.deviceId || socket.data.deviceId || null;
      if (chatMuted(fromDev)) return cb(fail('muted', 'Your chat is paused for now.'));
      kind = kind === 'reaction' ? 'reaction' : 'text';
      const clean = String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) return cb(fail('empty', 'Type a message first.'));
      if (kind === 'reaction' && !CHAT_REACTIONS.has(clean)) return cb(fail('bad-reaction', 'Unknown reaction.'));
      if (Array.from(clean).length > CHAT_MAX_LENGTH) return cb(fail('too-long', `Keep messages to ${CHAT_MAX_LENGTH} characters.`));
      const now = Date.now();
      player.chatTimes = player.chatTimes.filter(t => now - t < CHAT_WINDOW_MS);
      if (player.chatTimes.length >= CHAT_MAX_PER_WINDOW) { bumpCounter('limit-game-chat'); return cb(fail('slow', 'Slow down a little before the next message.')); }
      player.chatTimes.push(now);
      let recipient = null;
      if (to !== undefined && to !== null && to !== '' && to !== 'all') {
        recipient = typeof to === 'string' ? seats(room).find(p => p.id === to) : null;
        if (!recipient || recipient.id === player.id) return cb(fail('bad-to', 'That player is not in this room.'));
        if (!recipient.isBot && !recipient.connected) return cb(fail('away', `${recipient.name} is away right now.`));
      }
      // Fair play: what this player must not say right now (the drawer's word, the quiz answer)
      // is masked for the room and refused in a whisper.
      let said = clean;
      if (kind === 'text') {
        const shh = chatSecretsFor(room, player.id);
        if (shh.length) {
          const m = maskSecrets(clean, shh);
          if (m.hit && recipient) return cb(fail('secret', 'You cannot share the answer in chat.'));
          said = m.text;
        }
      }
      const message = {
        id: crypto.randomBytes(6).toString('base64url'),
        roomId: room.code,
        fromId: player.id,
        fromName: player.name,
        kind,
        text: kind === 'text' ? maskAbuse(said).text : clean,
        to: recipient ? recipient.id : null,
        toName: recipient ? recipient.name : null,
        at: now
      };
      const targets = recipient ? [player, recipient] : seats(room);
      // Someone who blocked this player never gets their messages or reactions (trust.js).
      for (const p of targets) if (!p.isBot && !(p !== player && isBlockedBy(p.deviceId, fromDev))) socketOf(p)?.emit('g:chat', message);
      if (kind === 'text') noteChatLine('game', room.code, fromDev, player.name, said);
      room.lastActive = now;
      cb({ success: true, id: message.id });
    });

    on('g:invite', ({ friendId }, cb) => {
      const { room, player } = mySeat();
      if (!room) return cb(fail('no-room', 'Create or join a room first.'));
      if (room.status === 'playing') return cb(fail('in-progress', 'Invite friends before the game starts or between games.'));
      if (seats(room).length >= gameOf(room).maxPlayers) return cb(fail('room-full', 'The room is full.'));
      if (typeof inviteFriend !== 'function') return cb(fail('no-invite', 'Invites are not available right now.'));
      cb(inviteFriend(socket, { id: friendId, code: room.code, gameId: room.gameId, fromName: player.name }));
    });

    // A finished offline bot game, for the admin numbers only.
    on('g:botResult', ({ gameId, difficulty, outcome, durationMs, solo, moved }, cb) => {
      if (typeof gameId !== 'string' || !games.has(gameId)) return cb(fail('no-game', 'Unknown game.'));
      if (!DIFFICULTIES.includes(difficulty) || !['win', 'loss', 'draw', 'left'].includes(outcome)) return cb(fail('bad', 'Bad result.'));
      const now = Date.now();
      const times = (socket.data.gBotResults || []).filter(t => now - t < BOT_RESULT_WINDOW_MS);
      if (times.length >= BOT_RESULT_MAX) { bumpCounter('limit-bot-result'); return cb({ success: true, ignored: true }); }
      times.push(now);
      socket.data.gBotResults = times;
      if (onBotResult && outcome !== 'left') onBotResult(socket.data.deviceId, { gameId, difficulty, outcome, durationMs, solo });
      const dur = Math.min(Math.max(0, Number(durationMs) || 0), 3 * 60 * 60 * 1000);
      bump(gameId, (c) => {
        c.started += 1;
        // A game with no opponent (solitaire, a run alone) is its own mode.
        if (solo === true) c.solo = (c.solo || 0) + 1; else c.bot += 1;
        if (outcome === 'left') {
          c.abandoned += 1;
          const key = moved === false ? 'quitSetup' : 'quitMid';
          c[key] = (c[key] || 0) + 1;
          return;
        }
        c.finished += 1;
        c.durMs += dur;
        c.durN += 1;
        if (solo === true) return;
        c.botN[difficulty] = (c.botN[difficulty] || 0) + 1;
        if (outcome === 'loss') c.botW[difficulty] = (c.botW[difficulty] || 0) + 1; // the player lost: the bot won
      });
      cb({ success: true });
    });

    socket.on('disconnect', () => {
      dequeue(socket.id);
      const g = socket.data.g;
      if (!g) return;
      const room = rooms.get(g.code);
      const player = room?.players.find(p => p.id === g.playerId);
      if (!room || !player || player.socketId !== socket.id) return;
      markAway(room, player);
    });
  });

  // ---- admin --------------------------------------------------------------------------------
  function liveCounts() {
    const live = {};
    for (const room of rooms.values()) {
      const l = live[room.gameId] || (live[room.gameId] = { rooms: 0, playing: 0, players: 0, bots: 0 });
      l.rooms += 1;
      if (room.status === 'playing') l.playing += 1;
      for (const p of seats(room)) {
        if (p.isBot) l.bots += 1;
        else if (p.connected) l.players += 1;
      }
    }
    for (const [gameId] of queues) {
      const l = live[gameId] || (live[gameId] = { rooms: 0, playing: 0, players: 0, bots: 0 });
      l.queued = queueList(gameId).length;
    }
    return live;
  }

  function report(daysParam) {
    const span = Math.min(90, Math.max(1, parseInt(daysParam, 10) || 7));
    const cached = reportCache.get(span);
    const live = liveCounts();
    if (cached && Date.now() - cached.at < REPORT_CACHE_MS) return { ...cached.body, live };
    const data = statsData();
    const dates = [];
    for (let i = span - 1; i >= 0; i--) dates.push(istDay(Date.now() - i * 86400000));
    const ids = [...new Set([...games.keys(), ...dates.flatMap(d => Object.keys(data.days[d] || {}))])].filter(id => id !== 'bingo').filter(id => id !== 'fake' || process.env.NODE_ENV === 'test');
    const out = ids.map((id) => {
      const sum = emptyCounters();
      const daily = [];
      for (const d of dates) {
        const c = data.days[d]?.[id];
        daily.push(c ? c.started : 0);
        if (!c) continue;
        for (const k of ['started', 'finished', 'abandoned', 'friends', 'quick', 'bot', 'durMs', 'durN', 'qmN', 'qmWaitMs', 'qmBot', 'rematches', 'solo', 'quitLobby', 'quitSetup', 'quitMid']) sum[k] += Number(c[k]) || 0;
        for (const k of ['botN', 'botW', 'errors']) for (const [kk, v] of Object.entries(c[k] || {})) sum[k][kk] = (sum[k][kk] || 0) + (Number(v) || 0);
      }
      const ratio = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);
      const bot = {};
      for (const d of DIFFICULTIES) bot[d] = { games: sum.botN[d] || 0, botWins: sum.botW[d] || 0, rate: ratio(sum.botW[d] || 0, sum.botN[d] || 0) };
      const errors = Object.entries(sum.errors).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([code, n]) => ({ code, n }));
      const g = games.get(id);
      return {
        id,
        available: Boolean(g),
        hasBot: Boolean(g?.botMove),
        players: g ? `${g.minPlayers}-${g.maxPlayers}` : null,
        started: sum.started,
        finished: sum.finished,
        abandoned: sum.abandoned,
        split: { bot: sum.bot, friends: sum.friends, quick: sum.quick, solo: sum.solo },
        quits: { lobby: sum.quitLobby, setup: sum.quitSetup, mid: sum.quitMid },
        avgDurationSec: sum.durN ? Math.round(sum.durMs / sum.durN / 1000) : null,
        quick: { matches: sum.qmN, avgWaitSec: sum.qmN ? Math.round(sum.qmWaitMs / sum.qmN / 100) / 10 : null, botFallbackRate: ratio(sum.qmBot, sum.qmN) },
        bot,
        rematchRate: ratio(sum.rematches, sum.finished),
        errors,
        daily
      };
    });
    // Bingo runs in index.js; only its quit stages are kept here.
    const bingoQuits = { lobby: 0, setup: 0, mid: 0 };
    for (const d of dates) {
      const c = data.days[d]?.bingo;
      if (c) { bingoQuits.lobby += c.quitLobby || 0; bingoQuits.setup += c.quitSetup || 0; bingoQuits.mid += c.quitMid || 0; }
    }
    const body = { success: true, days: span, dates, bingoQuits, games: out, generatedAt: Date.now() };
    reportCache.set(span, { at: Date.now(), body });
    return { ...body, live };
  }

  if (app && typeof requireAdminAuth === 'function') {
    app.get('/api/admin/games', requireAdminAuth, (req, res) => {
      whenReady.then(() => {
        res.setHeader('Cache-Control', 'no-store');
        res.json(report(req.query.days));
      }).catch(() => res.status(500).json({ success: false }));
    });
  }

  return {
    ready: whenReady,
    countQuit,
    gameIds: () => [...games.keys()],
    // social.js: a room by code (read only) and a fresh round of frames (watcher count changed).
    peek: (code) => rooms.get(code) || null,
    maxOf: (room) => gameOf(room)?.maxPlayers || null,
    touch: (room) => { if (room && rooms.get(room.code) === room) broadcast(room); },
    roomCount: () => rooms.size,
    // Called by the graceful shutdown (index.js): the stats and the room snapshot.
    flushStats: () => { if (statsCache) saveStoreKey(STATS_KEY, statsCache); saveRooms(); },
    saveRooms: () => saveRooms(),
    botStats: () => botPool.stats(),
    close: () => botPool.close()
  };
}
