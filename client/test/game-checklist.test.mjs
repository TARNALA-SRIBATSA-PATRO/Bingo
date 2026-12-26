// New-game checklist, enforced. Every id in games/registry.js GAME_IDS must pass every check
// below; `npm --prefix client test` runs it, so any agent adding or changing a game hits it.
// The human-readable list is in games/README.md ("New game checklist"). When a check fails the
// message names the game and the fix. Exceptions go in ALLOW with a reason, never silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const at = (...p) => path.join(root, ...p);
const read = (...p) => fs.readFileSync(at(...p), 'utf8');
const exists = (...p) => fs.existsSync(at(...p));

const { GAME_IDS, loadGames } = await import(pathToFileURL(at('games/registry.js')).href);
const catalogSrc = read('client/src/play/catalog.js');
const artSrc = read('client/src/play/GameArt.jsx');

// Bots with no decision that training could improve.
function NOTHING_TO_LEARN() {
  return {
    chorpolice: 'the only choice is a guess between two players after a fair deal with no signal: uniform random is optimal',
    drawguess: 'cannot read drawings: guesses uniformly among words fitting the mask (words are drawn at random) and replays fixed sketches; speed is a difficulty setting',
    charades: 'mime cards come in a fixed order, the judge accepts, and a guess is an exact lookup of the written mime; the miss rate is a difficulty setting',
    truthdare: 'spin and done are forced; truth or dare always succeeds for a bot, so the dare rate is a difficulty setting',
  };
}

// Known, deliberate exceptions: { check: { id: 'reason' } }.
const ALLOW = {
  policy: {
    snakes: 'pure dice race: the bot has no decision to learn',
    klondike: 'policy lives in games/solitaire/bots.js, trained by tools/solitaire-train.mjs',
    freecell: 'policy lives in games/solitaire/bots.js, trained by tools/solitaire-train.mjs',
    ...NOTHING_TO_LEARN(),
  },
  trainer: {
    snakes: 'pure dice race: nothing to train',
    ...NOTHING_TO_LEARN(),
  },
};
const allowed = (check, id) => Boolean(ALLOW[check]?.[id]);

const SOUND_RE = /useGameSound|useViewSound|feel\/sound|playSfx|AudioContext|ambient/;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

// Files of a game's client folder plus the shared kit folders it imports (one hop).
function clientFiles(id) {
  const dir = at('client/src/games', id);
  const own = fs.readdirSync(dir).filter(f => /\.(jsx?|css)$/.test(f)).map(f => path.join(dir, f));
  const kits = new Set();
  for (const f of own) {
    if (!/\.jsx?$/.test(f)) continue;
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/from\s+'(\.\.\/[^']+)'/g)) {
      const target = path.resolve(dir, m[1]);
      const kitDir = fs.existsSync(target) && fs.statSync(target).isDirectory() ? target : path.dirname(target);
      if (kitDir.startsWith(at('client/src'))) kits.add(kitDir);
    }
  }
  const kitFiles = [];
  for (const k of kits) {
    if (!fs.existsSync(k)) continue;
    for (const f of fs.readdirSync(k)) if (/\.(jsx?|css)$/.test(f)) kitFiles.push(path.join(k, f));
  }
  return { own, kitFiles };
}

// Every { en, hi } pair in meta, with its path, for copy rules.
function* pairs(node, where = 'meta') {
  if (!node || typeof node !== 'object') return;
  if ('en' in node && (typeof node.en === 'string' || Array.isArray(node.en))) {
    yield { where, en: node.en, hi: node.hi };
    return;
  }
  for (const [k, v] of Object.entries(node)) yield* pairs(v, `${where}.${k}`);
}
const strings = (v) => (Array.isArray(v) ? v : [v]).filter(s => typeof s === 'string');

const games = await loadGames({ warn: () => {} });

for (const id of GAME_IDS) {
  test(`checklist: ${id}`, async () => {
    const problems = [];
    const need = (ok, msg) => { if (!ok) problems.push(msg); };

    // 1. Rules module, registry, tests, bot.
    const g = games.get(id);
    need(g, `games/${id}: rules module did not load or fails checkRules (games/README.md contract)`);
    need(exists('games', id) && fs.readdirSync(at('games', id)).some(f => f.endsWith('.test.mjs')),
      `games/${id}/: add a ${id}.test.mjs (rules, hostile moves, determinism, bot speed)`);
    need(g?.botMove, `games/${id}: export a bot (botMove) so bot games and quick-match fill work`);
    need(exists('games', id, 'policy.json') || allowed('policy', id), `games/${id}/policy.json: train the bot (reinforcement format)`);
    need(exists('tools', `train-${id}.mjs`) || allowed('trainer', id), `tools/train-${id}.mjs: add the trainer that writes policy.json`);

    // 2. Client files.
    for (const f of ['Board.jsx', 'meta.js', 'tutorial.js']) need(exists('client/src/games', id, f), `client/src/games/${id}/${f}: missing`);
    if (!exists('client/src/games', id, 'meta.js')) { assert.fail(`${id}:\n- ${problems.join('\n- ')}`); return; }

    // 3. Hub wiring.
    const entry = catalogSrc.match(new RegExp(`\\{\\s*id:\\s*'${id}'[^}]*\\}`));
    need(entry, `client/src/play/catalog.js: add { id: '${id}', section, accent, players } or the game is not playable`);
    need(!entry || !/accent:\s*'#/.test(entry[0]), `client/src/play/catalog.js: ${id} accent must be a CSS token (var(--...)), not hex`);
    need(new RegExp(`\\n\\s+['"]?${id}['"]?:\\s*\\(`).test(artSrc), `client/src/play/GameArt.jsx: add hub art for ${id} (blank icon otherwise)`);

    // 4. Meta: names, players, copy rules.
    const meta = (await import(pathToFileURL(at('client/src/games', id, 'meta.js')).href)).default;
    need(meta.name?.en && meta.name?.hi, `${id}/meta.js: name needs en and hi`);
    need(meta.tagline?.en && meta.tagline?.hi, `${id}/meta.js: tagline needs en and hi`);
    need(typeof meta.accent !== 'string' || !meta.accent.trim().startsWith('#'), `${id}/meta.js: accent must be a CSS token, not hex`);
    if (g && meta.players) {
      need(meta.players.min === g.minPlayers && meta.players.max === g.maxPlayers,
        `${id}/meta.js: players ${meta.players.min}-${meta.players.max} must match rules ${g.minPlayers}-${g.maxPlayers}`);
    }
    for (const p of pairs(meta)) {
      need(p.hi !== undefined && p.hi !== '', `${id}/meta.js ${p.where}: Hindi text missing`);
      for (const s of [...strings(p.en), ...strings(p.hi)]) {
        need(!s.includes('!'), `${id}/meta.js ${p.where}: no exclamation marks in player copy ("${s.slice(0, 40)}")`);
        need(!EMOJI_RE.test(s), `${id}/meta.js ${p.where}: no emojis in player copy`);
      }
    }

    // 5. Sound and readable text.
    const { own, kitFiles } = clientFiles(id);
    const code = [...own, ...kitFiles].filter(f => /\.jsx?$/.test(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
    need(SOUND_RE.test(code), `client/src/games/${id}: play action sounds via client/src/play/feel/sound.js (useGameSound)`);
    for (const f of own.filter(x => x.endsWith('.css'))) {
      const css = fs.readFileSync(f, 'utf8');
      // SVG text (a rule that also sets fill) uses viewBox units, not screen pixels: skipped.
      const blocks = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').filter(b => !/\bfill\s*:/.test(b)).join('}');
      for (const m of blocks.matchAll(/font-size:\s*(\d+(?:\.\d+)?)(px|rem)\b/g)) {
        const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
        need(px >= 12, `${path.relative(root, f)}: font-size ${m[1]}${m[2]} is under 12 px (phone text rule)`);
      }
    }

    if (problems.length) assert.fail(`${id} fails the new-game checklist (games/README.md):\n- ${problems.join('\n- ')}`);
  });
}
