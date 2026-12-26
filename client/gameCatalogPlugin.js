// Vite plugin: `virtual:game-catalog`, built from each game's own files at build (and dev) time.
//   { <id>: { name: { en, hi }, tagline: { en, hi }, shell: {...} } }
// meta.js is the one source for a game's name and tagline; the hub reads them from here so it does
// not have to download 27 meta chunks. A game is listed only when its meta.js, Board.jsx and rules
// module (games/<id>/index.js) all exist and load in Node with the expected shape, so an
// unfinished or broken module never shows up as a card that opens a broken page.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ID = 'virtual:game-catalog';
const RESOLVED = '\0' + ID;
const RULE_FNS = ['setup', 'view', 'actors', 'validate', 'apply', 'result'];

const pickText = (v) => {
  if (typeof v === 'string') return { en: v };
  if (v && typeof v === 'object' && typeof v.en === 'string') return { en: v.en, ...(typeof v.hi === 'string' ? { hi: v.hi } : {}) };
  return null;
};

export default function gameCatalog({ clientGames, sharedGames }) {
  let stamp = 0;
  const watched = new Set();

  async function build(log) {
    const out = {};
    stamp += 1;
    const ids = fs.existsSync(clientGames) ? fs.readdirSync(clientGames).filter(d => /^[a-z0-9]{2,20}$/.test(d)).sort() : [];
    for (const id of ids) {
      const metaFile = path.join(clientGames, id, 'meta.js');
      const boardFile = path.join(clientGames, id, 'Board.jsx');
      const rulesFile = path.join(sharedGames, id, 'index.js');
      if (!fs.existsSync(metaFile)) continue; // shared helpers such as games/cards
      watched.add(metaFile);
      watched.add(rulesFile);
      try {
        if (!fs.existsSync(boardFile)) throw new Error('no Board.jsx');
        if (!fs.existsSync(rulesFile)) throw new Error('no games/' + id + '/index.js');
        const meta = (await import(pathToFileURL(metaFile).href + '?v=' + stamp)).default || {};
        const rules = (await import(pathToFileURL(rulesFile).href + '?v=' + stamp)).default;
        const missing = RULE_FNS.filter(f => typeof rules?.[f] !== 'function');
        if (missing.length) throw new Error('rules module lacks ' + missing.join(', '));
        const name = pickText(meta.name);
        if (!name) throw new Error('meta.js has no name');
        out[id] = { name, tagline: pickText(meta.tagline) || { en: '' }, shell: meta.shell && typeof meta.shell === 'object' ? meta.shell : {} };
        // Optional hub categories (play/categories.js has the defaults).
        if (meta.category) out[id].category = meta.category;
        if (meta.tags) out[id].tags = meta.tags;
      } catch (err) {
        log?.(`[game-catalog] ${id} left out of the hub: ${String(err?.message || err).split('\n')[0]}`);
      }
    }
    return out;
  }

  let logger = null;
  return {
    name: 'game-catalog',
    configResolved(config) { logger = (m) => config.logger.warn(m); },
    resolveId(id) { return id === ID ? RESOLVED : null; },
    async load(id) {
      if (id !== RESOLVED) return null;
      for (const f of watched) this.addWatchFile?.(f);
      const data = await build(logger);
      for (const f of watched) this.addWatchFile?.(f);
      return `export default ${JSON.stringify(data)};`;
    },
    handleHotUpdate({ file, server }) {
      const norm = path.normalize(file);
      if (![...watched].some(f => path.normalize(f) === norm)) return;
      const mod = server.moduleGraph.getModuleById(RESOLVED);
      if (mod) server.moduleGraph.invalidateModule(mod);
    }
  };
}
