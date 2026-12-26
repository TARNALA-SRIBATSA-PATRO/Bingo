// A game's name and tagline live only in its meta.js (en + hi); the hub, game page, room and admin
// read them from there through client/gameCatalogPlugin.js. The shell flags are checked too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import gameCatalog from '../gameCatalogPlugin.js';
import en from '../src/i18n/en.js';
import hi from '../src/i18n/hi.js';

const clientGames = fileURLToPath(new URL('../src/games', import.meta.url));
const sharedGames = fileURLToPath(new URL('../../games', import.meta.url));
const ids = fs.readdirSync(clientGames).filter(id => fs.existsSync(`${clientGames}/${id}/meta.js`));

async function built() {
  const plugin = gameCatalog({ clientGames, sharedGames });
  const id = plugin.resolveId('virtual:game-catalog');
  const code = await plugin.load.call({ addWatchFile() {} }, id);
  return JSON.parse(code.replace(/^export default /, '').replace(/;$/, ''));
}

test('every game meta.js has an English and Hindi name and tagline', async () => {
  for (const id of ids) {
    const meta = (await import(`../src/games/${id}/meta.js`)).default;
    assert.ok(meta.name?.en && meta.name?.hi, `${id}: name en + hi`);
    assert.ok(meta.tagline?.en && meta.tagline?.hi, `${id}: tagline en + hi`);
  }
});

test('names are not duplicated in the i18n dictionaries', () => {
  for (const id of ids) {
    for (const dict of [en, hi]) {
      assert.equal(dict[`games.${id}.name`], undefined, `games.${id}.name belongs in ${id}/meta.js`);
      assert.equal(dict[`games.${id}.tag`], undefined, `games.${id}.tag belongs in ${id}/meta.js`);
    }
  }
});

test('the build-time catalog lists games with their meta names and valid shell flags', async () => {
  const cat = await built();
  for (const [id, g] of Object.entries(cat)) {
    const meta = (await import(`../src/games/${id}/meta.js`)).default;
    assert.deepEqual(g.name, { en: meta.name.en, hi: meta.name.hi });
    for (const [k, v] of Object.entries(g.shell)) {
      assert.ok(['players', 'turnLine', 'timer', 'portrait', 'immersive', 'undoInHead'].includes(k), `${id}: unknown shell flag ${k}`);
      assert.equal(typeof v, 'boolean', `${id}: shell.${k} is a boolean`);
    }
  }
});
