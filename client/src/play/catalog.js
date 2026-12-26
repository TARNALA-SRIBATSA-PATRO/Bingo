// Khel Mandi games as the client sees them. Each game's board (client/src/games/<id>) and rules
// and bot (games/<id>, shared with the server) are found with import.meta.glob, so every game is
// its own lazy chunk and a game whose files are not there yet is simply not offered.
import { PLAYER_COLORS } from '../utils/playerColors';
// Names, taglines and shell flags read from each meta.js at build time (client/gameCatalogPlugin.js);
// only games whose files load are in it.
import BUILT from 'virtual:game-catalog';

const boards = import.meta.glob('../games/*/Board.jsx');
const metas = import.meta.glob('../games/*/meta.js');
// Only games/<id>/index.js and bot.js: server-only files (games/<id>/server/**, e.g. quiz answers)
// must never reach the client bundle; test/no-server-data.test.mjs checks the build.
const rulesMods = import.meta.glob(['../../../games/*/index.js', '!../../../games/*/server/**']);
const botMods = import.meta.glob(['../../../games/*/bot.js', '!../../../games/*/server/**']);

// Hub sections and order. Bingo keeps its own screens (/lobby). Names and taglines are i18n keys
// games.<id>.name / games.<id>.tag; the accent colours the card and the game page. `players` is
// only the hub card's label (the hub does not load 27 rules modules); seats always come from the
// loaded module's own minPlayers/maxPlayers.
export const SECTIONS = ['quick', 'board', 'card', 'solitaire', 'party', 'brain'];
export const CATALOG = [
  { id: 'jigsaw', section: 'brain', accent: 'color-mix(in srgb, var(--ok) 88%, var(--ink-3))', players: '1-4' },
  { id: 'spotdiff', section: 'brain', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '1-4' },
  { id: 'tictactoe', section: 'quick', accent: 'var(--brass)', players: '2' },
  { id: 'rps', section: 'quick', accent: 'color-mix(in srgb, var(--line-strong) 45%, var(--ink))', players: '2' },
  { id: 'connect4', section: 'quick', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '2' },
  { id: 'gomoku', section: 'quick', accent: 'color-mix(in srgb, var(--ok) 80%, var(--info))', players: '2' },
  { id: 'seabattle', section: 'quick', accent: 'color-mix(in srgb, var(--info) 85%, var(--ink-3))', players: '2' },
  { id: 'hangman', section: 'quick', accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-2))', players: '2-4' },
  { id: 'archery', section: 'quick', accent: 'var(--info)', players: '2-4' },
  { id: 'ludo', section: 'board', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '2-4' },
  { id: 'snakes', section: 'board', accent: 'var(--ok)', players: '2-4' },
  { id: 'chess', section: 'board', accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-2))', players: '2' },
  { id: 'carrom', section: 'board', accent: 'color-mix(in srgb, var(--bad) 55%, var(--ink-2))', players: '2' },
  { id: 'dots', section: 'board', accent: 'color-mix(in srgb, var(--ok) 80%, var(--info))', players: '2-4' },
  { id: 'checkers', section: 'board', accent: 'var(--bad)', players: '2' },
  { id: 'reversi', section: 'board', accent: 'var(--ok)', players: '2' },
  { id: 'mancala', section: 'board', accent: 'var(--brass)', players: '2' },
  { id: 'go', section: 'board', accent: 'color-mix(in srgb, var(--line-strong) 45%, var(--ink))', players: '2' },
  { id: 'morris', section: 'board', accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-2))', players: '2' },
  { id: 'starcheckers', section: 'board', accent: 'var(--info)', players: '2-6' },
  { id: 'chaupar', section: 'board', accent: 'var(--bad)', players: '2-4' },
  { id: 'backgammon', section: 'board', accent: 'var(--brass)', players: '2' },
  { id: 'callbreak', section: 'card', accent: 'color-mix(in srgb, var(--info) 85%, var(--ink-3))', players: '4' },
  { id: 'hearts', section: 'card', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '3-5' },
  { id: 'spades', section: 'card', accent: 'color-mix(in srgb, var(--info) 80%, var(--ink-3))', players: '4' },
  { id: 'rummy', section: 'card', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '2-6' },
  { id: 'crazy8', section: 'card', accent: 'color-mix(in srgb, var(--line-strong) 45%, var(--ink))', players: '2-4' },
  { id: 'rangrush', section: 'card', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '2-6' },
  { id: 'gadha', section: 'card', accent: 'color-mix(in srgb, var(--brass) 80%, var(--ink-3))', players: '3-6' },
  { id: 'bluff', section: 'card', accent: 'color-mix(in srgb, var(--bad) 70%, var(--line-strong))', players: '3-6' },
  { id: 'twentynine', section: 'card', accent: 'color-mix(in srgb, var(--ok) 75%, var(--ink-3))', players: '4' },
  { id: 'klondike', section: 'solitaire', accent: 'color-mix(in srgb, var(--ok) 88%, var(--ink-3))', players: '1-4' },
  { id: 'freecell', section: 'solitaire', accent: 'color-mix(in srgb, var(--info) 85%, var(--ink-3))', players: '1-4' },
  { id: 'spider', section: 'solitaire', accent: 'color-mix(in srgb, var(--line-strong) 45%, var(--ink))', players: '1-4' },
  { id: 'pyramid', section: 'solitaire', accent: 'color-mix(in srgb, var(--brass) 65%, var(--ink-2))', players: '1-4' },
  { id: 'tripeaks', section: 'solitaire', accent: 'var(--info)', players: '1-4' },
  { id: 'bingo', section: 'party', accent: 'var(--brass)', players: '1-4', path: '/lobby' },
  { id: 'tambola', section: 'party', accent: 'var(--brass)', players: '2-50' },
  { id: 'chorpolice', section: 'party', accent: 'var(--bad)', players: '4' },
  { id: 'drawguess', section: 'party', accent: 'color-mix(in srgb, var(--bad) 55%, var(--ink-2))', players: '3-8' },
  { id: 'mafia', section: 'party', accent: 'color-mix(in srgb, var(--line-strong) 45%, var(--ink))', players: '5-10' },
  { id: 'wordchain', section: 'party', accent: 'color-mix(in srgb, var(--ok) 80%, var(--info))', players: '2-4' },
  { id: 'quiz', section: 'party', accent: 'var(--info)', players: '2-6' },
  { id: 'brainvita', section: 'brain', accent: 'var(--info)', players: '1-4' },
  { id: 'math', section: 'brain', accent: 'var(--info)', players: '2-4' },
  { id: 'sudoku', section: 'brain', accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-2))', players: '2-4' },
  { id: 'memory', section: 'brain', accent: 'color-mix(in srgb, var(--bad) 55%, var(--ink-2))', players: '2-4' },
  { id: 'race2048', section: 'brain', accent: 'var(--brass)', players: '2-4' },
  { id: 'blockpuzzle', section: 'brain', accent: 'color-mix(in srgb, var(--brass) 70%, var(--ink-3))', players: '1-4' },
  { id: 'nonogram', section: 'brain', accent: 'color-mix(in srgb, var(--info) 60%, var(--ink-3))', players: '1-4' },
  { id: 'kakuro', section: 'brain', accent: 'color-mix(in srgb, var(--brass) 65%, var(--ink-2))', players: '1-4' },
  { id: 'hanoi', section: 'brain', accent: 'color-mix(in srgb, var(--brass-deep) 55%, var(--ink-3))', players: '1-4' },
  { id: 'slide15', section: 'brain', accent: 'color-mix(in srgb, var(--ok) 70%, var(--ink-2))', players: '1-4' },
  { id: 'lightsout', section: 'brain', accent: 'color-mix(in srgb, var(--brass) 70%, var(--ink))', players: '1-4' },
  { id: 'mahjong', section: 'brain', accent: 'var(--ok)', players: '1-4' },
  { id: 'handcricket', section: 'quick', accent: 'color-mix(in srgb, var(--ok) 88%, var(--ink-3))', players: '2' },
  { id: 'minesweeper', section: 'brain', accent: 'color-mix(in srgb, var(--ok) 80%, var(--info))', players: '1-4' },
  { id: 'wordsearch', section: 'brain', accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-2))', players: '1-6' },
  { id: 'galirunner', section: 'quick', accent: 'var(--brass)', players: '1-4' },
  { id: 'pahadidash', section: 'quick', accent: 'var(--ok)', players: '1-4' },
  { id: 'bubbles', section: 'quick', accent: 'var(--info)', players: '1-4' },
  { id: 'match3', section: 'quick', accent: 'var(--bad)', players: '1-4' },
  { id: 'snake', section: 'quick', accent: 'var(--ok)', players: '1-4' },
  { id: 'pinball', section: 'quick', accent: 'var(--brass)', players: '1-4' },
  { id: 'bricks', section: 'quick', accent: 'var(--info)', players: '1-4' },
  { id: 'basketball', section: 'quick', accent: 'var(--brass)', players: '1-4' },
  { id: 'penalty', section: 'quick', accent: 'var(--ok)', players: '2' },
  { id: 'bowling', section: 'quick', accent: 'var(--info)', players: '1-4' },
  { id: 'darts', section: 'quick', accent: 'var(--bad)', players: '1-4' },
  { id: 'badminton', section: 'quick', accent: 'var(--ok)', players: '2' },
  { id: 'tabletennis', section: 'quick', accent: 'var(--info)', players: '2' },
  { id: 'pool', section: 'board', accent: 'var(--ok)', players: '2' },
  { id: 'minigolf', section: 'quick', accent: 'var(--ok)', players: '1-4' },
  { id: 'airhockey', section: 'quick', accent: 'var(--info)', players: '2' },
  { id: 'cricket', section: 'quick', accent: 'var(--ok)', players: '2' },
  { id: 'vyapari', section: 'board', accent: 'var(--brass)', players: '2-6' },
  { id: 'shabd', section: 'brain', accent: 'color-mix(in srgb, var(--ok) 72%, var(--ink-2))', players: '1-6' },
  { id: 'crossword', section: 'brain', accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-2))', players: '1-4' },
  { id: 'anagram', section: 'brain', accent: 'color-mix(in srgb, var(--bad) 55%, var(--ink-2))', players: '1-6' },
  { id: 'wordladder', section: 'brain', accent: 'var(--info)', players: '1-4' },
  { id: 'antakshari', section: 'party', accent: 'color-mix(in srgb, var(--brass) 60%, var(--bad))', players: '2-8' },
  { id: 'gillidanda', section: 'quick', accent: 'var(--brass)', players: '1-4' },
  { id: 'lagori', section: 'quick', accent: 'var(--bad)', players: '2-4' },
  { id: 'baghchal', section: 'board', accent: 'color-mix(in srgb, var(--brass) 65%, var(--ink-3))', players: '2' },
  { id: 'hex', section: 'board', accent: 'color-mix(in srgb, var(--brass-deep) 55%, var(--bad) 20%, var(--line))', players: '2' },
  { id: 'senapati', section: 'board', accent: 'color-mix(in srgb, var(--brass-deep) 65%, var(--line))', players: '2' },
  { id: 'shogi', section: 'board', accent: 'color-mix(in srgb, var(--brass) 62%, var(--ink-3))', players: '2' },
  { id: 'xiangqi', section: 'board', accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))', players: '2' },
  { id: 'secretwords', section: 'party', accent: 'var(--ok)', players: '4-8' },
  { id: 'dontsayit', section: 'party', accent: 'var(--bad)', players: '4-8' },
  { id: 'charades', section: 'party', accent: 'var(--bad)', players: '4-8' },
  { id: 'truthdare', section: 'party', accent: 'var(--brass)', players: '2-8' },
  { id: 'wouldyourather', section: 'party', accent: 'var(--info)', players: '2-8' }
];

export const GAME_IDS = CATALOG.filter(g => g.id !== 'bingo').map(g => g.id);
const ID_RE = /^[a-z0-9]{2,20}$/;

const boardKey = (id) => `../games/${id}/Board.jsx`;
const metaKey = (id) => `../games/${id}/meta.js`;
const rulesKey = (id) => `../../../games/${id}/index.js`;
const botKey = (id) => `../../../games/${id}/bot.js`;

export function isPlayable(id) {
  return typeof id === 'string' && ID_RE.test(id) && GAME_IDS.includes(id) && Boolean(BUILT[id]) && Boolean(boards[boardKey(id)] && metas[metaKey(id)] && rulesMods[rulesKey(id)]);
}

// A game's name and tagline from its meta.js (the single source); Bingo's come from i18n.
export function gameName(id, lang, t) {
  const n = BUILT[id]?.name;
  if (n) return (lang && n[lang]) || n.en;
  return t ? t(`games.${id}.name`) : id;
}
// Raw catalog entry from meta.js (name, tagline, category, tags), or null.
export function gameInfo(id) {
  return BUILT[id] || null;
}
export function gameTagline(id, lang, t) {
  const n = BUILT[id]?.tagline;
  if (n && n.en) return (lang && n[lang]) || n.en;
  return t ? t(`games.${id}.tag`) : '';
}
// What the room shell should draw itself. A board that already shows the players, the turn or
// its own clock sets meta.shell = { players: false, turnLine: false, timer: false } (any subset),
// so each screen has exactly one of each. portrait: true asks phones held sideways to turn upright.
export function shellFlags(id) {
  const s = BUILT[id]?.shell || {};
  return { players: s.players !== false, turnLine: s.turnLine !== false, timer: s.timer !== false, portrait: s.portrait === true, undoInHead: s.undoInHead === true };
}

export function catalogEntry(id) {
  return CATALOG.find(g => g.id === id) || null;
}

export function hasBot(id) {
  return Boolean(botMods[botKey(id)]);
}

// Loads a game's files once; resolves to { Board, meta, rules, botMove }. Never caches a failure,
// so a flaky network can try again.
const loaded = new Map();
export function loadGame(id) {
  if (!isPlayable(id)) return Promise.reject(new Error('not-available'));
  if (loaded.has(id)) return loaded.get(id);
  const p = Promise.all([
    boards[boardKey(id)](),
    metas[metaKey(id)] ? metas[metaKey(id)]().catch(() => null) : null,
    rulesMods[rulesKey(id)](),
    botMods[botKey(id)] ? botMods[botKey(id)]().catch(() => null) : null
  ]).then(async ([board, meta, rules, bot]) => {
    // Optional async preparation (word lists, question banks), as on the server.
    const prepare = typeof rules.default?.prepare === 'function' ? rules.default.prepare : typeof rules.prepare === 'function' ? rules.prepare : null;
    if (prepare) await prepare();
    return {
      Board: board.default,
      meta: meta?.default || meta?.meta || {},
      rules: rules.default,
      botMove: typeof bot?.botMove === 'function' ? bot.botMove : null,
      botObserve: typeof bot?.botObserve === 'function' ? bot.botObserve : null,
      botForget: typeof bot?.botForget === 'function' ? bot.botForget : null
    };
  });
  loaded.set(id, p);
  p.catch(() => loaded.delete(id));
  return p;
}

// Rules and meta only (the game page needs options and the rules text, not the board).
export function loadMeta(id) {
  if (!isPlayable(id)) return Promise.resolve(null);
  return Promise.all([
    metas[metaKey(id)] ? metas[metaKey(id)]().catch(() => null) : null,
    rulesMods[rulesKey(id)]().catch(() => null)
  ]).then(([meta, rules]) => ({ meta: meta?.default || meta?.meta || {}, rules: rules?.default || null }));
}

// Fetch a game's chunks in an idle moment so a bot game also works offline later.
export function prefetchGame(id) {
  if (!isPlayable(id)) return;
  const run = () => {
    loadGame(id).then(g => { if (g.botMove) import('./botWorkerClient').then(m => m.workerBots(id)?.warm()).catch(() => {}); }).catch(() => {});
  };
  if (typeof window !== 'undefined' && window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 300);
}

export function seatColor(index) {
  const c = PLAYER_COLORS[(Number(index) || 0) % PLAYER_COLORS.length];
  return c;
}

// meta.js text: a string, { en, hi }, or an array of either.
export function pick(value, lang) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(v => pick(v, lang));
  if (typeof value === 'object') {
    const v = value[lang] !== undefined ? value[lang] : value.en;
    return Array.isArray(v) ? v.map(x => pick(x, lang)) : (v === undefined ? '' : String(v));
  }
  return '';
}

export function errorText(meta, code, lang) {
  const e = meta?.errors;
  if (!e || !code) return '';
  if (e[code]) return pick(e[code], lang);
  const byLang = e[lang] || e.en;
  return byLang && typeof byLang === 'object' && byLang[code] ? String(byLang[code]) : '';
}

// Options shared by several games (games/partykit/rating.js familySafe) take their copy from the
// app strings (play.opt.<key>, play.opt.<key>.<value>) when the game's meta has none; pass t.
const sharedText = (t, key) => {
  if (typeof t !== 'function') return '';
  const s = t(key);
  return s === key ? '' : s;
};

export function optionLabel(meta, key, lang, t) {
  const o = meta?.options?.[key];
  const label = (o ? pick(o.label, lang) : '') || sharedText(t, `play.opt.${key}`);
  if (label) return label;
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
}

export function optionValueLabel(meta, key, value, lang, t) {
  const v = meta?.options?.[key]?.values;
  const entry = v && !Array.isArray(v) ? v[String(value)] : null;
  const text = entry ? pick(entry, lang) : '';
  return text || sharedText(t, `play.opt.${key}.${value}`) || String(value);
}

// Copy for a platform error code from the server or the local engine (play.err.<code>).
export function errText(t, code) {
  const key = `play.err.${code}`;
  const s = t(key);
  return s === key ? t('play.err.server') : s;
}
