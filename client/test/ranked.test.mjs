// Ranked play on the client (src/play/ranked.js): tier and toast text, and every rank.* key the
// ranked screens use exists in English and Hindi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import enGame from '../src/i18n/en.game.js';
import hiGame from '../src/i18n/hi.game.js';
import { t } from '../src/i18n/index.js';
import { tierText, updateText, seasonName } from '../src/play/ranked.js';

test('tier text shows a tier and division, or placement progress, never a number', () => {
  assert.equal(tierText(t, { placed: true, tier: 'gold', div: 2 }), 'Gold II');
  assert.equal(tierText(t, { placed: true, tier: 'diamond', div: null }), 'Diamond');
  assert.equal(tierText(t, { placed: false, played: 2, need: 5 }), 'Placement 2 of 5');
  assert.equal(seasonName(t, '2027-S1'), 'Season 1, 2027');
});

test('update text: placement, placed, promoted, demoted, progress, unrated', () => {
  const card = (tier, div, pct = 40) => ({ placed: true, tier, div, pct, played: 9, need: 5 });
  assert.match(updateText(t, { rated: true, before: { placed: false }, after: { placed: false, played: 3, need: 5 } }), /placement 3 of 5/);
  assert.match(updateText(t, { rated: true, before: { placed: false }, after: card('silver', 1) }), /start this season in Silver I/);
  assert.match(updateText(t, { rated: true, before: card('silver', 1), after: card('gold', 3) }), /up to Gold III/);
  assert.match(updateText(t, { rated: true, before: card('gold', 3), after: card('silver', 1) }), /down to Silver I/);
  assert.match(updateText(t, { rated: true, before: card('gold', 2, 10), after: card('gold', 2, 60) }), /60%/);
  assert.match(updateText(t, { rated: false, reason: 'short' }), /too short/);
  assert.match(updateText(t, { rated: false, reason: 'whatever' }), /did not count/);
});

test('every rank.* key used by the ranked screens exists in both languages, plain', () => {
  const files = ['src/play/ranked.js', 'src/pages/RankedPage.jsx', 'src/components/RankedQuick.jsx', 'src/components/ProfileRanked.jsx', 'src/components/HubRankedKey.jsx', 'src/pages/GamePlay.jsx'];
  const used = new Set();
  for (const f of files) {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/'(rank\.[A-Za-z0-9.-]+)'/g)) used.add(m[1]);
  }
  for (const tier of ['bronze', 'silver', 'gold', 'platinum', 'diamond']) used.add(`rank.tier.${tier}`);
  for (const r of ['short', 'bot', 'error', 'limit', 'pair', 'other']) used.add(`rank.unrated.${r}`);
  for (const c of ['ranked-device', 'ranked-limit', 'ranked-cooldown', 'not-ranked', 'busy']) used.add(`rank.err.${c}`);
  for (const k of used) {
    if (k.endsWith('.')) continue;
    assert.ok(k in enGame, `${k} missing in English`);
    assert.ok(k in hiGame, `${k} missing in Hindi`);
    assert.ok(!enGame[k].includes('!'), `${k} has an exclamation mark`);
  }
});
