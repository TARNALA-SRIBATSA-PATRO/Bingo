// Admin announcement banner: one short message shown at the top of the app for every player.
//   GET    /api/announcement            the current banner (null when none or expired), public
//   GET    /api/admin/announcement      the stored banner, also when expired (admin)
//   POST   /api/admin/announcement      { text, level: 'info' | 'warning', expiresInMinutes? } (admin)
//   DELETE /api/admin/announcement      take the banner down (admin)
// Every change goes out live as the socket event 'announcement:update' { announcement }.
// The banner is persisted in the analytics store (disk cache, plus PostgreSQL when configured).
import crypto from 'crypto';
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';
import { logEvent } from './adminEvents.js';
import { requireAdminAuth } from './adminAuth.js';

const STORE_KEY = 'announcement';
const TEXT_MAX = 200;
const LEVELS = ['info', 'warning'];
const MAX_EXPIRY_MINUTES = 30 * 24 * 60;

let expiryTimer = null;

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
}

function stored() {
  const a = loadStoreKey(STORE_KEY);
  return a && typeof a === 'object' && typeof a.text === 'string' ? a : null;
}

function isActive(a, now = Date.now()) {
  return Boolean(a && a.text && (!a.expiresAt || a.expiresAt > now));
}

export function getActiveAnnouncement() {
  const a = stored();
  return isActive(a) ? a : null;
}

function publicView(a) {
  return a ? { id: a.id, text: a.text, level: a.level, createdAt: a.createdAt, expiresAt: a.expiresAt || null } : null;
}

// When the banner expires, tell open clients so it goes away without a reload.
function armExpiry(io) {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
  const a = stored();
  if (!isActive(a) || !a.expiresAt) return;
  const wait = Math.min(a.expiresAt - Date.now() + 250, 2 ** 31 - 1);
  expiryTimer = setTimeout(() => {
    expiryTimer = null;
    io.emit('announcement:update', { announcement: publicView(getActiveAnnouncement()) });
  }, Math.max(0, wait));
  expiryTimer.unref?.();
}

export function registerAnnouncements(app, io) {
  app.get('/api/announcement', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, announcement: publicView(getActiveAnnouncement()) });
  });

  app.get('/api/admin/announcement', requireAdminAuth, (req, res) => {
    const a = stored();
    res.json({ success: true, announcement: a, active: isActive(a) });
  });

  app.post('/api/admin/announcement', requireAdminAuth, (req, res) => {
    const b = req.body || {};
    const text = cleanText(b.text);
    if (text.length < 3) return res.status(400).json({ success: false, error: 'Write a short message first.' });
    if (typeof b.text === 'string' && b.text.trim().length > TEXT_MAX) {
      return res.status(400).json({ success: false, error: `Keep the message to ${TEXT_MAX} characters.` });
    }
    const level = LEVELS.includes(b.level) ? b.level : 'info';
    let expiresAt = null;
    const minutes = Number(b.expiresInMinutes);
    if (b.expiresInMinutes !== undefined && b.expiresInMinutes !== null && b.expiresInMinutes !== '' && b.expiresInMinutes !== 0) {
      if (!Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_EXPIRY_MINUTES) {
        return res.status(400).json({ success: false, error: 'Expiry must be between 1 minute and 30 days.' });
      }
      expiresAt = Date.now() + Math.round(minutes * 60 * 1000);
    }
    const a = {
      id: `ann_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      text,
      level,
      createdAt: Date.now(),
      expiresAt
    };
    saveStoreKey(STORE_KEY, a);
    armExpiry(io);
    io.emit('announcement:update', { announcement: publicView(a) });
    logEvent('info', 'announcement', `Announcement posted (${level}): ${text}`, { id: a.id, level, expiresAt });
    res.json({ success: true, announcement: a, active: true });
  });

  app.delete('/api/admin/announcement', requireAdminAuth, (req, res) => {
    const had = stored();
    saveStoreKey(STORE_KEY, null);
    armExpiry(io);
    io.emit('announcement:update', { announcement: null });
    if (had) logEvent('info', 'announcement', 'Announcement taken down', { id: had.id });
    res.json({ success: true, announcement: null, active: false });
  });

  // The store may still be loading when this runs; arm the expiry timer once it has settled.
  setTimeout(() => armExpiry(io), 5000).unref?.();
}
