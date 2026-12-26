import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import compression from 'compression';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  recordHeartbeat,
  recordInstall,
  recordBotGame,
  syncOfflineEvents,
  recordMultiplayerRoomCreated,
  recordMultiplayerGameCompleted,
  savePushSubscription,
  updatePushSubscription,
  pushLanguageCounts,
  getVapidPublicKey,
  getAdminDashboardStats,
  sendBroadcastPushNotification,
  getNotificationsHistory,
  restoreBackupData,
  getBackupPayload,
  schedulePushNotification,
  getScheduledNotifications,
  cancelScheduledNotification,
  updateScheduledNotification,
  excludeAdminUser,
  recordPushPrompt,
  recordPushClick,
  recordPushConvert,
  getSchedulingNotices,
  getAiAutoPilotConfig,
  updateAiAutoPilotConfig,
  getSentTodayAndRecent,
  generateSmartNotificationCampaign,
  saveRoomsSnapshot,
  loadRoomsSnapshot,
  flushStoreNow,
  storeReady,
  saveAdminEvents,
  loadAdminEvents,
  incrementFunnel,
  getFunnelReport,
  appendRoundStat,
  getBalanceReport,
  getStoreHealth,
  getStoreKeys,
  eraseStorePerson,
  removePushSubscription
} from './analyticsStore.js';
import { encodeBackup, redactSecrets, backupFileName } from './backupStore.js';
import { logEvent, getEvents, restoreEvents, setEventPersistence, eventsBuffered } from './adminEvents.js';
import {
  handleAdminLogin,
  handleAdminLogout,
  handleAdminChangePassword,
  handleAdminSessionCheck,
  requireAdminAuth,
  verifyAdminToken,
  ADMIN_PATH
} from './adminAuth.js';
import { registerSupport } from './support.js';
import { registerAnnouncements } from './announcements.js';
import { registerSeasonalEvents } from './seasonalEvents.js';
import { registerModeration, maskAbuse, isChatMuted, isRemovedFrom, REMOVED_MESSAGE, removalKind } from './moderation.js';
import {
  registerRoomExtras, accessOf, normalizeAccess, chatAllowed, noteRosterSeat, noteRosterLeave, KICKED_MESSAGE
} from './roomExtras.js';
import { registerTrust, chatMuted as trustChatMuted, isBlockedBy, hiddenSocketIds, noteChatLine } from './trust.js';
import { registerFriends, noteSeat, notifyTurn, inviteToGameRoom, notifyGameAlert, onGameSeatHidden, notifyRoomWaiting, friendsSummary, alertReport } from './friends.js';
import { countersReport, bumpCounter as bumpRuntimeCounter } from './adminCounters.js';
import { registerSoftLaunch, markDevicePlayed, noteSoftLaunchClick } from './softLaunch.js';
import { registerSiteSettings } from './siteSettings.js';
import { registerGameRooms } from './gameRooms.js';
import { registerSocial, roomHooks as socialRoomHooks, recordGameRoom as socialRecordGame, recordBingoRound as socialRecordBingo, flushSocial } from './social.js';
import { createProgress, registerProgress, PROGRESS_KEY } from './progress.js';
import { registerLeaderboard, recordRound as recordLeaderboardRound } from './leaderboard.js';
import {
  normalizeSettings, settingsOf, hasWon, goalText, patternHits, freshRoundStats, noteCall, computeAwards
} from './gameModes.js';
import {
  registerSpectators, emitWatchView, emitWatchClosed, stopWatching, watchRoomName, watcherCount
} from './spectators.js';
import { registerMatchmaking, dequeue } from './matchmaking.js';
import { recordClientError, registerClientErrors, clientErrorAllowed } from './clientErrors.js';
import { trustProxyHops, requestIp, socketIp } from './clientIp.js';
import { normalizeName } from './names.js';
import { registerVoice } from './voice.js';
import { createRuntimeMonitor, createConnectionGuard, createHttpLimiter, installConsoleLogging, installGracefulShutdown } from './runtime.js';
import { createOriginPolicy, createCsp } from './security.js';
import { createRunnerLeaderboard } from '../games/runner/leaderboard.js';
import { createRanked } from './ranked.js';
import { loadStoreKey as loadRunnerKey, saveStoreKey as saveRunnerKey } from './analyticsStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Automatically load .env file if present in server/ or project root
for (const envCandidate of [
  path.resolve(__dirname, '.env'),
  path.resolve(__dirname, '../.env'),
  path.resolve(process.cwd(), '.env')
]) {
  try {
    if (fs.existsSync(envCandidate)) {
      const rawEnv = fs.readFileSync(envCandidate, 'utf8');
      rawEnv.split(/\r?\n/).forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx > 0) {
            const key = trimmed.substring(0, eqIdx).trim();
            const val = trimmed.substring(eqIdx + 1).trim().replace(/^['"](.*)['"]$/, '$1');
            if (process.env[key] === undefined) {
              process.env[key] = val;
            }
          }
        }
      });
      break;
    }
  } catch (e) {
    // ignore
  }
}

// LOG_LEVEL / LOG_FORMAT=json (runtime.js). Plain text at info level, as before, when unset.
installConsoleLogging();

// The version the clients compare against must be the version of the bundle we serve, so read it from
// the built client (client/public/version.json is copied into dist by the build). Fall back to package.json.
function readServedVersion() {
  try {
    const built = JSON.parse(fs.readFileSync(path.join(__dirname, '../client/dist/version.json'), 'utf8'));
    if (built && typeof built.version === 'string') return built.version;
  } catch {}
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;
  } catch {}
  return '0.0.0';
}
const CURRENT_VERSION = readServedVersion();
const VERSION_PAYLOAD = JSON.stringify({
  version: CURRENT_VERSION,
  buildTime: Date.now()
});

const app = express();
app.disable('x-powered-by');
// req.ip is the right-most address not added by our own proxies (Render puts one in front), so a
// client cannot pick its own address by sending an X-Forwarded-For header.
// Sockets use the same rule (clientIp.js), so both sides agree on the client's address.
app.set('trust proxy', trustProxyHops());

// Content-Security-Policy (security.js). Inline scripts in the built index.html are allowed by hash,
// recomputed when the build changes. Origins allowed to open sockets: same host, ALLOWED_ORIGINS, and
// localhost while not in production.
const originPolicy = createOriginPolicy();
const INDEX_HTML = path.join(__dirname, '../client/dist/index.html');
let cspCache = { mtime: -1, checked: 0, build: createCsp('') };
function cspFor(host) {
  const now = Date.now();
  if (now - cspCache.checked < 5000) return cspCache.build(host);
  cspCache.checked = now;
  let mtime = 0;
  try { mtime = fs.statSync(INDEX_HTML).mtimeMs; } catch {}
  if (mtime !== cspCache.mtime) {
    let html = '';
    try { html = fs.readFileSync(INDEX_HTML, 'utf8'); } catch {}
    cspCache = { mtime, checked: now, build: createCsp(html) };
  }
  return cspCache.build(host);
}

// Enforce strict security headers (Anti-sniffing, Anti-clickjacking, HSTS, Referrer Policy)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  // X-XSS-Protection is obsolete; the Content-Security-Policy below replaces it.
  res.setHeader('Content-Security-Policy', cspFor(req.headers['x-forwarded-host'] || req.headers.host));
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');
  next();
});

// Enable Gzip/Deflate compression for all HTTP responses (reduces bandwidth by ~70%)
app.use(compression({
  threshold: 1024,
  level: 6
}));

// Parse JSON request bodies for analytics & admin APIs
app.use(express.json({ limit: '256kb' }));

// Fast in-memory endpoint for version checks (bypasses disk reads and file stat calls)
app.get(['/version.json', '/api/version'], (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.send(VERSION_PAYLOAD);
});

// Digital Asset Links for the Android app (android/, a Trusted Web Activity). When the app's
// signing key fingerprint is listed here, the app opens full screen with no browser URL bar.
// ANDROID_SHA256_FINGERPRINTS: comma-separated SHA-256 fingerprints (Play App Signing key, plus
// the upload or debug key if wanted). ANDROID_PACKAGE overrides the package id. See docs/ANDROID.md.
app.get('/.well-known/assetlinks.json', (req, res) => {
  const fingerprints = String(process.env.ANDROID_SHA256_FINGERPRINTS || '')
    .split(',').map(s => s.trim().toUpperCase()).filter(s => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(fingerprints.length ? [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: process.env.ANDROID_PACKAGE || 'in.khelo.online',
      sha256_cert_fingerprints: fingerprints
    }
  }] : []);
});

// Plain HTML content pages for search engines (client/public/*.html), served at clean URLs so the
// SPA fallback below never answers for them.
for (const page of ['bingo-rules', 'play-bingo-online-with-friends']) {
  app.get([`/${page}`, `/${page}/`], (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, `../client/dist/${page}.html`), err => { if (err) next(); });
  });
}

// Static assets with aggressive caching for hashed files and zero-cache for critical files.
// API calls skip it: otherwise every /api request costs a file-system lookup in dist first.
const serveStatic = express.static(path.join(__dirname, '../client/dist'), {
  maxAge: '1y',
  immutable: true,
  setHeaders: (res, filePath) => {
    if (
      filePath.endsWith('sw.js') ||
      filePath.endsWith('version.json') ||
      /manifest[^/\\]*\.json$/.test(filePath) ||
      filePath.endsWith('.html')
    ) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (!/[/\\]assets[/\\]/.test(filePath)) {
      // Only Vite's content-hashed bundle (dist/assets) is immutable. Unhashed files (robots.txt,
      // sitemap, sounds, icons) may change under the same name: one day, then revalidate.
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  }
});
app.use((req, res, next) => (req.path.startsWith('/api/') ? next() : serveStatic(req, res, next)));

app.use(cors({ origin: originPolicy.corsOrigin }));

// runtime.js: a per-address request budget for the public API (KHELO_API_PER_MIN, default 600 a
// minute, generous for many phones behind one carrier address). The admin API has its own login
// lockout and sessions; /api/version is the update check and stays free.
app.use('/api', createHttpLimiter({
  ipOf: requestIp,
  skip: (req) => req.path.startsWith('/admin/') || req.path === '/version',
  onLimit: () => bumpRuntimeCounter('limit-http-api')
}));

const httpServer = createServer(app);

// Align with Render's reverse-proxy timeouts to eliminate 502 Bad Gateway race conditions
httpServer.keepAliveTimeout = 65000;
httpServer.headersTimeout = 66000;

// runtime.js: CPU and event-loop delay, and the handshake guard (process and per-address socket
// caps, refusal while overloaded or restarting). Limits and env overrides: docs/SCALING.md.
const runtimeMonitor = createRuntimeMonitor();
const connectionGuard = createConnectionGuard({ monitor: runtimeMonitor, onRefuse: (kind) => bumpRuntimeCounter(`socket-refused-${kind}`) });

// High-performance Socket.IO configuration optimized for 500+ users on Render free tier (512MB RAM)
const io = new Server(httpServer, {
  cors: {
    origin: originPolicy.corsOrigin,
    methods: ['GET', 'POST']
  },
  // CRITICAL: Disabling perMessageDeflate eliminates per-connection zlib stream allocations,
  // saving ~150MB of RAM and removing CPU compression bottlenecks for tiny JSON messages.
  perMessageDeflate: false,
  httpCompression: false,
  maxHttpBufferSize: 64 * 1024, // 64KB max packet size prevents memory exhaustion
  // Handshake guard (runtime.js): process and per-address caps, refusal while overloaded or
  // restarting. A refused client retries by itself with backoff.
  allowRequest: originPolicy.wrapAllowRequest(connectionGuard.allowRequest),
  pingInterval: 25000,
  pingTimeout: 20000,
  cleanupEmptyChildNamespaces: true,
  connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 }
});

connectionGuard.track(io, socketIp);

// Protect single-threaded Node.js event loop from packet flood / spam
const socketRateMap = new Map();
io.use((socket, next) => {
  socketRateMap.set(socket.id, { count: 0, resetTime: Date.now() });

  socket.use((packet, packetNext) => {
    const rate = socketRateMap.get(socket.id);
    const now = Date.now();
    if (!rate || now - rate.resetTime >= 1000) {
      if (rate) {
        rate.count = 1;
        rate.resetTime = now;
      }
      return packetNext();
    }
    rate.count++;
    if (rate.count > 30) {
      // Drop excess packets if client exceeds 30 packets/sec
      return;
    }
    packetNext();
  });

  socket.on('disconnect', () => {
    socketRateMap.delete(socket.id);
  });

  next();
});

// rooms: { [roomId]: Room }
//
// A room moves through three states: 'filling' (cards are being arranged), 'playing' (a round is
// running) and 'finished' (the result is showing until the creator starts the next round, which
// returns it to 'filling'). Every event checks the state it is allowed in before touching the room,
// and a retried event finds its work already done and answers success without changing anything.
//
// Players have a stable id and a private token for the life of the room; the socket is only the
// current connection. A player who drops out keeps their seat: for 60 s between rounds, and for the
// whole round while one is running (an away player's turn is skipped after 20 s so the table is
// not blocked). Rooms are snapshotted to the store so a server restart is a short pause.
const rooms = {};

const MAX_PLAYERS = 4;
const MAX_LEFT_PLAYERS = 10;
const SEAT_TIMEOUT_MS = 60 * 1000;          // away between rounds
const AWAY_LIMIT_MS = 10 * 60 * 1000;       // away during a round
const TURN_SKIP_MS = 20 * 1000;             // an away player's turn passes after this
const TURN_CLOCK_MS = Number(process.env.BINGO_TURN_CLOCK_MS) > 0 ? Number(process.env.BINGO_TURN_CLOCK_MS) : 30 * 1000; // Classic/Blitz: a player who is here but idle gets a number called for them
const AUTO_FAST_MS = Number(process.env.BINGO_AUTO_FAST_MS) > 0 ? Number(process.env.BINGO_AUTO_FAST_MS) : 3 * 1000; // after two timeouts in a row the player is auto-playing: turns go quicker
// When everyone else in a running round is away, the one player still there wins after this long.
// Long enough that a network blip does not end the round; an explicit leave ends it at once.
const FORFEIT_MS = Number(process.env.BINGO_FORFEIT_MS) > 0 ? Number(process.env.BINGO_FORFEIT_MS) : 90 * 1000;
// After a restart every restored seat starts out away at the same moment; the first player back
// must not win against slower reconnects, so no forfeit lands sooner than this after a restore.
const RESTORE_FORFEIT_GRACE_MS = Number(process.env.BINGO_RESTORE_GRACE_MS) > 0 ? Number(process.env.BINGO_RESTORE_GRACE_MS) : 120 * 1000;
const HOST_AWAY_START_MS = 20 * 1000;       // after this long without the host, a ready player may start the next round
const SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000; // restored on boot only if saved within this
const SNAPSHOT_DEBOUNCE_MS = 1000;

const STARTED_AT = Date.now();
let lastSnapshotAt = null;

// Event loop lag: how late a 1 s tick arrives, kept for the admin health endpoint.
let eventLoopLagMs = 0;
{
  let expectedTick = Date.now() + 1000;
  const lagTimer = setInterval(() => {
    const now = Date.now();
    eventLoopLagMs = Math.max(0, now - expectedTick);
    expectedTick = now + 1000;
  }, 1000);
  lagTimer.unref();
}

function rejected(event, room, reason, log = true) {
  console.warn(`[room] ${event} rejected in ${room ? room.id + ' (' + room.status + ')' : 'no room'}: ${reason}`);
  if (log) {
    logEvent('warn', 'state-rejected', `${event} rejected${room ? ' in ' + room.id : ''}: ${reason}`, {
      roomId: room ? room.id : undefined,
      status: room ? room.status : undefined,
      event,
      reason
    });
  }
  return { success: false, error: reason };
}

function newId(bytes) {
  return crypto.randomBytes(bytes).toString('base64url');
}

// ---------------------------------------------------------------------------------------------
// Persistence. Every mutation bumps the room version (clients drop older room:update frames) and
// schedules a snapshot of all rooms, written at most once a second. Saving never throws.
// ---------------------------------------------------------------------------------------------
let snapshotTimer = null;

function serializePlayer(p) {
  return {
    id: p.id,
    token: p.token,
    name: p.name,
    board: p.board || [],
    markedCells: Array.from(p.markedCells || []),
    bingoLines: Array.from(p.bingoLines || []),
    ready: Boolean(p.ready),
    nextReady: Boolean(p.nextReady),
    wins: p.wins || 0
  };
}

// Award tracking for the round in progress (gameModes.js), bounded for the snapshot: a first line
// with a few names and per-caller line counts for at most a handful of seats.
function compactRoundStats(stats) {
  if (!stats || typeof stats !== 'object') return null;
  const fl = stats.firstLine;
  const firstLine = fl && Array.isArray(fl.ids) && fl.ids.length
    ? {
        ids: fl.ids.slice(0, 8).map(id => String(id).slice(0, 40)),
        names: (Array.isArray(fl.names) ? fl.names : []).slice(0, 8).map(n => String(n).slice(0, 24)),
        call: Number(fl.call) || 0
      }
    : null;
  const callerLines = Object.create(null);
  const entries = stats.callerLines && typeof stats.callerLines === 'object' ? Object.entries(stats.callerLines) : [];
  for (const [id, n] of entries.slice(0, 16)) {
    if (Number.isFinite(n) && n > 0) callerLines[String(id).slice(0, 40)] = Math.min(Math.floor(n), 1000);
  }
  return { firstLine, callerLines };
}

function serializeRoom(room) {
  const players = {};
  for (const [id, p] of Object.entries(room.players)) players[id] = serializePlayer(p);
  return {
    id: room.id,
    version: room.version || 0,
    creatorId: room.creatorId,
    status: room.status,
    createdAt: room.createdAt || null,
    players,
    turnOrder: room.turnOrder || [],
    currentTurnIndex: room.currentTurnIndex || 0,
    calledNumbers: room.calledNumbers || [],
    calledHistory: room.calledHistory || [],
    gameHistory: room.gameHistory || [],
    leftPlayers: room.leftPlayers || {},
    currentGameIndex: room.currentGameIndex || 1,
    roundPlayerCount: room.roundPlayerCount || 0,
    matchStartTime: room.matchStartTime || null,
    lastActivity: room.lastActivity || Date.now(),
    settings: settingsOf(room),
    access: accessOf(room), // roomExtras.js: private/public, chat on/off
    roundStats: compactRoundStats(room.roundStats),
    savedAt: Date.now()
  };
}

function writeSnapshot() {
  snapshotTimer = null;
  try {
    const snapshot = {};
    for (const [id, room] of Object.entries(rooms)) snapshot[id] = serializeRoom(room);
    saveRoomsSnapshot(snapshot);
    lastSnapshotAt = Date.now();
  } catch (err) {
    console.warn('[room] Snapshot skipped:', err.message);
  }
}

function scheduleSnapshot() {
  if (snapshotTimer) return;
  snapshotTimer = setTimeout(writeSnapshot, SNAPSHOT_DEBOUNCE_MS);
}

function markChanged(room) {
  room.version = (room.version || 0) + 1;
  scheduleSnapshot();
}

// Bring the rooms from the last snapshot back. Everyone is away until their client rejoins, which
// it does on its first connect.
function restoreRooms(snapshot) {
  const now = Date.now();
  let restored = 0;
  for (const saved of Object.values(snapshot || {})) {
    try {
      if (!saved || !saved.id || !saved.players) continue;
      if (!saved.savedAt || now - saved.savedAt > SNAPSHOT_MAX_AGE_MS) continue;
      if (rooms[saved.id]) continue;
      const room = {
        id: saved.id,
        version: saved.version || 0,
        creatorId: saved.creatorId,
        status: ['filling', 'playing', 'finished'].includes(saved.status) ? saved.status : 'filling',
        players: {},
        turnOrder: Array.isArray(saved.turnOrder) ? saved.turnOrder : [],
        currentTurnIndex: saved.currentTurnIndex || 0,
        calledNumbers: saved.calledNumbers || [],
        calledHistory: saved.calledHistory || [],
        gameHistory: saved.gameHistory || [],
        leftPlayers: saved.leftPlayers || {},
        currentGameIndex: saved.currentGameIndex || 1,
        roundPlayerCount: saved.roundPlayerCount || 0,
        matchStartTime: saved.matchStartTime || null,
        settings: normalizeSettings(saved.settings), // Classic for snapshots from before game modes
        access: normalizeAccess(saved.access), // private with chat on for older snapshots
        roundStats: compactRoundStats(saved.roundStats) || freshRoundStats(), // awards survive a restart
        createdAt: saved.createdAt || now,
        lastActivity: now,
        restoredAt: now,
        deletionTimer: null,
        turnTimer: null,
        turnDeadline: null,
        turnSkippedFor: null
      };
      for (const p of Object.values(saved.players)) {
        if (!p || !p.id || !p.token || !p.name) continue;
        room.players[p.id] = {
          id: p.id,
          token: p.token,
          name: p.name,
          socketId: null,
          board: Array.isArray(p.board) ? p.board : [],
          markedCells: new Set(p.markedCells || []),
          bingoLines: new Set(p.bingoLines || []),
          ready: Boolean(p.ready),
          nextReady: Boolean(p.nextReady),
          wins: p.wins || 0,
          connected: false,
          awaySince: now,
          seatExpiresAt: null,
          seatTimer: null
        };
      }
      if (Object.keys(room.players).length === 0) continue;
      room.turnOrder = room.turnOrder.filter(id => room.players[id]);
      if (room.turnOrder.length) room.currentTurnIndex %= room.turnOrder.length;
      else room.currentTurnIndex = 0;
      if (!room.players[room.creatorId]) room.creatorId = Object.keys(room.players)[0];
      rooms[room.id] = room;
      for (const p of Object.values(room.players)) armSeatTimer(room, p);
      restored++;
    } catch (err) {
      console.warn('[room] Could not restore a room from the snapshot:', err.message);
    }
  }
  if (restored) {
    console.log(`[room] Restored ${restored} room(s) from the last snapshot.`);
    logEvent('info', 'snapshot-restored', `Restored ${restored} room(s) from the last snapshot`, { rooms: restored });
  }
}

// Rooms are usable once the store has loaded, so a client that reconnects during a restart does
// not hear that its room is gone a moment before the room is restored.
const roomsReady = storeReady
  .then(() => {
    // The saved admin event log comes back first, so this boot's events follow the older ones.
    try {
      restoreEvents(loadAdminEvents());
      setEventPersistence(saveAdminEvents);
    } catch (err) {
      console.warn('[admin] Event log restore failed:', err.message);
    }
    restoreRooms(loadRoomsSnapshot());
  })
  .catch(err => console.warn('[room] Snapshot restore failed:', err.message));

function flushRoomsNow() {
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
    snapshotTimer = null;
  }
  writeSnapshot();
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const cleanDeviceId = (v) => (typeof v === 'string' && DEVICE_ID_RE.test(v) ? v : null);

function makePlayer(name, { id, token, wins = 0, socketId = null } = {}) {
  return {
    id: id || newId(6),
    token: token || newId(18),
    name,
    // The install the seat was taken from (set in attachSocket, never broadcast); keeps a player
    // the admin removed out of the room (moderation.js).
    deviceId: null,
    socketId,
    board: [],
    markedCells: new Set(),
    bingoLines: new Set(),
    ready: false,
    nextReady: false,
    wins: wins || 0,
    connected: Boolean(socketId),
    awaySince: socketId ? null : Date.now(),
    seatExpiresAt: null,
    seatTimer: null
  };
}

function sameBoard(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let r = 0; r < a.length; r++) {
    if (!Array.isArray(a[r]) || !Array.isArray(b[r]) || a[r].length !== b[r].length) return false;
    for (let c = 0; c < a[r].length; c++) if (a[r][c] !== b[r][c]) return false;
  }
  return true;
}

function connectedPlayers(room) {
  return Object.values(room.players).filter(p => p.connected !== false);
}

function currentTurnPlayer(room) {
  return room.players[room.turnOrder[room.currentTurnIndex]] || null;
}

// Clean up room and cancel all associated timers to prevent memory leaks
function cleanupRoom(roomId, reason = 'empty') {
  const room = rooms[roomId];
  if (!room) return;
  logEvent('info', 'room-closed', `Room ${roomId} closed (${reason})`, {
    roomId,
    reason,
    status: room.status,
    round: room.currentGameIndex || 1,
    playerCount: Object.keys(room.players || {}).length
  });

  if (room.deletionTimer) clearTimeout(room.deletionTimer);
  if (room.turnTimer) clearTimeout(room.turnTimer);
  if (room.forfeitTimer) clearTimeout(room.forfeitTimer);
  room.deletionTimer = null;
  room.turnTimer = null;
  room.forfeitTimer = null;

  for (const player of Object.values(room.players || {})) {
    if (player.seatTimer) clearTimeout(player.seatTimer);
    player.seatTimer = null;
  }

  emitWatchClosed(io, room);
  // Sockets still in the room's channels (seats, watchers) leave them and forget the room, so a
  // later room with the same code never reaches them and their next action is not misrouted.
  try {
    const adapterRooms = io.sockets.adapter.rooms;
    for (const channel of [roomId, watchRoomName(roomId)]) {
      for (const sid of adapterRooms.get(channel) || []) {
        const s = io.sockets.sockets.get(sid);
        if (!s) continue;
        if (s.data.roomId === roomId) { s.data.roomId = null; s.data.playerId = null; }
        if (s.data.watching === roomId) s.data.watching = null;
      }
    }
    io.in([roomId, watchRoomName(roomId)]).socketsLeave([roomId, watchRoomName(roomId)]);
  } catch (err) {
    console.warn('[room] Could not clear sockets of a closed room:', err.message);
  }
  delete rooms[roomId];
  scheduleSnapshot();
}

function generateRoomId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

// Fisher-Yates array shuffle for fair randomized turn order
function shuffleArray(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Remove a player from the turn order without skipping anyone's turn
function removeFromTurnOrder(room, playerId) {
  const idx = room.turnOrder.indexOf(playerId);
  if (idx === -1) return;
  room.turnOrder.splice(idx, 1);
  if (idx < room.currentTurnIndex) room.currentTurnIndex--;
  if (room.turnOrder.length) room.currentTurnIndex %= room.turnOrder.length;
  else room.currentTurnIndex = 0;
}

// Keep a short record of who left so their wins stay on the board and they can take a seat again
// under the same name. One entry per name, newest last, capped so a long session cannot grow it.
function rememberLeftPlayer(room, player) {
  room.leftPlayers = room.leftPlayers || {};
  const lower = player.name.toLowerCase();
  for (const [key, p] of Object.entries(room.leftPlayers)) {
    if (p.name.toLowerCase() === lower) delete room.leftPlayers[key];
  }
  room.leftPlayers[player.id] = { id: player.id, token: player.token, name: player.name, wins: player.wins || 0, leftAt: Date.now() };
  const keys = Object.keys(room.leftPlayers);
  while (keys.length > MAX_LEFT_PLAYERS) delete room.leftPlayers[keys.shift()];
}

// Whoever takes over the creator role when the creator's seat goes: the first connected player.
function pickCreator(room) {
  const next = connectedPlayers(room)[0] || Object.values(room.players)[0];
  return next ? next.id : null;
}

// Turn order for a new round. The seats keep last round's order (newcomers join at the end) and
// the first call moves one seat on each round, so no one (say, the last winner) always starts.
// The first round, or one after the history is gone, is shuffled.
function nextRoundOrder(room, playerIds) {
  const last = (room.gameHistory || [])[(room.gameHistory || []).length - 1];
  const prevSeats = last && Array.isArray(last.seats) ? last.seats : [];
  if (!last || !last.starterId || !prevSeats.length) return shuffleArray(playerIds);
  const seats = [...prevSeats, ...shuffleArray(playerIds.filter(id => !prevSeats.includes(id)))];
  const from = Math.max(0, seats.indexOf(last.starterId));
  const order = [];
  for (let k = 1; k <= seats.length; k++) {
    const id = seats[(from + k) % seats.length];
    if (playerIds.includes(id) && !order.includes(id)) order.push(id);
  }
  return order.length === playerIds.length ? order : shuffleArray(playerIds);
}

// Optimized personalized broadcast: prepares shared data once per room broadcast
function broadcastRoom(room) {
  if (!room || !room.players) return;

  const basePlayers = Object.values(room.players).map(p => ({
    id: p.id,
    name: p.name,
    ready: p.ready,
    nextReady: Boolean(p.nextReady),
    markedCells: Array.from(p.markedCells || []),
    bingoLines: Array.from(p.bingoLines || []),
    wins: p.wins || 0,
    connected: p.connected !== false,
    // Two or more timeouts in a row: the server is calling for this player (they get a shorter clock).
    autoPlaying: (p.autoStreak || 0) >= 2,
    awaySince: p.connected === false ? (p.awaySince || null) : null,
    seatExpiresAt: p.connected === false ? (p.seatExpiresAt || null) : null,
    // Pattern mode: how many of the pattern's cells are marked (a count only; the card stays hidden).
    patternHits: settingsOf(room).mode === 'pattern' && Array.isArray(p.board) && p.board.length === 5
      ? patternHits(p.board, p.markedCells || new Set(), settingsOf(room).pattern)
      : null,
    _rawBoard: p.board || []
  }));

  const baseData = {
    id: room.id,
    version: room.version || 0,
    creatorId: room.creatorId,
    status: room.status,
    // Players who left keep their name and wins on the scoreboard. Their seat token stays on the
    // server: anyone holding it could take the seat back.
    leftPlayers: Object.fromEntries(Object.entries(room.leftPlayers || {}).map(([key, p]) => [
      key,
      { id: p.id, name: p.name, wins: p.wins || 0, leftAt: p.leftAt || null }
    ])),
    currentTurnIndex: room.currentTurnIndex,
    calledNumbers: room.calledNumbers || [],
    calledHistory: room.calledHistory || [],
    turnOrder: room.turnOrder || [],
    gameHistory: room.gameHistory || [],
    currentGameIndex: room.currentGameIndex,
    turnDeadline: room.turnDeadline || null,
    // Length of the running turn clock, so the turn ring can show how much of it is left.
    turnTotalMs: room.turnDeadline ? (room.turnTotalMs || null) : null,
    turnSkippedFor: room.turnSkippedFor || null,
    // Speed mode: the number the server called for a player whose time ran out ({ id, name, number }).
    turnAutoFor: room.turnAutoFor || null,
    // When everyone else in the round is away: the time the one player left wins the round.
    forfeitAt: room.forfeitAt || null,
    // Game mode (gameModes.js) and how many people are watching (spectators.js).
    settings: settingsOf(room),
    // Room options (roomExtras.js): { visibility: 'private' | 'public', chat }.
    access: accessOf(room),
    watchers: watcherCount(room),
    // Server clock, so clients can measure how long the host has been away without trusting their own.
    serverNow: Date.now()
  };

  for (const p of Object.values(room.players)) {
    const targetSocket = p.socketId && io.sockets.sockets.get(p.socketId);
    if (!targetSocket) continue;
    const players = basePlayers.map(bp => ({
      id: bp.id,
      name: bp.name,
      ready: bp.ready,
      nextReady: bp.nextReady,
      board: bp.id === p.id ? bp._rawBoard : [],
      markedCells: bp.markedCells,
      // Opponents get a line count only: line ids would tell which rows and columns of a hidden card
      // are complete.
      bingoLines: bp.id === p.id ? bp.bingoLines : bp.bingoLines.map((_, i) => 'line-' + i),
      wins: bp.wins,
      autoPlaying: bp.autoPlaying,
      connected: bp.connected,
      awaySince: bp.awaySince,
      seatExpiresAt: bp.seatExpiresAt,
      patternHits: bp.patternHits
    }));
    targetSocket.emit('room:update', { ...baseData, players });
  }
  emitWatchView(io, room);
}

function checkBingo(board, markedSet) {
  if (!Array.isArray(board) || board.length !== 5 || !Array.isArray(board[0])) return [];
  const lines = [];

  // Rows
  for (let r = 0; r < 5; r++) {
    let complete = true;
    for (let c = 0; c < 5; c++) {
      const val = board[r][c];
      if (!markedSet.has(val)) {
        complete = false;
        break;
      }
    }
    if (complete) lines.push(`row-${r}`);
  }

  // Columns
  for (let c = 0; c < 5; c++) {
    let complete = true;
    for (let r = 0; r < 5; r++) {
      const val = board[r][c];
      if (!markedSet.has(val)) {
        complete = false;
        break;
      }
    }
    if (complete) lines.push(`col-${c}`);
  }

  // Diagonals
  let d1 = true, d2 = true;
  for (let i = 0; i < 5; i++) {
    if (!markedSet.has(board[i][i])) d1 = false;
    if (!markedSet.has(board[i][4 - i])) d2 = false;
  }
  if (d1) lines.push('diag-main');
  if (d2) lines.push('diag-anti');

  return lines;
}

function validateBoard(board) {
  if (!Array.isArray(board) || board.length !== 5) return 'Invalid board';
  const flat = board.flat();
  if (flat.length !== 25) return 'Invalid board size';
  const unique = new Set(flat);
  if (unique.size !== 25) return 'Duplicate numbers found';
  for (const n of flat) {
    if (!Number.isInteger(n) || n < 1 || n > 25) return 'Numbers must be 1-25';
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Seats, away players and the turn clock
// ---------------------------------------------------------------------------------------------

// How long an away player's seat is held depends on whether a round is running.
function armSeatTimer(room, player) {
  if (player.seatTimer) clearTimeout(player.seatTimer);
  player.seatTimer = null;
  if (player.connected !== false) {
    player.seatExpiresAt = null;
    return;
  }
  const limit = room.status === 'playing' ? AWAY_LIMIT_MS : SEAT_TIMEOUT_MS;
  player.seatExpiresAt = (player.awaySince || Date.now()) + limit;
  const delay = Math.max(0, player.seatExpiresAt - Date.now());
  player.seatTimer = setTimeout(() => {
    const current = rooms[room.id];
    if (!current) return;
    const p = current.players[player.id];
    if (!p || p.connected !== false) return;
    const awayMs = Date.now() - (p.awaySince || Date.now());
    logEvent('info', 'seat-released', `${p.name}'s seat in ${current.id} was released after ${Math.round(awayMs / 1000)} s away`, {
      roomId: current.id,
      playerName: p.name,
      awayMs,
      status: current.status
    });
    removeSeat(current, p.id, 'timeout');
  }, delay);
}

// When the player whose turn it is has dropped out, the turn passes after TURN_SKIP_MS so the table
// is not blocked, as long as someone is there to play.
//
// Every turn of a player who is here is on a clock: settings.turnSeconds in Speed mode, otherwise
// TURN_CLOCK_MS. When it runs out the server calls a random open number for them (applyCall with
// auto). After two timeouts in a row the player is auto-playing and their clock is AUTO_FAST_MS until
// they call by hand. Unrelated events (a chat, someone else reconnecting) do not restart the clock.
function armTurnTimer(room) {
  const speedMs = settingsOf(room).turnSeconds ? settingsOf(room).turnSeconds * 1000 : TURN_CLOCK_MS;
  const cur0 = room.status === 'playing' && room.turnOrder.length ? currentTurnPlayer(room) : null;
  const turnKey = cur0 ? `${room.currentGameIndex}|${room.calledNumbers.length}|${room.currentTurnIndex}|${cur0.id}|${cur0.connected !== false}` : null;
  if (speedMs && room.turnTimer && turnKey && room.turnKey === turnKey) {
    armForfeitTimer(room);
    return;
  }
  if (room.turnTimer) clearTimeout(room.turnTimer);
  room.turnTimer = null;
  room.turnDeadline = null;
  room.turnTotalMs = null;
  room.turnKey = null;
  armForfeitTimer(room);
  notifyTurn(room); // friends.js: "It's your turn" push when the player's app is hidden or away
  if (room.status !== 'playing' || room.turnOrder.length === 0) return;
  const current = currentTurnPlayer(room);
  if (!current) return;
  if (current.connected !== false && !speedMs) return;
  if (connectedPlayers(room).length === 0) return;

  const waitMs = current.connected === false
    ? TURN_SKIP_MS
    : ((current.autoStreak || 0) >= 2 ? Math.min(AUTO_FAST_MS, speedMs) : speedMs);
  room.turnDeadline = Date.now() + waitMs;
  room.turnTotalMs = waitMs;
  room.turnKey = turnKey;
  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    room.turnDeadline = null;
    room.turnKey = null;
    const cur = rooms[room.id];
    if (!cur || cur.status !== 'playing' || cur.turnOrder.length === 0) return;
    const p = currentTurnPlayer(cur);
    if (!p) return;
    if (p.connected !== false) {
      // Speed mode: time ran out for a player who is here; a random open number is called for them.
      const open = [];
      for (let n = 1; n <= 25; n++) if (!cur.calledNumbers.includes(n)) open.push(n);
      if (!open.length) return;
      const number = open[Math.floor(Math.random() * open.length)];
      p.autoStreak = (p.autoStreak || 0) + 1;
      cur.turnAutoFor = { id: p.id, name: p.name, number };
      logEvent('info', 'turn-auto-called', `${p.name} ran out of time in ${cur.id}; ${number} was called for them`, {
        roomId: cur.id,
        playerName: p.name,
        round: cur.currentGameIndex
      });
      applyCall(cur, p, number, { auto: true });
      cur.turnAutoFor = null;
      return;
    }
    cur.currentTurnIndex = (cur.currentTurnIndex + 1) % cur.turnOrder.length;
    cur.turnSkippedFor = { id: p.id, name: p.name };
    logEvent('info', 'turn-skipped', `${p.name}'s turn in ${cur.id} was skipped (away)`, {
      roomId: cur.id,
      playerName: p.name,
      round: cur.currentGameIndex
    });
    markChanged(cur);
    armTurnTimer(cur);
    broadcastRoom(cur);
    cur.turnSkippedFor = null;
  }, waitMs);
}

// The players still in the running round (in the turn order and still seated).
function roundPlayers(room) {
  return (room.turnOrder || []).map(id => room.players[id]).filter(Boolean);
}

// A round where every other player is away is won by the one player still there, once the last of
// the others has been away for FORFEIT_MS. Someone coming back cancels it. Re-armed with the turn
// clock, so every connection change and every leave passes through here.
function armForfeitTimer(room) {
  if (room.forfeitTimer) clearTimeout(room.forfeitTimer);
  room.forfeitTimer = null;
  room.forfeitAt = null;
  if (room.status !== 'playing') return;
  const inRound = roundPlayers(room);
  const here = inRound.filter(p => p.connected !== false);
  if (inRound.length < 2 || here.length !== 1) return;
  const away = inRound.filter(p => p.connected === false);
  const lastAway = Math.max(...away.map(p => p.awaySince || Date.now()));
  room.forfeitAt = Math.max(
    lastAway + FORFEIT_MS,
    room.restoredAt ? room.restoredAt + RESTORE_FORFEIT_GRACE_MS : 0
  );
  room.forfeitTimer = setTimeout(() => {
    room.forfeitTimer = null;
    room.forfeitAt = null;
    const cur = rooms[room.id];
    if (cur !== room || cur.status !== 'playing') return;
    const players = roundPlayers(cur);
    const stillHere = players.filter(p => p.connected !== false);
    if (players.length < 2 || stillHere.length !== 1) return;
    const gone = players.filter(p => p.connected === false);
    logEvent('info', 'round-forfeit', `${stillHere[0].name} won round ${cur.currentGameIndex} in ${cur.id}: ${gone.map(p => p.name).join(', ')} away`, {
      roomId: cur.id,
      round: cur.currentGameIndex,
      playerName: stillHere[0].name
    });
    finishRound(cur, [stillHere[0]], false, { reason: 'opponent-left', leftNames: gone.map(p => p.name) });
  }, Math.max(0, room.forfeitAt - Date.now()));
}

// How a round ended, sent with game:over and kept in the round history:
//   'bingo'         one player completed five lines
//   'draw'          two or more completed five lines on the same call (draw: true, no wins given)
//   'opponent-left' everyone else in the round left, or was away past FORFEIT_MS (leftNames says who)
//   'abandoned'     nobody in the round is left; no winner
function finishRound(room, winners, draw, { reason, leftNames } = {}) {
  draw = Boolean(draw);
  reason = reason || (draw ? 'draw' : 'bingo');
  // Who left during this round, unless the caller already named them.
  leftNames = Array.isArray(leftNames) && leftNames.length ? leftNames : (room.roundLeavers || []);
  room.roundLeavers = [];
  room.status = 'finished';
  if (!draw) winners.forEach(w => { w.wins = (w.wins || 0) + 1; });
  // gameModes.js: what the round was played for ("three lines") and 1-3 small awards.
  const goal = goalText(settingsOf(room));
  let awards = [];
  try { awards = computeAwards(room, winners, roundPlayers(room)); } catch (err) { console.warn('[room] Awards skipped:', err.message); }
  room.gameHistory.push({
    gameIndex: room.currentGameIndex,
    winners: winners.map(w => ({ name: w.name, id: w.id })),
    // Seat order and who called first, so the next round starts at the next seat.
    starterId: room.roundStarterId || null,
    seats: (room.roundSeats || []).slice(),
    ...(draw ? { draw: true, tied: winners.map(w => ({ name: w.name, id: w.id })) } : {}),
    reason,
    ...(reason === 'opponent-left' ? { leftNames } : {}),
    mode: settingsOf(room).mode,
    goal,
    awards
  });
  // Cap game history to 20 to prevent unbounded memory growth
  if (room.gameHistory.length > 20) room.gameHistory.shift();

  const durationMs = room.matchStartTime ? (Date.now() - room.matchStartTime) : null;
  const playerCount = room.roundPlayerCount || Object.keys(room.players).length;
  recordMultiplayerGameCompleted({ durationMs, playerCount });

  // Admin: round statistics, funnel step and event. Best-effort; none of it can stop the round ending.
  try {
    const calls = (room.calledNumbers || []).length;
    const winnerIds = new Set(winners.map(w => w.id));
    const winnerNames = winners.map(w => w.name);
    const loserLines = Object.values(room.players)
      .filter(p => !winnerIds.has(p.id) && Array.isArray(p.board) && p.board.length === 5)
      .map(p => (p.bingoLines ? p.bingoLines.size : 0));
    appendRoundStat({
      at: Date.now(),
      roomId: room.id,
      round: room.currentGameIndex,
      playerCount,
      calls,
      durationMs,
      draw: Boolean(draw),
      winnerName: draw ? null : (winnerNames[0] || null),
      loserMaxLines: loserLines.length ? Math.max(...loserLines) : null,
      avgTurnMs: calls && typeof durationMs === 'number' ? Math.round(durationMs / calls) : null
    });
    incrementFunnel('roundsFinished');
    logEvent('info', 'round-finished', `Round ${room.currentGameIndex} in ${room.id}: ${draw ? 'draw between ' + winnerNames.join(', ') : winnerNames.join(', ') + ' won'} after ${calls} calls`, {
      roomId: room.id,
      round: room.currentGameIndex,
      calls,
      durationMs,
      draw: Boolean(draw),
      winners: winnerNames,
      playerCount
    });
  } catch (err) {
    console.warn('[admin] Round stats skipped:', err.message);
  }
  // Weekly friends leaderboard and the invite reward (leaderboard.js); never throws.
  recordLeaderboardRound(room, winners, draw, reason);
  socialRecordBingo(room, winners, draw, reason); // recent players and head-to-head (social.js)

  armTurnTimer(room);
  // The round held every seat; from here on an away seat is held for the between-round time,
  // counted from when they dropped out.
  for (const p of Object.values(room.players)) {
    if (p.connected === false) armSeatTimer(room, p);
  }

  markChanged(room);
  broadcastRoom(room);
  io.to(room.id).to(watchRoomName(room.id)).emit('game:over', {
    roomId: room.id,
    // On a draw, winners lists the tied players (kept for older clients) and tied repeats them;
    // nobody's wins go up. Show "draw" whenever draw is true, never "X won".
    winners: winners.map(w => ({ name: w.name, id: w.id, wins: w.wins })),
    draw,
    tied: draw ? winners.map(w => ({ name: w.name, id: w.id })) : [],
    reason,
    leftNames,
    goal,
    awards,
    gameHistory: room.gameHistory
  });
}

// Move a finished room into the setup of the next round. Used by the host's Next round, by the
// all-ready auto start and by a ready player when the host has been away for a while.
function startNextRound(room, triggeredBy = 'host', byPlayer = null) {
  if (room.status !== 'finished') return false;
  touchRoomActivity(room);
  const finished = room.currentGameIndex;
  room.currentGameIndex++;
  incrementFunnel('replays');
  room.status = 'filling';
  room.calledNumbers = [];
  room.calledHistory = [];
  room.roundStats = freshRoundStats();
  room.currentTurnIndex = 0;
  room.turnOrder = [];
  room.roundPlayerCount = 0;
  room.matchStartTime = null;

  for (const p of Object.values(room.players)) {
    p.board = [];
    p.markedCells = new Set();
    p.bingoLines = new Set();
    p.ready = false;
    p.nextReady = false;
  }

  logEvent('info', 'round-replayed', `Round ${finished} in ${room.id} replayed (${triggeredBy}${byPlayer ? ' by ' + byPlayer.name : ''}), round ${room.currentGameIndex} is being set up`, {
    roomId: room.id,
    round: room.currentGameIndex,
    finishedRound: finished,
    trigger: triggeredBy,
    playerName: byPlayer ? byPlayer.name : undefined,
    playerCount: Object.keys(room.players).length
  });

  markChanged(room);
  armTurnTimer(room);
  io.to(room.id).to(watchRoomName(room.id)).emit('game:replaying', { roomId: room.id, gameIndex: room.currentGameIndex });
  broadcastRoom(room);
  return true;
}

// Between rounds, once every connected player (at least two) is ready, the next round starts on
// its own. Called whenever a ready flag or a connection changes in a finished room.
function startIfAllReady(room) {
  if (!room || room.status !== 'finished') return false;
  const seated = connectedPlayers(room);
  if (seated.length < 2 || !seated.every(p => p.nextReady)) return false;
  return startNextRound(room, 'all-ready');
}

// How long the host has been away, or 0 when the host is connected.
function hostAwayMs(room) {
  const host = room.players[room.creatorId];
  if (!host || host.connected !== false) return 0;
  return Date.now() - (host.awaySince || Date.now());
}

// A round with one player left in it ends in their favour. Only seats that are in this round's turn
// order count: someone sitting the round out does not keep it going. A seat that is merely away is
// still in the round; armForfeitTimer settles that case after FORFEIT_MS.
function checkSinglePlayerWin(room) {
  if (room.status !== 'playing') return;
  const inRound = roundPlayers(room);
  if (inRound.length === 1) {
    finishRound(room, [inRound[0]], false, { reason: 'opponent-left' });
  } else if (inRound.length === 0) {
    finishRound(room, [], false, { reason: 'abandoned' });
  }
}

function touchRoomActivity(room, savedBy = null) {
  if (!room) return;
  room.lastActivity = Date.now();
  if (room.deletionTimer) {
    clearTimeout(room.deletionTimer);
    room.deletionTimer = null;
    io.to(room.id).emit('room:inactivityCancelled', { roomId: room.id, savedBy });
  }
}

function startRoomDeletionCountdown(room, isSolo, totalPlayers) {
  if (!room || room.deletionTimer) return;
  const roomId = room.id;

  // Emit 10-second warning countdown to all players in the room
  io.to(roomId).emit('room:inactivityWarning', {
    roomId,
    countdown: 10,
    isSolo,
    totalPlayers
  });

  room.deletionTimer = setTimeout(() => {
    const currentRoom = rooms[roomId];
    if (!currentRoom) return;

    io.to(roomId).emit('room:deletedForInactivity', {
      roomId,
      message: 'Room was closed due to inactivity.'
    });
    cleanupRoom(roomId, 'inactivity');
  }, 10000); // 10 seconds countdown
}

// Inactivity thresholds:
// 90 seconds if player is alone, 120 seconds if all players in multiplayer room are idle
const SOLO_INACTIVITY_MS = 90 * 1000;
const MULTI_INACTIVITY_MS = 120 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of Object.entries(rooms)) {
    // Seats are only ever emptied by the per-player timers; a room goes when its last seat does.
    if (Object.keys(room.players).length === 0) {
      cleanupRoom(roomId);
      continue;
    }

    if (!room.deletionTimer) {
      const idleTime = now - (room.lastActivity || now);
      const seats = Object.keys(room.players).length;
      const isSolo = seats === 1;
      const threshold = isSolo ? SOLO_INACTIVITY_MS : MULTI_INACTIVITY_MS;

      if (idleTime >= threshold) {
        startRoomDeletionCountdown(room, isSolo, connectedPlayers(room).length);
      }
    }
  }
}, 5000);

// Take a seat out of the room (explicit leave or a timer) and settle what follows: creator handover,
// a round that is left with one player, an empty room. Returns false if the room is gone.
function removeSeat(room, playerId, reason = 'left') {
  const player = room.players[playerId];
  if (!player) return Boolean(rooms[room.id]);
  if (player.seatTimer) clearTimeout(player.seatTimer);
  player.seatTimer = null;

  logEvent('info', 'room-left', `${player.name} left ${room.id} (${reason})`, {
    roomId: room.id,
    playerName: player.name,
    reason,
    status: room.status
  });
  // A player who leaves a running round is named in its result ("X won, Y left").
  if (room.status === 'playing' && room.turnOrder.includes(playerId)) {
    room.roundLeavers = [...(room.roundLeavers || []), player.name];
  }
  // Admin funnel: where people quit (counts only).
  if (room.status !== 'finished') khelo.countQuit('bingo', room.status === 'playing' ? 'mid' : Object.keys(room.players).length > 1 ? 'setup' : 'lobby');
  rememberLeftPlayer(room, player);
  noteRosterLeave(room, player);
  delete room.players[playerId];
  removeFromTurnOrder(room, playerId);

  if (Object.keys(room.players).length === 0) {
    cleanupRoom(room.id);
    return false;
  }

  if (room.creatorId === playerId) room.creatorId = pickCreator(room);
  if (Object.keys(room.players).length === 1) touchRoomActivity(room);

  markChanged(room);
  io.to(room.id).emit('player:left', { roomId: room.id, name: player.name, reason });
  // With one player left in the round it ends now in their favour; with two or more it goes on
  // without the leaver (they are out of the turn order and no longer counted for ready checks).
  checkSinglePlayerWin(room);
  armTurnTimer(room);
  broadcastRoom(room);
  startIfAllReady(room);
  return true;
}

function attachSocket(socket, room, player) {
  // A seat taken any other way ends a quick-match search (matchmaking.js); no-op when not queued,
  // including quick match's own seating, which takes the group off the queue first.
  dequeue(socket.id);
  player.socketId = socket.id;
  player.connected = true;
  player.awaySince = null;
  armSeatTimer(room, player);
  // A watcher who takes a seat stops watching (spectators.js).
  const watched = stopWatching(socket, rooms);
  if (watched && watched !== room) broadcastRoom(watched);
  socket.join(room.id);
  socket.data.roomId = room.id;
  socket.data.playerId = player.id;
  socket.data.name = player.name;
  player.deviceId = socket.data.deviceId || socket.data.joinDeviceId || player.deviceId || null;
  noteSeat(socket, room, player);
  noteRosterSeat(room, player); // roomExtras.js: who to invite to a rematch
}

function seatReply(room, player) {
  return { success: true, roomId: room.id, playerId: player.id, token: player.token, status: room.status };
}

// Put a returning player back in their seat on a new connection. A seat that is still in the room
// is restored exactly (card, marks, lines, turn slot). A seat that was given up comes back fresh
// with the wins restored; it keeps its credentials only when the rejoin proved them (fresh is
// set when someone took the seat over by name alone).
function seatReturningPlayer(socket, room, { player, wasLeft, fresh }, cb) {
  if (wasLeft) {
    delete room.leftPlayers[player.id];
    player = makePlayer(player.name, {
      id: fresh ? null : player.id,
      token: fresh ? null : player.token,
      wins: player.wins,
      socketId: socket.id
    });
    room.players[player.id] = player;
  }

  attachSocket(socket, room, player);
  markChanged(room);
  touchRoomActivity(room);
  armTurnTimer(room);

  cb(seatReply(room, player));
  broadcastRoom(room);
  startIfAllReady(room);
}

// A socket belongs to one room at a time. Before it creates or joins another, its current seat is
// given up exactly as if it had pressed Leave. `keep` names a room this call must never leave: the
// one the socket is about to join, so opening your own invite link cannot empty and close it.
//
// A host who leaves hands the room to the next connected player (removeSeat picks them); the room
// only closes when its last seat goes.
function leaveRoom(socket, { keep = null } = {}) {
  const { roomId, playerId } = socket.data;
  if (keep && roomId === keep) return;
  const room = roomId && rooms[roomId];
  socket.data.roomId = null;
  socket.data.playerId = null;
  if (!room) return;

  socket.leave(roomId);
  const player = room.players[playerId];
  // A seat that moved to another connection is not this socket's to give up.
  if (!player || player.socketId !== socket.id) return;

  removeSeat(room, playerId, 'left');
}

// A room code no live room uses.
function freshRoomId() {
  let roomId = generateRoomId().toUpperCase();
  let attempts = 0;
  while (rooms[roomId] && attempts < 20) {
    roomId = generateRoomId().toUpperCase();
    attempts++;
  }
  return roomId;
}

// A new room in setup with `creator` as host; more players are added by the caller.
function newRoomRecord(roomId, creator) {
  return {
    id: roomId,
    version: 0,
    creatorId: creator.id,
    players: { [creator.id]: creator },
    status: 'filling',
    currentTurnIndex: 0,
    calledNumbers: [],
    calledHistory: [], // [{number, calledById}]
    turnOrder: [],
    gameHistory: [],
    leftPlayers: {},
    currentGameIndex: 1,
    roundPlayerCount: 0,
    matchStartTime: null,
    createdAt: Date.now(),
    lastActivity: Date.now(),
    deletionTimer: null,
    turnTimer: null,
    turnDeadline: null,
    turnSkippedFor: null
  };
}

// A number is called: by the player whose turn it is (game:callNumber), or by the server for them
// when a Speed turn runs out (auto). Marks every card, finishes the round when someone meets the
// room's goal (gameModes.js hasWon; Classic: five lines), otherwise passes the turn.
function applyCall(room, player, number, { auto = false } = {}) {
  if (!auto) player.autoStreak = 0;
  room.calledNumbers.push(number);
  room.calledHistory.push({ number, calledById: player.id });
  const settings = settingsOf(room);

  // Mark number for all players and check bingo
  const winners = [];
  const gains = [];
  for (const p of Object.values(room.players)) {
    if (!Array.isArray(p.board) || p.board.length !== 5) continue;
    const flat = p.board.flat();
    if (flat.includes(number)) {
      p.markedCells.add(number);
    }

    const before = p.bingoLines.size;
    const newLines = checkBingo(p.board, p.markedCells);
    newLines.forEach(l => p.bingoLines.add(l));
    gains.push({ player: p, gained: p.bingoLines.size - before });

    if (hasWon(p, settings)) {
      winners.push(p);
    }
  }
  try { noteCall(room, player, gains, room.calledNumbers.length); } catch {}

  if (winners.length > 0) {
    // Two or more players reaching the goal on the same call is a draw: no wins awarded
    finishRound(room, winners, winners.length > 1);
    return;
  }

  // Next turn
  room.currentTurnIndex = (room.currentTurnIndex + 1) % room.turnOrder.length;
  markChanged(room);
  armTurnTimer(room);
  broadcastRoom(room);
  io.to(room.id).to(watchRoomName(room.id)).emit('game:numberCalled', {
    roomId: room.id,
    number,
    calledBy: player.name,
    nextTurn: room.turnOrder[room.currentTurnIndex],
    ...(auto ? { auto: true } : {})
  });
}

// Quick match (matchmaking.js): seat a group of waiting players in one new room, the first as host.
// Returns [{ socket, reply }] with the same reply a room:join gets, plus the seated name.
// A new room with this socket as host, in the given game mode (roomExtras.js rematch). The same
// steps as room:create after its checks.
function openRoomFor(socket, name, settings) {
  name = normalizeName(name);
  if (!name) return { error: 'Enter a name first.' };
  leaveRoom(socket);
  const roomId = freshRoomId();
  const player = makePlayer(name, { socketId: socket.id });
  const room = newRoomRecord(roomId, player);
  room.settings = normalizeSettings(settings);
  rooms[roomId] = room;
  attachSocket(socket, room, player);
  markChanged(room);
  recordMultiplayerRoomCreated();
  incrementFunnel('roomsCreated');
  logEvent('info', 'room-created', `${name} made rematch room ${roomId}`, { roomId, playerName: name, rematch: true });
  return { room, player };
}

function createMatchRoom(entries) {
  const roomId = freshRoomId();
  let room = null;
  const seats = [];
  for (const { socket, name } of entries) {
    leaveRoom(socket);
    const player = makePlayer(name, { socketId: socket.id });
    if (!room) {
      room = newRoomRecord(roomId, player);
      room.quickMatch = true;
      rooms[roomId] = room;
    } else {
      room.players[player.id] = player;
    }
    attachSocket(socket, room, player);
    seats.push({ socket, reply: { ...seatReply(room, player), name } });
  }
  markChanged(room);
  touchRoomActivity(room);
  // matchmaking.js sends match:found right after this returns; the first room:update follows it,
  // so the client already knows the room is its own when the frame arrives (GameContext).
  setImmediate(() => { if (rooms[roomId] === room) broadcastRoom(room); });
  recordMultiplayerRoomCreated();
  incrementFunnel('roomsCreated');
  logEvent('info', 'room-created', `Quick match room ${roomId} for ${entries.map(e => e.name).join(', ')}`, { roomId, quickMatch: true });
  return seats;
}

// Room chat limits. Reactions are a fixed set of emoji; the client shows the same list.
const CHAT_MAX_LENGTH = 140;
const CHAT_WINDOW_MS = 5000;
const CHAT_MAX_PER_WINDOW = 5;
// Emoji are allowed in chat only. Lengths count characters (code points), not UTF-16 units.
const CHAT_REACTIONS = new Set(['👍', '😂', '😮', '🔥', '👏', '😢']);

// ---------------------------------------------------------------------------------------------
// Socket handlers
// ---------------------------------------------------------------------------------------------
io.on('connection', (socket) => {
  // Every handler gets a plain-object payload and a callable cb, waits for the rooms to be
  // restored, and a thrown error becomes an error reply instead of a crashed handler.
  const on = (event, handler) => {
    socket.on(event, (payload, cb) => {
      if (typeof payload === 'function') { cb = payload; payload = {}; }
      if (!payload || typeof payload !== 'object') payload = {};
      const reply = typeof cb === 'function' ? cb : () => {};
      roomsReady.then(() => handler(payload, reply)).catch((err) => {
        console.error(`[room] ${event} failed:`, err);
        reply({ success: false, error: 'Something went wrong on the server. Try again.' });
      });
    });
  };

  // The room and seat this connection holds. A seat that has moved to a newer connection of the
  // same player no longer answers to this one.
  const mySeat = () => {
    const room = socket.data.roomId ? rooms[socket.data.roomId] : null;
    if (!room) return { room: null, player: null };
    const player = room.players[socket.data.playerId] || null;
    if (player && player.socketId !== socket.id) return { room, player: null, elsewhere: true };
    return { room, player };
  };

  // Create room
  on('room:create', ({ name, settings, deviceId }, cb) => {
    name = normalizeName(name); // names.js: no control characters, 20 characters, masked
    if (!name) return cb(rejected('room:create', null, 'Enter a name first.'));
    if (cleanDeviceId(deviceId)) socket.data.joinDeviceId = deviceId;
    leaveRoom(socket);

    const roomId = freshRoomId();
    const player = makePlayer(name, { socketId: socket.id });
    const room = newRoomRecord(roomId, player);
    room.settings = normalizeSettings(settings); // gameModes.js; missing or unknown is Classic
    rooms[roomId] = room;
    attachSocket(socket, room, player);
    markChanged(room);

    cb(seatReply(room, player));
    broadcastRoom(room);
    recordMultiplayerRoomCreated();
    incrementFunnel('roomsCreated');
    logEvent('info', 'room-created', `${name} created room ${roomId}`, { roomId, playerName: name });
  });

  // Join room
  on('room:join', ({ name, roomId, deviceId }, cb) => {
    name = normalizeName(name); // names.js: no control characters, 20 characters, masked
    roomId = String(roomId || '').trim().toUpperCase();
    if (!name) return cb(rejected('room:join', null, 'Enter a name first.'));
    const room = rooms[roomId];
    if (!room) return cb(rejected('room:join', null, 'Room not found'));
    const lower = name.toLowerCase();
    if (cleanDeviceId(deviceId)) socket.data.joinDeviceId = deviceId;
    // Removed by the admin (moderation.js): not under this name, nor from this install.
    if (isRemovedFrom(room, { name, deviceId: socket.data.deviceId || socket.data.joinDeviceId })) {
      // Kicked by the host (roomExtras.js) or removed by the admin: one list, the reason picks the message.
      const kicked = removalKind(room, { name, deviceId: socket.data.deviceId || socket.data.joinDeviceId }) === 'host';
      return cb({ ...rejected('room:join', room, kicked ? KICKED_MESSAGE : REMOVED_MESSAGE), removed: true, kicked });
    }

    // This connection already has a seat here (the host opening their own invite link, a double
    // tap): that seat is the answer. Nothing is given up, so the room cannot empty and close.
    const own = socket.data.roomId === roomId ? room.players[socket.data.playerId] : null;
    if (own && own.socketId === socket.id) {
      touchRoomActivity(room);
      cb(seatReply(room, own));
      broadcastRoom(room);
      return;
    }

    const seated = Object.values(room.players).find(p => p.name.toLowerCase() === lower);
    if (seated) {
      if (seated.connected !== false) return cb(rejected('room:join', room, 'Name already taken in this room'));
      if (room.status === 'playing') {
        return cb(rejected('room:join', room, 'A player with that name is in this round and may come back. Pick another name, or wait for the round to end.'));
      }
      // Between rounds or during setup, the away seat with this name is taken over: same wins, new
      // credentials (the old device's token stops working). It is replaced in place rather than
      // removed, so a room whose only seat is that away player is not closed. A name alone proves
      // nothing, so the host role does not come with it: it passes to another player who is here,
      // and only goes to the newcomer when nobody else is connected.
      leaveRoom(socket, { keep: roomId });
      if (seated.seatTimer) clearTimeout(seated.seatTimer);
      seated.seatTimer = null;
      const player = makePlayer(seated.name, { wins: seated.wins, socketId: socket.id });
      delete room.players[seated.id];
      removeFromTurnOrder(room, seated.id);
      room.players[player.id] = player;
      if (room.creatorId === seated.id) {
        const otherHere = connectedPlayers(room).find(p => p.id !== player.id);
        room.creatorId = otherHere ? otherHere.id : player.id;
      }
      attachSocket(socket, room, player);
      markChanged(room);
      touchRoomActivity(room);
      incrementFunnel('roomsJoined');
      logEvent('info', 'room-joined', `${name} took back their away seat in ${roomId}`, { roomId, playerName: name, returning: true });
      cb(seatReply(room, player));
      broadcastRoom(room);
      startIfAllReady(room);
      return;
    }

    if (room.status === 'playing') {
      // canWatch: the client offers to watch the round instead (spectators.js room:watch).
      return cb({ ...rejected('room:join', room, 'A round is in progress in that room. You can watch it and join once it ends.'), canWatch: true });
    }
    if (Object.keys(room.players).length >= MAX_PLAYERS) {
      return cb(rejected('room:join', room, `Room is full (max ${MAX_PLAYERS} players)`));
    }

    // Someone who left this room earlier gets their wins back under the same name, during setup or
    // between rounds.
    const left = Object.values(room.leftPlayers || {}).find(p => p.name.toLowerCase() === lower);
    if (left) {
      leaveRoom(socket, { keep: roomId });
      incrementFunnel('roomsJoined');
      logEvent('info', 'room-joined', `${name} joined ${roomId} again`, { roomId, playerName: name, returning: true });
      return seatReturningPlayer(socket, room, { player: left, wasLeft: true, fresh: true }, cb);
    }

    // A newcomer may take a seat during setup ('filling') or between rounds ('finished'); between
    // rounds they wait for the next round like everyone else.
    leaveRoom(socket, { keep: roomId });
    const player = makePlayer(name, { socketId: socket.id });
    room.players[player.id] = player;
    attachSocket(socket, room, player);
    notifyRoomWaiting(room, player); // friends.js: the others who are away hear the room is waiting
    markChanged(room);
    touchRoomActivity(room);
    incrementFunnel('roomsJoined');
    logEvent('info', 'room-joined', `${name} joined ${roomId}`, { roomId, playerName: name, playerCount: Object.keys(room.players).length });

    cb(seatReply(room, player));
    broadcastRoom(room);
  });

  // Auto-rejoin with the saved seat credentials. There is no fallback by name: a seat that is still
  // in the room belongs to whoever holds its token.
  on('room:rejoin', ({ roomId, playerId, token }, cb) => {
    roomId = String(roomId || '').trim().toUpperCase();
    const room = rooms[roomId];
    if (!room) {
      logEvent('warn', 'rejoin-failed', `Rejoin to ${roomId || '?'} failed: room not found`, { roomId: roomId || undefined, reason: 'room-not-found' });
      return cb(rejected('room:rejoin', null, 'Room not found', false));
    }
    if (!playerId || !token) {
      logEvent('warn', 'rejoin-failed', `Rejoin to ${roomId} failed: missing credentials`, { roomId, reason: 'missing-credentials' });
      return cb(rejected('room:rejoin', room, 'Player not found in room', false));
    }

    let seat = null;
    const player = room.players[playerId];
    if (player && player.token === token) seat = { player, wasLeft: false };
    const left = room.leftPlayers?.[playerId];
    if (!seat && left && left.token === token) seat = { player: left, wasLeft: true };
    if (!seat) {
      logEvent('warn', 'rejoin-failed', `Rejoin to ${roomId} failed: seat not found or token mismatch`, { roomId, reason: 'seat-not-found' });
      return cb(rejected('room:rejoin', room, 'Player not found in room', false));
    }

    // A seat that was given up comes back only if there is still room at the table.
    if (seat.wasLeft && Object.keys(room.players).length >= MAX_PLAYERS) {
      return cb(rejected('room:rejoin', room, `Room is full (max ${MAX_PLAYERS} players)`));
    }

    leaveRoom(socket, { keep: roomId });
    logEvent('info', 'rejoin-ok', `${seat.player.name} rejoined ${roomId}${seat.wasLeft ? ' (seat restored)' : ''}`, {
      roomId,
      playerName: seat.player.name,
      wasLeft: seat.wasLeft,
      status: room.status
    });
    seatReturningPlayer(socket, room, seat, cb);
  });

  // Player submits board
  on('board:submit', ({ board }, cb) => {
    const { room, player, elsewhere } = mySeat();
    if (!room) return cb(rejected('board:submit', null, 'Room not found'));
    if (elsewhere) return cb(rejected('board:submit', room, 'Your seat is open in another tab.'));
    if (!player) return cb(rejected('board:submit', room, 'Player not found'));

    if (room.status === 'playing') return cb(rejected('board:submit', room, 'The round has already started.'));
    if (room.status === 'finished') return cb(rejected('board:submit', room, 'The round is over. The host can start the next one.'));

    const problem = validateBoard(board);
    if (problem) return cb(rejected('board:submit', room, problem));

    touchRoomActivity(room);
    // The same card sent twice (a retry after a blip) is already in place.
    if (player.ready && sameBoard(player.board, board)) return cb({ success: true });

    player.board = board;
    player.ready = true;
    player.markedCells = new Set();
    player.bingoLines = new Set();
    incrementFunnel('cardsSubmitted');

    markChanged(room);
    cb({ success: true });
    broadcastRoom(room);
  });

  // Start game (creator only)
  on('game:start', (_, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb(rejected('game:start', null, 'Room not found'));
    if (!player || room.creatorId !== player.id) return cb(rejected('game:start', room, 'Only creator can start'));
    // A retried start finds the round already running.
    if (room.status === 'playing') return cb({ success: true });
    if (room.status === 'finished') return cb(rejected('game:start', room, 'The round is over. Use Next round to play again.'));

    touchRoomActivity(room);
    const seated = connectedPlayers(room);
    const ready = seated.filter(p => p.ready);
    if (ready.length < 2) return cb(rejected('game:start', room, 'Need at least 2 players'));
    if (!seated.every(p => p.ready)) return cb(rejected('game:start', room, 'All players must be ready'));

    // A player who is away when the round starts sits this one out; their card is not in play.
    for (const p of Object.values(room.players)) {
      if (p.connected === false) {
        p.board = [];
        p.ready = false;
      }
      p.markedCells = new Set();
      p.bingoLines = new Set();
      p.nextReady = false;
      p.autoStreak = 0;
    }

    room.status = 'playing';
    const playerIds = ready.map(p => p.id);
    room.turnOrder = nextRoundOrder(room, playerIds);
    room.roundStarterId = room.turnOrder[0];
    room.roundSeats = room.turnOrder.slice();

    room.currentTurnIndex = 0;
    room.calledNumbers = [];
    room.calledHistory = [];
    room.roundStats = freshRoundStats(); // gameModes.js awards
    room.matchStartTime = Date.now();
    room.roundPlayerCount = playerIds.length;
    incrementFunnel('roundsStarted');
    logEvent('info', 'round-started', `Round ${room.currentGameIndex} in ${room.id} started with ${ready.map(p => p.name).join(', ')}`, {
      roomId: room.id,
      round: room.currentGameIndex,
      players: ready.map(p => p.name),
      playerCount: playerIds.length
    });

    markChanged(room);
    armTurnTimer(room);
    cb({ success: true });
    broadcastRoom(room);
    io.to(room.id).to(watchRoomName(room.id)).emit('game:started', { roomId: room.id, currentTurn: room.turnOrder[0] });
  });

  // Call a number (current turn player)
  on('game:callNumber', ({ number }, cb) => {
    const { room, player, elsewhere } = mySeat();
    if (!room) return cb(rejected('game:callNumber', null, 'Room not found'));
    if (elsewhere) return cb(rejected('game:callNumber', room, 'Your seat is open in another tab.'));
    if (!player) return cb(rejected('game:callNumber', room, 'Player not found'));
    if (room.status === 'finished') return cb(rejected('game:callNumber', room, 'The round is over.'));
    if (room.status !== 'playing') return cb(rejected('game:callNumber', room, 'Game not in progress'));

    number = Number(number);
    if (!Number.isInteger(number) || number < 1 || number > 25) return cb(rejected('game:callNumber', room, 'Invalid number'));

    touchRoomActivity(room);
    if (room.calledNumbers.includes(number)) {
      // The same player calling the same number again is a retry of a call that already went through.
      const entry = room.calledHistory.find(h => h.number === number);
      if (entry && entry.calledById === player.id) return cb({ success: true });
      return cb(rejected('game:callNumber', room, 'Number already called'));
    }
    const turnPlayer = currentTurnPlayer(room);
    if (!turnPlayer || turnPlayer.id !== player.id) return cb(rejected('game:callNumber', room, 'Not your turn'));

    applyCall(room, player, number);
    cb({ success: true });
  });

  // Replay game. The host may start the next round at any time once a round is finished. When the
  // host has been away for HOST_AWAY_START_MS, any player who is marked ready may start instead.
  // The client sends the round it is finishing so a second tap for the same round, or a tap that
  // arrives after the room already moved on, changes nothing.
  on('game:replay', ({ gameIndex }, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb(rejected('game:replay', null, 'Room not found'));
    if (!player) return cb(rejected('game:replay', room, 'Player not found'));
    const isHost = room.creatorId === player.id;
    if (!isHost) {
      if (room.status !== 'finished') return cb(rejected('game:replay', room, 'Only creator can replay'));
      const away = hostAwayMs(room);
      if (away === 0) return cb(rejected('game:replay', room, 'Only the host can start the next round while they are here.'));
      if (away < HOST_AWAY_START_MS) return cb(rejected('game:replay', room, 'The host may still come back. Try again in a moment.'));
      if (!player.nextReady) return cb(rejected('game:replay', room, 'Mark yourself ready first.'));
    }
    if (room.status === 'filling') return cb({ success: true });
    if (room.status === 'playing') return cb(rejected('game:replay', room, 'A round is in progress.'));
    const finishing = Number(gameIndex);
    if (Number.isInteger(finishing) && finishing !== room.currentGameIndex) return cb({ success: true });

    if (!isHost) {
      logEvent('info', 'host-away-start', `${player.name} started the next round in ${room.id} while the host was away`, {
        roomId: room.id,
        playerName: player.name,
        hostAwayMs: hostAwayMs(room),
        round: room.currentGameIndex
      });
    }
    cb({ success: true });
    startNextRound(room, isHost ? 'host' : 'host-away', player);
  });

  // Ready for the next round (anyone, between rounds). Once every connected player is ready the
  // next round starts without the host pressing Next round.
  on('game:ready', ({ ready }, cb) => {
    const { room, player, elsewhere } = mySeat();
    if (!room) return cb(rejected('game:ready', null, 'Room not found'));
    if (elsewhere) return cb(rejected('game:ready', room, 'Your seat is open in another tab.'));
    if (!player) return cb(rejected('game:ready', room, 'Player not found'));
    if (room.status === 'playing') return cb(rejected('game:ready', room, 'A round is in progress.'));
    if (room.status === 'filling') return cb(rejected('game:ready', room, 'The next round is already being set up.', false));

    const next = Boolean(ready);
    touchRoomActivity(room);
    if (player.nextReady !== next) {
      player.nextReady = next;
      markChanged(room);
    }
    cb({ success: true, ready: next });
    broadcastRoom(room);
    startIfAllReady(room);
  });

  // Game mode (gameModes.js): the host may change it while cards are being filled.
  on('room:settings', ({ settings }, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb(rejected('room:settings', null, 'Room not found'));
    if (!player || room.creatorId !== player.id) return cb(rejected('room:settings', room, 'Only the host can change the game mode.'));
    if (room.status !== 'filling') return cb(rejected('room:settings', room, 'The game mode can only change before the round starts.'));
    room.settings = normalizeSettings(settings);
    touchRoomActivity(room);
    markChanged(room);
    cb({ success: true, settings: room.settings });
    broadcastRoom(room);
  });

  // Watching a running round (spectators.js).
  registerSpectators(io, socket, { rooms, roomsReady, onChange: broadcastRoom });

  // Room options, open rooms list, kick before a round, rematch (roomExtras.js).
  registerRoomExtras(io, socket, {
    rooms, roomsReady, mySeat, removeSeat, broadcastRoom, markChanged, touchRoomActivity,
    openRoomFor, seatReply, maxPlayers: MAX_PLAYERS, rejected
  });

  // Transfer Creator
  on('room:transferCreator', ({ targetId }, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb(rejected('room:transferCreator', null, 'Room not found'));
    if (!player || room.creatorId !== player.id) return cb(rejected('room:transferCreator', room, 'Only creator can transfer privilege'));
    // Own seats only: "constructor" and friends are not players.
    const target = typeof targetId === 'string' && Object.hasOwn(room.players, targetId) ? room.players[targetId] : null;
    if (!target) return cb(rejected('room:transferCreator', room, 'Target player not found'));
    if (target.connected === false) return cb(rejected('room:transferCreator', room, `${target.name} is not connected right now.`));
    if (room.creatorId === targetId) return cb({ success: true });

    touchRoomActivity(room);
    room.creatorId = targetId;
    markChanged(room);
    cb({ success: true });
    broadcastRoom(room);
  });

  // Room chat: a short text, a preset phrase or a reaction chip. Sent to everyone in the room, or
  // with `to` set to a seat id, only to that player and the sender. Every refusal answers with a
  // reason.
  on('chat:send', ({ kind, text, to }, cb) => {
    const { room, player, elsewhere } = mySeat();
    if (!room) return cb({ success: false, error: 'Room not found' });
    if (elsewhere) return cb({ success: false, error: 'Your seat is open in another tab.' });
    if (!player) return cb({ success: false, error: 'Player not found' });

    kind = kind === 'reaction' ? 'reaction' : 'text';
    const clean = String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return cb({ success: false, error: 'Type a message first.' });
    if (kind === 'reaction' && !CHAT_REACTIONS.has(clean)) return cb({ success: false, error: 'Unknown reaction.' });
    if (Array.from(clean).length > CHAT_MAX_LENGTH) return cb({ success: false, error: `Keep messages to ${CHAT_MAX_LENGTH} characters.` });
    if (isChatMuted(room, player)) return cb({ success: false, error: 'The admin muted your chat in this room.' });
    if (trustChatMuted(socket.data.deviceId)) return cb({ success: false, error: 'Your chat is paused for now.' }); // trust.js
    // The host's chat switch (roomExtras.js) covers reactions too.
    if (!chatAllowed(room)) return cb({ success: false, error: 'The host turned chat off in this room.', chatOff: true });
    const shown = kind === 'text' ? maskAbuse(clean).text : clean; // see moderation.js

    let recipient = null;
    if (to !== undefined && to !== null && to !== '' && to !== 'all') {
      recipient = typeof to === 'string' && Object.prototype.hasOwnProperty.call(room.players, to) ? room.players[to] : null;
      if (!recipient) return cb({ success: false, error: 'That player is not in this room.' });
      if (recipient.id === player.id) return cb({ success: false, error: 'Pick another player.' });
      if (recipient.isBot) return cb({ success: false, error: 'The bot cannot read messages.' });
      if (recipient.connected === false || !recipient.socketId) return cb({ success: false, error: `${recipient.name} is away right now.` });
    }

    // Messages and reactions share one limit per seat.
    const now = Date.now();
    const recent = (player.chatTimes || []).filter(t => now - t < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_MAX_PER_WINDOW) {
      player.chatTimes = recent;
      return cb({ success: false, error: 'Slow down a little before the next message.' });
    }
    recent.push(now);
    player.chatTimes = recent;

    touchRoomActivity(room);
    const message = {
      id: newId(6),
      roomId: room.id,
      fromId: player.id,
      fromName: player.name,
      kind,
      text: shown,
      to: recipient ? recipient.id : null,
      toName: recipient ? recipient.name : null,
      at: now
    };

    if (recipient) {
      socket.emit('chat:message', message);
      const target = io.sockets.sockets.get(recipient.socketId);
      // A player who blocked the sender never sees it (trust.js); the sender is not told.
      if (target && !isBlockedBy(target.data?.deviceId, socket.data.deviceId)) target.emit('chat:message', message);
    } else {
      // Public messages and reactions also reach watchers (read-only); private ones never do.
      io.to(room.id).to(watchRoomName(room.id)).except(hiddenSocketIds(socket.data.deviceId)).emit('chat:message', message);
    }
    if (kind === 'text') noteChatLine('bingo', room.id, socket.data.deviceId, player.name, clean); // report evidence
    cb({ success: true, id: message.id });
  });

  // Leave room explicitly
  on('room:leave', (payload, cb) => {
    // { roomId } (optional): give up the seat only if it is in that room. The client uses it to
    // hand back a quick-match seat it did not want without touching a seat taken since.
    const only = typeof payload?.roomId === 'string' ? payload.roomId.trim().toUpperCase() : null;
    if (only && socket.data.roomId !== only) return cb({ success: true, left: false });
    leaveRoom(socket);
    cb({ success: true });
  });

  // Player activity heartbeat from client
  on('room:activity', () => {
    const { room } = mySeat();
    if (!room) return;
    if (!room.deletionTimer) {
      room.lastActivity = Date.now();
    }
  });

  // Player clicked "Do Not Delete" button in inactivity countdown modal
  on('room:keepAlive', () => {
    const { room, player } = mySeat();
    if (!room) return;
    touchRoomActivity(room, player?.name || socket.data.name || 'A player');
  });

  // The creator chose to close the room now from the inactivity modal; everyone is told.
  on('room:deleteNow', (_, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb({ success: true });
    if (!player || room.creatorId !== player.id) return cb(rejected('room:deleteNow', room, 'Only the host can close the room.'));
    io.to(room.id).emit('room:deletedForInactivity', {
      roomId: room.id,
      message: 'The host closed the room.'
    });
    cleanupRoom(room.id, 'creator-left');
    cb({ success: true });
  });

  socket.on('disconnect', () => {
    const { roomId, playerId } = socket.data;
    const room = roomId && rooms[roomId];
    if (!room) return;
    const player = room.players[playerId];
    // The seat may already be on a newer connection of the same player.
    if (!player || player.socketId !== socket.id) return;

    player.socketId = null;
    player.connected = false;
    player.awaySince = Date.now();
    armSeatTimer(room, player);
    armTurnTimer(room);
    logEvent('info', 'player-away', `${player.name} dropped out of ${room.id}`, {
      roomId: room.id,
      playerName: player.name,
      status: room.status
    });

    markChanged(room);
    broadcastRoom(room);
    startIfAllReady(room);
  });
});

// SIGTERM (Render deploy) and SIGINT: refuse new sockets, tell clients the server is restarting
// (they reconnect by themselves, to the new instance), write the last snapshots so a restart loses
// nothing, close every socket and the bot workers, exit (runtime.js; at most KHELO_SHUTDOWN_GRACE_MS).
installGracefulShutdown({
  io,
  httpServer,
  guard: connectionGuard,
  flush: () => {
    try { khelo.flushStats(); } catch {}
    try { runnerBoard.flush(); } catch {}
    try { flushSocial(); } catch {}
    flushRoomsNow();
    flushStoreNow();
  },
  closers: [() => khelo.close()]
});

// Load balancer health check: 503 while draining for a restart, so no new traffic is sent here.
app.get('/health', (req, res) => {
  if (connectionGuard.draining()) return res.status(503).send('draining');
  res.status(200).send('OK');
});

// Decoy / Honeypot: Reject common probing paths
app.get(['/admin', '/dashboard', '/cpanel', '/login', '/wp-admin'], (req, res) => {
  res.status(404).send('Not found');
});

// Analytics Ingestion APIs (Lightweight, rate-protected, excludes admin)
app.post('/api/analytics/heartbeat', (req, res) => {
  const { userId, isPwa, lifetimeBotStats, isAdmin } = req.body || {};
  const adminHeader = req.headers['x-admin-token'];
  // If request is from admin or contains admin session token, ignore and purge from player metrics
  if (isAdmin || (adminHeader && verifyAdminToken(adminHeader))) {
    if (userId) excludeAdminUser(userId);
    return res.json({ success: true, ignored: true });
  }
  const userAgent = req.headers['user-agent'] || '';
  recordHeartbeat({ userId, isPwa, userAgent, lifetimeBotStats });
  res.json({ success: true });
});

app.post('/api/analytics/event', (req, res) => {
  const { userId, event } = req.body || {};
  if (event === 'installed') {
    recordInstall({ userId });
  } else if (event === 'lobby_open') {
    incrementFunnel('lobbyOpens');
  } else if (event === 'client_error') {
    // Browser-side crashes reported by the client; kept short and capped by the client itself.
    // The server caps each address too (30 per 10 min); extra reports are dropped quietly.
    if (!clientErrorAllowed(requestIp(req))) return res.json({ success: true, dropped: true });
    const b = req.body || {};
    logEvent('error', 'client-error', String(b.message || 'Client error').slice(0, 200), {
      kind: String(b.kind || '').slice(0, 40),
      path: String(b.path || '').slice(0, 80),
      version: String(b.version || '').slice(0, 20),
      stack: String(b.stack || '').slice(0, 600),
      ua: String(b.ua || '').slice(0, 160)
    });
    recordClientError(b); // grouped report for the admin dashboard, see clientErrors.js
  }
  res.json({ success: true });
});

app.post('/api/analytics/bot-game', (req, res) => {
  const { userId, difficulty, winner, lifetimeStats, durationMs } = req.body || {};
  recordBotGame({ userId, difficulty, winner, lifetimeStats, durationMs });
  res.json({ success: true });
});

app.post('/api/analytics/push-click', (req, res) => {
  const pushId = req.query.id || req.body?.pushId;
  const userId = req.body?.userId;
  recordPushClick({ pushId, userId });
  noteSoftLaunchClick(pushId); // softLaunch.js counts clicks on its intro pushes
  res.json({ success: true });
});

app.post('/api/analytics/push-convert', (req, res) => {
  const pushId = req.query.id || req.body?.pushId;
  const userId = req.body?.userId;
  recordPushConvert({ pushId, userId });
  res.json({ success: true });
});

app.post('/api/analytics/push-prompt', (req, res) => {
  const { status } = req.body || {};
  recordPushPrompt({ status });
  res.json({ success: true });
});

app.post('/api/analytics/sync-offline', (req, res) => {
  const { events } = req.body || {};
  const syncedCount = syncOfflineEvents(events);
  res.json({ success: true, syncedCount });
});

// Player support inbox (POST /api/support, /api/admin/support*), see support.js
registerSupport(app, io);
// Grouped client errors for the admin dashboard (GET /api/admin/client-errors), see clientErrors.js
registerClientErrors(app, { requireAdminAuth });
// Admin banner (GET /api/announcement, /api/admin/announcement) and chat moderation (mute/remove).
registerAnnouncements(app, io);
registerSeasonalEvents(app, io);
registerModeration(app, io, {
  getRoom: (id) => rooms[id],
  removeSeat: (room, playerId) => removeSeat(room, playerId, 'removed')
});

// Friends, presence, invites and turn pushes, see friends.js
registerFriends(app, io, { getRoom: (id) => rooms[id] || null, ready: roomsReady });
// Recovery codes, block and report for every room, see trust.js
registerTrust(app, io, { ready: roomsReady, getBingoRoom: (id) => rooms[id] || null });

// Push-to-talk voice: signaling relay between seats of one room and presence, see voice.js
registerVoice(app, io, { getRoom: (id) => rooms[id] || null });
// Weekly friends leaderboard and the invite reward (leaderboard:week, progress:sync), see leaderboard.js
registerLeaderboard(io, { ready: roomsReady });

// Gali Runner / Pahadi Dash weekly distance board (runner:board), fed by verified finished runs.
const runnerBoard = createRunnerLeaderboard({
  load: () => loadRunnerKey('runnerBoard'),
  save: (data) => saveRunnerKey('runnerBoard', data),
  filterName: (v) => maskAbuse(normalizeName(v)).text
});
runnerBoard.register(io, { ready: roomsReady });

// Ranked play: per-game Glicko-2 tiers for quick matches between people (rank:me, rank:board), see ranked.js
const rankedPlay = createRanked({
  load: () => loadRunnerKey('ranked_data'),
  save: (data) => saveRunnerKey('ranked_data', data),
  filterName: (v) => maskAbuse(normalizeName(v)).text,
  minGameMs: Number(process.env.KHELO_RANKED_MIN_MS) >= 0 && process.env.KHELO_RANKED_MIN_MS ? Number(process.env.KHELO_RANKED_MIN_MS) : undefined,
  // Tests and a one-machine local check only: never set these in production.
  extraGames: process.env.NODE_ENV === 'test' && process.env.KHELO_TEST_GAME ? ['fake'] : [],
  allowSameIp: process.env.KHELO_RANKED_SAME_IP === '1' && process.env.HOST === '127.0.0.1'
});
rankedPlay.register(io, { ready: roomsReady });

// Quick match queue (match:find / match:cancel / match:found), see matchmaking.js
registerMatchmaking(io, { createMatchRoom, ready: roomsReady, logEvent });

// XP, levels, daily goals and the daily challenge (progress.js)
const progress = createProgress({ load: () => loadRunnerKey(PROGRESS_KEY), save: (v) => saveRunnerKey(PROGRESS_KEY, v) });
registerProgress(app, progress, { ready: roomsReady });

// Khel Mandi games (games/registry.js): g:* socket events and /api/admin/games, see gameRooms.js
const khelo = registerGameRooms(app, io, {
  ranked: rankedPlay,
  ready: roomsReady, logEvent, requireAdminAuth, inviteFriend: inviteToGameRoom,
  // friends.js pushes for every game (turn, rematch, quick match, room waiting); softLaunch.js
  // stops intro pushes for a device once it plays a game other than Bingo.
  alerts: { notify: notifyGameAlert, onHidden: onGameSeatHidden, onPlayed: markDevicePlayed },
  onFinished: (room) => { runnerBoard.recordRoom(room); progress.recordRoom(room); socialRecordGame(room); },
  social: socialRoomHooks, // watching a friend's room (social.js)
  onBotResult: (deviceId, result) => progress.recordOffline(deviceId, result)
});
// Recent players, head-to-head records, watching a friend's room (social.js)
registerSocial(io, { ready: roomsReady, khelo });

// Soft launch of the other games to Bingo's push subscribers (admin switch, off by default).
registerSoftLaunch(app, { requireAdminAuth, ready: roomsReady });
registerSiteSettings(app, { requireAdminAuth });

// Web Push APIs
app.get('/api/push/vapid-public-key', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ publicKey: getVapidPublicKey() });
});

app.post('/api/push/subscribe', (req, res) => {
  const { userId, subscription, lang, playedOther } = req.body || {};
  const saved = savePushSubscription({ userId, subscription, lang, playedOther: playedOther === true });
  res.json({ success: saved });
});

// The app language changed, or this device played a game other than Bingo (softLaunch.js stops
// intro pushes then). Only a subscription the server already has is changed.
app.post('/api/push/update', (req, res) => {
  const { endpoint, lang, playedOther } = req.body || {};
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return res.status(400).json({ success: false });
  res.json({ success: true, changed: updatePushSubscription({ endpoint, lang, playedOther: playedOther === true }) });
});

// A player turns broadcast and intro pushes off. Friend and turn alerts have their own switch.
app.post('/api/push/unsubscribe', (req, res) => {
  const { endpoint } = req.body || {};
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 1000) return res.status(400).json({ success: false });
  removePushSubscription(endpoint);
  res.json({ success: true });
});

// Hindi text for an admin push: { hi: { title, message } } or titleHi / messageHi.
function hindiText(body = {}) {
  const title = typeof body.hi?.title === 'string' ? body.hi.title : body.titleHi;
  const message = typeof body.hi?.message === 'string' ? body.hi.message : body.messageHi;
  return typeof title === 'string' && typeof message === 'string' && title.trim() && message.trim()
    ? { title: title.trim().slice(0, 120), message: message.trim().slice(0, 300) } : null;
}

// Admin Authentication Endpoints
app.post('/api/admin/login', handleAdminLogin);
app.post('/api/admin/logout', handleAdminLogout);
app.get('/api/admin/session', requireAdminAuth, handleAdminSessionCheck);
app.post('/api/admin/change-password', requireAdminAuth, handleAdminChangePassword);

// Admin Data & Management Endpoints (Strictly Protected)
app.get('/api/admin/stats', requireAdminAuth, (req, res) => {
  const stats = getAdminDashboardStats(req.query);
  res.json({ success: true, stats });
});

app.post('/api/admin/push/send', requireAdminAuth, async (req, res) => {
  const { title, message, url } = req.body || {};
  if (!title || !message) {
    return res.status(400).json({ success: false, error: 'Notification title and message are required' });
  }
  const result = await sendBroadcastPushNotification({ title, message, url, hi: hindiText(req.body) });
  res.json(result);
});

app.get('/api/admin/push/history', requireAdminAuth, (req, res) => {
  res.json({ success: true, history: getNotificationsHistory() });
});

// Scheduled Push Notification Endpoints
app.post('/api/admin/push/schedule', requireAdminAuth, async (req, res) => {
  const { title, message, url, scheduledAt } = req.body || {};
  try {
    const result = await schedulePushNotification({
      title,
      message,
      url,
      scheduledAt,
      source: 'manual',
      hi: hindiText(req.body)
    });
    res.json({ success: true, scheduledItem: result.scheduledItem });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/push/scheduled', requireAdminAuth, (req, res) => {
  res.json({ success: true, scheduled: getScheduledNotifications() });
});

app.delete('/api/admin/push/scheduled/:id', requireAdminAuth, (req, res) => {
  const cancelled = cancelScheduledNotification(req.params.id);
  res.json({ success: cancelled });
});

app.put('/api/admin/push/scheduled/:id', requireAdminAuth, (req, res) => {
  const { title, message, url, scheduledAt } = req.body || {};
  const hiProvided = req.body && ('hi' in req.body || 'titleHi' in req.body || 'messageHi' in req.body);
  const updated = updateScheduledNotification(req.params.id, { title, message, url, scheduledAt, ...(hiProvided ? { hi: hindiText(req.body) } : {}) });
  if (!updated) {
    return res.status(404).json({ success: false, error: 'Scheduled notification not found or cannot be modified.' });
  }
  res.json({ success: true, scheduledItem: updated });
});

// AI Contextual Campaign Engine & Auto-Pilot Endpoints
app.get('/api/admin/ai-push/suggestions', requireAdminAuth, async (req, res) => {
  try {
    const stats = getAdminDashboardStats();
    const config = getAiAutoPilotConfig();
    const historyData = getSentTodayAndRecent();
    const campaign = await generateSmartNotificationCampaign({
      stats,
      historyData,
      apiKey: config?.geminiApiKey
    });
    res.json({ success: true, ...campaign });
  } catch (err) {
    console.error('[Admin] Error generating AI push suggestions:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai-push/auto-schedule', requireAdminAuth, async (req, res) => {
  const { title, message, url, scheduledAt } = req.body || {};
  try {
    const result = await schedulePushNotification({
      title,
      message,
      url,
      scheduledAt,
      source: 'ai_studio'
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai-push/autopilot', requireAdminAuth, (req, res) => {
  res.json({ success: true, config: getAiAutoPilotConfig() });
});

app.post('/api/admin/ai-push/autopilot', requireAdminAuth, (req, res) => {
  const { enabled, geminiApiKey } = req.body || {};
  const config = updateAiAutoPilotConfig({ enabled, geminiApiKey });
  res.json({ success: true, config });
});

app.get('/api/admin/ai-push/notices', requireAdminAuth, (req, res) => {
  res.json({ success: true, notices: getSchedulingNotices() });
});

// Admin Analytics Vault Backup & Restore Endpoints
app.get('/api/admin/backup/export', requireAdminAuth, (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="bingo-analytics-vault-${Date.now()}.json"`);
  res.json({ success: true, backup: getBackupPayload() });
});

// Every store key as gzip JSON, the file tools/backup/restore.mjs reads (docs/OPERATIONS.md).
const fullBackupLimiter = createHttpLimiter({ perMinute: 3, ipOf: requestIp });
app.get('/api/admin/backup/full', requireAdminAuth, fullBackupLimiter, (req, res) => {
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', `attachment; filename="${backupFileName()}"`);
  res.send(encodeBackup(redactSecrets(getStoreKeys()), 'admin-download'));
});

// Delete one person's data (privacy policy). Body { id, confirm }; without confirm: true it only counts.
app.post('/api/admin/privacy/erase', requireAdminAuth, async (req, res) => {
  const { id, confirm } = req.body || {};
  try {
    runnerBoard.flush(); // its newest rows are only in its own memory
    const { removed, notFound, pending } = await eraseStorePerson(id, { dryRun: confirm !== true });
    if (confirm === true && !notFound) logEvent('info', 'privacy-erase', 'Player data deleted', { removed });
    res.json({ success: true, deleted: confirm === true && !notFound, removed, notFound, pending: Boolean(pending) });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/backup/restore', requireAdminAuth, (req, res) => {
  const { backupData } = req.body || {};
  if (!backupData) {
    return res.status(400).json({ success: false, error: 'No backup payload provided' });
  }
  const restored = restoreBackupData(backupData);
  res.json({ success: restored, stats: getAdminDashboardStats() });
});

// ---------------------------------------------------------------------------------------------
// Admin: event log, live rooms, health, funnel and game balance. These views never include a
// player's token or card.
// ---------------------------------------------------------------------------------------------
const ROOM_CODE_RE = /^[A-Za-z0-9]{4,8}$/;

function adminRoomFromParams(req, res) {
  const id = String(req.params.id || '').trim().toUpperCase();
  if (!ROOM_CODE_RE.test(id)) {
    res.status(400).json({ success: false, error: 'Room code must be 4-8 letters or digits.' });
    return null;
  }
  const room = rooms[id];
  if (!room) {
    res.status(404).json({ success: false, error: 'Room not found' });
    return null;
  }
  return room;
}

function adminRoomView(room) {
  const turn = room.status === 'playing' ? currentTurnPlayer(room) : null;
  const creator = room.players[room.creatorId];
  const players = Object.values(room.players).map(p => ({
    name: p.name,
    connected: p.connected !== false,
    ready: Boolean(p.ready),
    lines: p.bingoLines ? p.bingoLines.size : 0,
    wins: p.wins || 0,
    isCreator: p.id === room.creatorId,
    isTurn: Boolean(turn && turn.id === p.id),
    awaySince: p.connected === false ? (p.awaySince || null) : null
  }));
  return {
    id: room.id,
    status: room.status,
    round: room.currentGameIndex || 1,
    version: room.version || 0,
    createdAt: room.createdAt || null,
    lastActivityAt: room.lastActivity || null,
    calledCount: (room.calledNumbers || []).length,
    playerCount: players.length,
    creatorName: creator ? creator.name : null,
    players
  };
}

app.get('/api/admin/events', requireAdminAuth, (req, res) => {
  const { limit, q, level } = req.query;
  res.json({ events: getEvents({ limit, q, level }) });
});

app.get('/api/admin/rooms', requireAdminAuth, (req, res) => {
  const list = Object.values(rooms)
    .map(adminRoomView)
    .sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0));
  res.json({ rooms: list });
});

app.post('/api/admin/rooms/:id/close', requireAdminAuth, (req, res) => {
  const room = adminRoomFromParams(req, res);
  if (!room) return;
  io.to(room.id).emit('room:destroyed', { roomId: room.id, message: 'The room was closed by the admin.' });
  cleanupRoom(room.id, 'admin');
  res.json({ success: true });
});

app.post('/api/admin/rooms/:id/message', requireAdminAuth, (req, res) => {
  const room = adminRoomFromParams(req, res);
  if (!room) return;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ success: false, error: 'Message text is required.' });
  if (text.length > 160) return res.status(400).json({ success: false, error: 'Message must be 160 characters or fewer.' });
  io.to(room.id).emit('room:notice', { roomId: room.id, text });
  logEvent('info', 'admin-message', `Admin message to ${room.id}: ${text}`, { roomId: room.id, text });
  res.json({ success: true });
});

app.get('/api/admin/health', requireAdminAuth, (req, res) => {
  const mem = process.memoryUsage();
  const list = Object.values(rooms);
  res.json({
    version: CURRENT_VERSION,
    startedAt: STARTED_AT,
    uptimeSec: Math.round(process.uptime()),
    node: process.version,
    memory: {
      rssMb: Math.round((mem.rss / 1048576) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1048576) * 10) / 10
    },
    sockets: io.engine ? io.engine.clientsCount : 0,
    rooms: list.length,
    roomsPlaying: list.filter(r => r.status === 'playing').length,
    eventLoopLagMs,
    // runtime.js: CPU and event-loop delay over the last 5 s, and the socket guard's counts.
    runtime: { ...runtimeMonitor.snapshot(), guard: connectionGuard.stats() },
    db: getStoreHealth(),
    lastSnapshotAt,
    eventsBuffered: eventsBuffered(),
    // Khelo game rooms (gameRooms.js) and the bot worker pool (botPool.js).
    gameRooms: khelo.roomCount(),
    bots: (() => { try { return khelo.botStats(); } catch { return null; } })()
  });
});

// Admin: friends and presence, push subscribers by language, game alert pushes per game, and the
// in-memory abuse and rate-limit counters, in one call (Players & Friends, Notifications, System).
app.get('/api/admin/platform', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let friends = null;
  try { friends = friendsSummary(); } catch {}
  res.json({
    success: true,
    friends,
    push: { languages: pushLanguageCounts(), alerts: alertReport(req.query.days) },
    counters: countersReport(),
    generatedAt: Date.now()
  });
});

app.get('/api/admin/funnel', requireAdminAuth, (req, res) => {
  res.json(getFunnelReport({ days: req.query.days }));
});

app.get('/api/admin/balance', requireAdminAuth, (req, res) => {
  res.json(getBalanceReport({ days: req.query.days }));
});

// Any /api path no route handled answers JSON, not the SPA shell.
app.all('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});

// Process-level crash safety nets
process.on('uncaughtException', (err) => {
  console.error('[CRITICAL] Uncaught exception:', err);
  logEvent('error', 'uncaught-error', `Uncaught exception: ${err && err.message ? err.message : String(err)}`, {
    kind: 'uncaughtException',
    stack: err && err.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : undefined
  });
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[CRITICAL] Unhandled promise rejection:', reason);
  logEvent('error', 'uncaught-error', `Unhandled rejection: ${reason && reason.message ? reason.message : String(reason)}`, {
    kind: 'unhandledRejection',
    stack: reason && reason.stack ? String(reason.stack).split('\n').slice(0, 4).join('\n') : undefined
  });
});

const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0';
httpServer.listen(PORT, HOST, () => {
  console.log(`Khel Mandi server listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  logEvent('info', 'server-started', `Server v${CURRENT_VERSION} started on port ${PORT}`, {
    version: CURRENT_VERSION,
    port: Number(PORT),
    node: process.version
  });
});
