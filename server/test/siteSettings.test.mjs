// Site settings (siteSettings.js): the contact email the owner sets in the admin panel.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A throwaway data folder and no database, so the test never touches real data.
process.env.BINGO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-site-'));
delete process.env.DATABASE_URL;

let site;
before(async () => {
  const store = await import('../analyticsStore.js');
  await store.storeReady;
  site = await import('../siteSettings.js');
});
// analyticsStore keeps intervals running; end the process once the tests are done.
after(() => { setTimeout(() => process.exit(), 200); });

test('contact email: saved trimmed and lower-cased, bad input refused, empty clears', () => {
  const { siteSettings, updateSiteSettings } = site;
  assert.equal(updateSiteSettings({ contactEmail: '  Help@Example.COM ' }).ok, true);
  assert.equal(siteSettings().contactEmail, 'help@example.com');
  for (const bad of ['nope', 'a@b', 'a b@c.com', '<x@y.com>', `${'a'.repeat(120)}@x.com`]) {
    const r = updateSiteSettings({ contactEmail: bad });
    assert.equal(r.ok, false, bad);
    assert.equal(siteSettings().contactEmail, 'help@example.com');
  }
  assert.equal(updateSiteSettings({ contactEmail: '' }).ok, true);
  assert.equal(siteSettings().contactEmail, '');
});
