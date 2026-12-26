// Site settings the owner changes from the admin panel without a deploy: for now the public
// contact email shown in the privacy policy, terms and help. Stored under the 'site_settings' key.
import { saveStoreKey, loadStoreKey } from './analyticsStore.js';

const KEY = 'site_settings';
const MAX_EMAIL = 120;
// Plain address check: one @, no spaces or angle brackets, a dot in the domain part.
const EMAIL_RE = /^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]+$/;

export function siteSettings() {
  const s = loadStoreKey(KEY);
  return { contactEmail: typeof s?.contactEmail === 'string' ? s.contactEmail : '' };
}

// Returns { ok, settings } or { ok: false, error }. An empty email clears it.
export function updateSiteSettings(patch = {}) {
  const next = { ...siteSettings() };
  if (patch.contactEmail !== undefined) {
    const email = String(patch.contactEmail ?? '').trim().toLowerCase();
    if (email && (email.length > MAX_EMAIL || !EMAIL_RE.test(email))) return { ok: false, error: 'Enter a valid email address.' };
    next.contactEmail = email;
  }
  saveStoreKey(KEY, { ...next, updatedAt: Date.now() });
  return { ok: true, settings: next };
}

export function registerSiteSettings(app, { requireAdminAuth } = {}) {
  // Public: the app reads this to show the contact address.
  app.get('/api/site', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, ...siteSettings() });
  });
  if (typeof requireAdminAuth !== 'function') return;
  app.get('/api/admin/site-settings', requireAdminAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, ...siteSettings() });
  });
  app.post('/api/admin/site-settings', requireAdminAuth, (req, res) => {
    const out = updateSiteSettings(req.body || {});
    if (!out.ok) { res.status(400).json({ success: false, error: out.error }); return; }
    res.json({ success: true, ...out.settings });
  });
}
