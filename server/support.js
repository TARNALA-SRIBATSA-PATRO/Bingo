// Player support inbox: players send a message from the app (POST /api/support), the admin
// dashboard lists them, and every new message is pushed to the admin right away:
//   1. a socket event to open admin dashboards that asked for it (room 'admin-support'),
//   2. a web push to every admin device that turned on support notifications.
// Messages live in the analytics store (disk cache, plus PostgreSQL when DATABASE_URL is set).
import crypto from 'crypto';
import webpush from 'web-push';
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';
import { logEvent } from './adminEvents.js';
import { requestIp } from './clientIp.js';
import { requireAdminAuth, verifyAdminToken, ADMIN_PATH } from './adminAuth.js';

const MAX_MESSAGES = 500;
const TOPICS = ['bug', 'feedback', 'question', 'other', 'report'];
const TOPIC_LABELS = { bug: 'Bug', feedback: 'Feedback', question: 'Question', other: 'Other', report: 'Report' };
const MESSAGE_MIN = 3;
const MESSAGE_MAX = 1000;
const ADMIN_ROOM = 'admin-support';

// Per-IP limits: a short burst window and a daily cap.
const BURST_WINDOW_MS = 10 * 60 * 1000;
const BURST_MAX = 3;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;
const DAY_MAX = 10;
const ipHits = new Map(); // ip -> [timestamps]
// Across all addresses: a flood from many addresses still cannot fill the inbox.
const GLOBAL_WINDOW_MS = 60 * 1000;
const GLOBAL_MAX = 30;
let globalHits = [];

setInterval(() => {
  const cutoff = Date.now() - DAY_WINDOW_MS;
  for (const [ip, hits] of ipHits.entries()) {
    const kept = hits.filter(t => t > cutoff);
    if (kept.length) ipHits.set(ip, kept);
    else ipHits.delete(ip);
  }
  globalHits = globalHits.filter(t => t > Date.now() - GLOBAL_WINDOW_MS);
}, 10 * 60 * 1000).unref?.();

function rateLimited(ip) {
  const now = Date.now();
  globalHits = globalHits.filter(t => t > now - GLOBAL_WINDOW_MS);
  if (globalHits.length >= GLOBAL_MAX) {
    return { limited: true, retryAfterSec: Math.max(1, Math.ceil((globalHits[0] + GLOBAL_WINDOW_MS - now) / 1000)) };
  }
  const hits = (ipHits.get(ip) || []).filter(t => t > now - DAY_WINDOW_MS);
  const burst = hits.filter(t => t > now - BURST_WINDOW_MS);
  if (burst.length >= BURST_MAX) {
    return { limited: true, retryAfterSec: Math.ceil((burst[0] + BURST_WINDOW_MS - now) / 1000) };
  }
  if (hits.length >= DAY_MAX) {
    return { limited: true, retryAfterSec: Math.ceil((hits[0] + DAY_WINDOW_MS - now) / 1000) };
  }
  hits.push(now);
  ipHits.set(ip, hits);
  globalHits.push(now);
  return { limited: false };
}

// Plain text only: drop control characters (keeping newlines in the message), trim and cap.
function cleanText(value, max, { multiline = false } = {}) {
  if (typeof value !== 'string') return '';
  const pattern = multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g;
  return value.replace(pattern, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

// A player report from a room: who was reported and the last few chat lines the reporter saw.
function cleanReport(r) {
  if (!r || typeof r !== 'object') return null;
  const roomId = cleanText(r.roomId, 8).toUpperCase();
  const chat = (Array.isArray(r.chat) ? r.chat : []).slice(-10).map(c => ({
    fromName: cleanText(c?.fromName, 40) || null,
    toName: cleanText(c?.toName, 40) || null,
    kind: c?.kind === 'reaction' ? 'reaction' : 'text',
    text: cleanText(c?.text, 160),
    at: Number.isFinite(c?.at) ? c.at : null
  })).filter(c => c.text);
  const reportedId = cleanText(r.reportedId, 32);
  return {
    roomId: /^[A-Z0-9]{4,8}$/.test(roomId) ? roomId : null,
    reportedName: cleanText(r.reportedName, 40) || null,
    reportedId: /^[\w-]+$/.test(reportedId) ? reportedId : null,
    reason: cleanText(r.reason, 40) || null,
    chat
  };
}

function getMessages() {
  const list = loadStoreKey('support_messages');
  return Array.isArray(list) ? list : [];
}

// Newest first. Over the cap, resolved messages go first, then read ones, then the oldest unread,
// so a burst of new messages does not push out ones the admin has not seen.
function setMessages(list) {
  let kept = list;
  if (kept.length > MAX_MESSAGES) {
    const rank = (m) => (m.resolved ? 0 : m.read ? 1 : 2);
    const drop = new Set(
      kept
        .map((m, i) => ({ m, i }))
        .sort((a, b) => rank(a.m) - rank(b.m) || b.i - a.i)
        .slice(0, kept.length - MAX_MESSAGES)
        .map(x => x.m)
    );
    kept = kept.filter(m => !drop.has(m));
  }
  saveStoreKey('support_messages', kept);
}

function getAdminSubs() {
  const subs = loadStoreKey('admin_push_subscriptions');
  return subs && typeof subs === 'object' && !Array.isArray(subs) ? subs : {};
}

function setAdminSubs(subs) {
  saveStoreKey('admin_push_subscriptions', subs);
}

function unreadCount(list = getMessages()) {
  return list.reduce((n, m) => n + (m.read ? 0 : 1), 0);
}

async function pushToAdmins(msg) {
  const subs = getAdminSubs();
  const entries = Object.values(subs);
  if (entries.length === 0) return { delivered: 0, failed: 0 };
  const who = msg.playerName || 'A player';
  const payload = JSON.stringify({
    kind: 'support',
    supportId: msg.id,
    title: `Support: ${TOPIC_LABELS[msg.topic] || 'Message'} from ${who}`,
    body: msg.message.length > 140 ? `${msg.message.slice(0, 137)}...` : msg.message,
    icon: '/icons/icon-v5-192.png',
    url: `${ADMIN_PATH}#support`,
    timestamp: msg.createdAt
  });
  let delivered = 0;
  let failed = 0;
  let pruned = false;
  await Promise.allSettled(entries.map(async (item) => {
    try {
      await webpush.sendNotification(item.subscription, payload, { TTL: 24 * 60 * 60, urgency: 'high', timeout: 10000 });
      delivered++;
    } catch (err) {
      failed++;
      if (err && (err.statusCode === 404 || err.statusCode === 410)) {
        delete subs[item.subscription.endpoint];
        pruned = true;
      }
    }
  }));
  if (pruned) setAdminSubs(subs);
  return { delivered, failed };
}

function emitToAdmins(io, event, payload) {
  try {
    const room = io.sockets.adapter.rooms.get(ADMIN_ROOM);
    if (!room) return;
    for (const socketId of room) {
      const socket = io.sockets.sockets.get(socketId);
      if (!socket) continue;
      // Sessions expire; a socket whose admin token is no longer valid stops receiving inbox data.
      if (!verifyAdminToken(socket.data?.adminToken)) {
        socket.leave(ADMIN_ROOM);
        continue;
      }
      socket.emit(event, payload);
    }
  } catch (err) {
    console.warn('[Support] Could not emit to admins:', err.message);
  }
}

function isValidSubscription(sub) {
  return Boolean(
    sub && typeof sub === 'object' &&
    typeof sub.endpoint === 'string' && /^https:\/\//.test(sub.endpoint) && sub.endpoint.length < 1000 &&
    sub.keys && typeof sub.keys.p256dh === 'string' && typeof sub.keys.auth === 'string'
  );
}

export function registerSupport(app, io) {
  // Player side ------------------------------------------------------------------------------
  app.post('/api/support', (req, res) => {
    const b = req.body || {};
    // Honeypot: real clients never fill this field.
    if (typeof b.website === 'string' && b.website.trim()) {
      return res.json({ success: true });
    }
    const topic = TOPICS.includes(b.topic) ? b.topic : null;
    const message = cleanText(b.message, MESSAGE_MAX, { multiline: true });
    if (!topic) return res.status(400).json({ success: false, error: 'Pick a topic.' });
    if (message.length < MESSAGE_MIN) return res.status(400).json({ success: false, error: 'Write a short message first.' });
    if (typeof b.message === 'string' && b.message.length > MESSAGE_MAX + 200) {
      return res.status(400).json({ success: false, error: `Keep the message under ${MESSAGE_MAX} characters.` });
    }

    // req.ip honours 'trust proxy' (set in index.js): the address our own proxy saw, not a
    // client-supplied X-Forwarded-For value.
    const ip = requestIp(req);
    const limit = rateLimited(ip);
    if (limit.limited) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({ success: false, error: 'Too many messages for now. Try again later.', retryAfterSec: limit.retryAfterSec });
    }

    const playerId = cleanText(b.playerId, 64);
    // Device details only when the sender ticked the box (older clients send no flag).
    const noDevice = b.device === false;
    const msg = {
      id: `sup_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      createdAt: Date.now(),
      topic,
      message,
      contact: cleanText(b.contact, 120) || null,
      playerName: cleanText(b.playerName, 40) || null,
      playerId: /^[\w-]+$/.test(playerId) ? playerId : null,
      version: cleanText(b.version, 20) || null,
      path: cleanText(b.path, 120) || null,
      standalone: b.standalone === true,
      userAgent: noDevice ? null : cleanText(b.userAgent || req.headers['user-agent'] || '', 200) || null,
      read: false,
      resolved: false,
      resolvedAt: null,
      report: topic === 'report' ? cleanReport(b.report) : null
    };

    setMessages([msg, ...getMessages()]);
    logEvent('info', 'support-message', `Support message (${TOPIC_LABELS[topic]}) from ${msg.playerName || 'a player'}`, {
      supportId: msg.id,
      topic,
      standalone: msg.standalone,
      version: msg.version || undefined
    });

    emitToAdmins(io, 'support:new', { message: msg, unread: unreadCount() });
    pushToAdmins(msg)
      .then(({ delivered, failed }) => {
        if (delivered || failed) {
          logEvent(failed && !delivered ? 'warn' : 'info', 'support-push', `Support notification sent to admins: ${delivered} delivered, ${failed} failed`, { supportId: msg.id, delivered, failed });
        }
      })
      .catch(err => console.warn('[Support] Admin push failed:', err.message));

    res.json({ success: true, id: msg.id });
  });

  // Admin side -------------------------------------------------------------------------------
  app.get('/api/admin/support', requireAdminAuth, (req, res) => {
    const list = getMessages();
    res.json({
      success: true,
      messages: list.slice(0, 300),
      total: list.length,
      unread: unreadCount(list),
      pushSubscribers: Object.keys(getAdminSubs()).length
    });
  });

  app.post('/api/admin/support/push/subscribe', requireAdminAuth, (req, res) => {
    const sub = req.body?.subscription;
    if (!isValidSubscription(sub)) return res.status(400).json({ success: false, error: 'Invalid push subscription.' });
    const subs = getAdminSubs();
    subs[sub.endpoint] = {
      subscription: { endpoint: sub.endpoint, expirationTime: sub.expirationTime ?? null, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
      createdAt: Date.now(),
      userAgent: cleanText(req.headers['user-agent'] || '', 200) || null
    };
    setAdminSubs(subs);
    logEvent('info', 'support-push-on', 'Support notifications turned on for an admin device', {});
    res.json({ success: true, pushSubscribers: Object.keys(subs).length });
  });

  app.post('/api/admin/support/push/unsubscribe', requireAdminAuth, (req, res) => {
    const endpoint = req.body?.endpoint;
    const subs = getAdminSubs();
    if (typeof endpoint === 'string' && Object.hasOwn(subs, endpoint)) {
      delete subs[endpoint];
      setAdminSubs(subs);
    }
    res.json({ success: true, pushSubscribers: Object.keys(subs).length });
  });

  app.post('/api/admin/support/push/status', requireAdminAuth, (req, res) => {
    const endpoint = req.body?.endpoint;
    const subs = getAdminSubs();
    res.json({ success: true, subscribed: typeof endpoint === 'string' && Object.hasOwn(subs, endpoint), pushSubscribers: Object.keys(subs).length });
  });

  app.post('/api/admin/support/push/test', requireAdminAuth, async (req, res) => {
    const result = await pushToAdmins({
      id: 'test',
      topic: 'other',
      playerName: 'Test',
      message: 'This is a test support notification.',
      createdAt: Date.now()
    });
    res.json({ success: true, ...result });
  });

  // action: read | unread | resolve | reopen
  app.post('/api/admin/support/:id', requireAdminAuth, (req, res) => {
    const action = req.body?.action;
    const list = getMessages();
    const msg = list.find(m => m.id === req.params.id);
    if (!msg) return res.status(404).json({ success: false, error: 'Message not found.' });
    if (action === 'read') msg.read = true;
    else if (action === 'unread') msg.read = false;
    else if (action === 'resolve') { msg.resolved = true; msg.read = true; msg.resolvedAt = Date.now(); }
    else if (action === 'reopen') { msg.resolved = false; msg.resolvedAt = null; }
    else return res.status(400).json({ success: false, error: 'Unknown action.' });
    setMessages(list);
    emitToAdmins(io, 'support:changed', { unread: unreadCount(list) });
    res.json({ success: true, message: msg, unread: unreadCount(list) });
  });

  app.post('/api/admin/support-read-all', requireAdminAuth, (req, res) => {
    const list = getMessages();
    list.forEach(m => { m.read = true; });
    setMessages(list);
    emitToAdmins(io, 'support:changed', { unread: 0 });
    res.json({ success: true, unread: 0 });
  });

  app.delete('/api/admin/support/:id', requireAdminAuth, (req, res) => {
    const list = getMessages();
    const next = list.filter(m => m.id !== req.params.id);
    if (next.length === list.length) return res.status(404).json({ success: false, error: 'Message not found.' });
    setMessages(next);
    emitToAdmins(io, 'support:changed', { unread: unreadCount(next) });
    res.json({ success: true, unread: unreadCount(next) });
  });

  // Live updates for open dashboards. A second 'connection' listener is fine in socket.io and
  // keeps this out of the game handlers in index.js.
  io.on('connection', (socket) => {
    socket.on('admin:support:watch', (token, ack) => {
      const ok = typeof token === 'string' && verifyAdminToken(token);
      if (ok) {
        socket.data.adminToken = token;
        socket.join(ADMIN_ROOM);
      }
      if (typeof ack === 'function') ack({ ok, unread: ok ? unreadCount() : 0 });
    });
    socket.on('admin:support:unwatch', () => {
      socket.leave(ADMIN_ROOM);
      if (socket.data) socket.data.adminToken = null;
    });
  });
}
